import { Hono } from "hono";
import type { Env } from "../env";
import { verifySvix } from "../lib/webhook";

export const webhooks = new Hono<{ Bindings: Env }>();

/** Resend event → what the letter's delivery becomes. Other events are acknowledged and ignored. */
const OUTCOMES: Record<string, "delivered" | "bounced" | "complained" | "failed"> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
};

// POST /api/webhooks/resend — Resend reports what happened after it accepted an email
webhooks.post("/resend", async (c) => {
  const secret = c.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[webhook] RESEND_WEBHOOK_SECRET is not set; refusing the delivery");
    return c.json({ success: false }, 503);
  }

  const body = await c.req.text();
  const genuine = await verifySvix({
    secret,
    id: c.req.header("svix-id"),
    timestamp: c.req.header("svix-timestamp"),
    signature: c.req.header("svix-signature"),
    body,
  });
  if (!genuine) return c.json({ success: false }, 401);

  // the payload also carries the recipient address: read only the type and the email id
  let event: { type?: unknown; data?: { email_id?: unknown } } | null = null;
  try {
    event = JSON.parse(body);
  } catch {}
  const outcome = typeof event?.type === "string" ? OUTCOMES[event.type] : undefined;
  const emailId = event?.data?.email_id;
  if (!outcome || typeof emailId !== "string") return c.json({ success: true });

  // events can arrive out of order: a bounce, failure or complaint is never undone by a late
  // "delivered", but any of them may follow one (a server can accept, then bounce later)
  const result = await c.env.DB.prepare(
    `UPDATE messages SET delivery = ?
     WHERE email_id = ?
       AND (delivery IS NULL OR delivery = 'queued' OR (delivery = 'delivered' AND ? != 'delivered'))`,
  )
    .bind(outcome, emailId, outcome)
    .run();

  if (result.meta.changes === 0) {
    // a fast event can beat the send route to storing the id; a non-2xx makes Resend retry
    const known = await c.env.DB.prepare("SELECT 1 AS found FROM messages WHERE email_id = ?")
      .bind(emailId)
      .first();
    if (!known) return c.json({ success: false }, 404);
  }

  console.log(`[webhook] ${event?.type as string}`);
  return c.json({ success: true });
});
