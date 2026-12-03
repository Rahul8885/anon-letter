import { beforeEach, describe, expect, it } from "vitest";
import { signSvix } from "../lib/webhook";
import { webhooks } from "./webhooks";

type Call = { sql: string; args: unknown[] };
let calls: Call[];
let changes: number;
let known: boolean;

const DB = {
  prepare(sql: string) {
    return {
      bind(...args: unknown[]) {
        calls.push({ sql, args });
        return {
          run: async () => ({ success: true, meta: { changes } }),
          first: async () => (known ? { found: 1 } : null),
        };
      },
    };
  },
};

const SECRET = `whsec_${btoa("a test-only signing secret")}`;
const env = { DB, RESEND_WEBHOOK_SECRET: SECRET };

async function deliver(
  event: unknown,
  opts: { secret?: string; timestamp?: number; env?: object } = {},
) {
  const body = JSON.stringify(event);
  const id = "msg_1";
  const timestamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  return webhooks.request(
    "/resend",
    {
      method: "POST",
      headers: {
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": await signSvix(opts.secret ?? SECRET, id, timestamp, body),
      },
      body,
    },
    opts.env ?? env,
  );
}

const bounce = {
  type: "email.bounced",
  data: { email_id: "re_123", to: ["reader@example.com"] },
};
const updates = () => calls.filter((call) => call.sql.includes("UPDATE messages"));

beforeEach(() => {
  calls = [];
  changes = 1;
  known = true;
});

describe("POST /webhooks/resend", () => {
  it("records a bounce against the letter's email id, never the address", async () => {
    const response = await deliver(bounce);
    expect(response.status).toBe(200);
    expect(updates()[0]?.args).toEqual(["bounced", "re_123", "bounced"]);
    expect(calls.flatMap((call) => call.args)).not.toContain("reader@example.com");
  });

  it("maps delivered, complained and failed", async () => {
    for (const [type, outcome] of [
      ["email.delivered", "delivered"],
      ["email.complained", "complained"],
      ["email.failed", "failed"],
    ]) {
      calls = [];
      await deliver({ type, data: { email_id: "re_123" } });
      expect(updates()[0]?.args[0]).toBe(outcome);
    }
  });

  it("acknowledges events it doesn't track without touching the database", async () => {
    const response = await deliver({ type: "email.opened", data: { email_id: "re_123" } });
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(0);
  });

  it("rejects a wrong signature and a stale timestamp", async () => {
    const forged = `whsec_${btoa("someone else's secret")}`;
    expect((await deliver(bounce, { secret: forged })).status).toBe(401);
    const stale = Math.floor(Date.now() / 1000) - 600;
    expect((await deliver(bounce, { timestamp: stale })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("refuses everything when no secret is configured", async () => {
    expect((await deliver(bounce, { env: { DB } })).status).toBe(503);
  });

  it("asks Resend to retry when the email id isn't stored yet", async () => {
    changes = 0;
    known = false;
    expect((await deliver(bounce)).status).toBe(404);
  });

  it("accepts an event that arrives after a final outcome", async () => {
    changes = 0;
    expect((await deliver(bounce)).status).toBe(200);
  });
});
