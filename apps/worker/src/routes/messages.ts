import {
  type ApiError,
  type CreateMessageResponse,
  type DeliveryStatus,
  type GetDeliveryResponse,
  LETTER_TTL_SECONDS,
  type Message,
  TEMPLATES,
} from "@anonletter/shared";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Env } from "../env";
import { sendLetterEmail } from "../lib/email";
import { domainAcceptsMail } from "../lib/mx";
import { checkRateLimit } from "../lib/ratelimit";
import { generateSlug, isValidSlug } from "../lib/slug";
import { CreateMessageSchema, firstIssue } from "../lib/validate";

const SLUG_ATTEMPTS = 3;

export const messages = new Hono<{ Bindings: Env }>();

function fail(
  c: Context<{ Bindings: Env }>,
  status: ContentfulStatusCode,
  code: ApiError["code"],
  error: string,
  headers?: Record<string, string>,
) {
  return c.json<ApiError>({ success: false, code, error }, status, headers);
}

function baseUrl(env: Env) {
  return env.PUBLIC_BASE_URL.replace(/\/+$/, "");
}

messages.get("/templates/all", (c) => c.json({ success: true, data: Object.values(TEMPLATES) }));

// POST /api/messages — store the letter, then deliver it by email or hand back a share link
messages.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = CreateMessageSchema.safeParse(body);
  if (!parsed.success) return fail(c, 400, "VALIDATION_ERROR", firstIssue(parsed.error));

  // a domain that takes no mail is a typo, not a delivery: refuse before anything is stored or
  // counted. Skipped in log mode so local dev works offline.
  if (
    parsed.data.delivery_method === "email" &&
    parsed.data.recipient_email &&
    c.env.EMAIL_MODE !== "log" &&
    !(await domainAcceptsMail(parsed.data.recipient_email))
  ) {
    return fail(
      c,
      400,
      "VALIDATION_ERROR",
      "That email address can’t receive mail. Check the part after the @.",
    );
  }

  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  const limit = await checkRateLimit(c.env.DB, ip, c.env.IP_HASH_SALT);
  if (!limit.allowed) {
    return fail(c, 429, "RATE_LIMITED", "Too many letters. Try again later.", {
      "Retry-After": String(limit.retryAfter ?? 3600),
    });
  }

  // recipient_email is deliberately left out of everything below except sendLetterEmail
  const input = parsed.data;
  const now = Math.floor(Date.now() / 1000);
  const id = crypto.randomUUID();

  let slug = "";
  for (let attempt = 1; !slug; attempt++) {
    const candidate = generateSlug();
    try {
      await c.env.DB.prepare(
        `INSERT INTO messages
          (id, slug, template_id, message, from_hint, bg_color, accent, font_key, heading, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`,
      )
        .bind(
          id,
          candidate,
          input.template_id,
          input.message,
          input.from_hint ?? null,
          input.bg_color ?? null,
          input.accent ?? null,
          input.font_key ?? null,
          input.heading ?? null,
          now + LETTER_TTL_SECONDS,
          now,
        )
        .run();
      slug = candidate;
    } catch (error) {
      const collided = String((error as Error).message).includes("UNIQUE");
      if (!collided || attempt >= SLUG_ATTEMPTS) throw error;
    }
  }

  let emailDelivery: CreateMessageResponse["email_delivery"];
  if (input.delivery_method === "email" && input.recipient_email) {
    const sent = await sendLetterEmail({
      mode: c.env.EMAIL_MODE === "log" ? "log" : "resend",
      apiKey: c.env.RESEND_API_KEY,
      from: c.env.EMAIL_FROM,
      to: input.recipient_email,
      slug,
      templateId: input.template_id,
      fromHint: input.from_hint,
      baseUrl: baseUrl(c.env),
    });

    // the letter is sealed either way; when the inbox refuses it the writer still gets the
    // link to pass on themselves. The address is gone by now, so there is no retry from here.
    if (!sent.ok) console.error(`[email] delivery failed for ${slug}: ${sent.reason}`);
    emailDelivery = sent.ok ? "sent" : "failed";

    // accepted is not delivered: keep Resend's id so its webhook can say what happened next
    const delivery = sent.ok ? (sent.simulated ?? "queued") : "failed";
    await c.env.DB.prepare("UPDATE messages SET email_id = ?, delivery = ? WHERE id = ?")
      .bind(sent.ok ? (sent.id ?? null) : null, delivery, id)
      .run();
  }

  return c.json<CreateMessageResponse>(
    {
      success: true,
      slug,
      message_url: `${baseUrl(c.env)}/m/${slug}`,
      email_delivery: emailDelivery,
    },
    201,
  );
});

// GET /api/messages/:slug/delivery — the writer's success page asks whether the email arrived.
// Reveals nothing but the outcome; a spam complaint reads as "delivered", so the writer never
// learns how the reader took it. Does not open the letter.
messages.get("/:slug/delivery", async (c) => {
  const slug = c.req.param("slug");
  if (!isValidSlug(slug)) return fail(c, 404, "NOT_FOUND", "Letter not found.");

  const row = await c.env.DB.prepare("SELECT delivery FROM messages WHERE slug = ?")
    .bind(slug)
    .first<{ delivery: DeliveryStatus | "complained" | null }>();
  if (!row) return fail(c, 404, "NOT_FOUND", "Letter not found.");

  c.header("Cache-Control", "no-store");
  return c.json<GetDeliveryResponse>({
    success: true,
    delivery: row.delivery === "complained" ? "delivered" : row.delivery,
  });
});

// GET /api/messages/:slug — the recipient opens the letter; first open marks it read
messages.get("/:slug", async (c) => {
  const slug = c.req.param("slug");
  if (!isValidSlug(slug)) return fail(c, 404, "NOT_FOUND", "Letter not found.");

  const row = await c.env.DB.prepare(
    `SELECT slug, template_id, message, heading, from_hint, bg_color, accent, font_key,
            status, read_at, expires_at, created_at
     FROM messages WHERE slug = ?`,
  )
    .bind(slug)
    .first<Omit<Message, "id">>();

  if (!row) return fail(c, 404, "NOT_FOUND", "Letter not found.");

  const now = Math.floor(Date.now() / 1000);
  if (row.expires_at < now || row.status === "expired") {
    return fail(c, 410, "EXPIRED", "This letter has expired.");
  }

  if (!row.read_at) {
    // a reported letter keeps its 'reported' status; it only gains a read time
    await c.env.DB.prepare(
      `UPDATE messages
       SET read_at = ?, status = CASE WHEN status = 'sent' THEN 'read' ELSE status END
       WHERE slug = ? AND read_at IS NULL`,
    )
      .bind(now, slug)
      .run();
    row.read_at = now;
    if (row.status === "sent") row.status = "read";
  }

  c.header("Cache-Control", "no-store");
  return c.json({ success: true, data: row });
});

// POST /api/messages/:slug/report — no auth; idempotent so a double-tap never shows an error
messages.post("/:slug/report", async (c) => {
  const slug = c.req.param("slug");
  if (!isValidSlug(slug)) return fail(c, 404, "NOT_FOUND", "Letter not found.");

  const now = Math.floor(Date.now() / 1000);
  const result = await c.env.DB.prepare(
    "UPDATE messages SET status = 'reported', report_at = ? WHERE slug = ? AND status != 'reported'",
  )
    .bind(now, slug)
    .run();

  if (result.meta.changes === 0) {
    const exists = await c.env.DB.prepare("SELECT 1 AS found FROM messages WHERE slug = ?")
      .bind(slug)
      .first();
    if (!exists) return fail(c, 404, "NOT_FOUND", "Letter not found.");
  }

  return c.json({ success: true });
});
