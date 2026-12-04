import { describe, expect, it } from "vitest";
import { domainAcceptsMail } from "./mx";

type Answers = Record<string, { Status?: number; Answer?: { type: number; data: string }[] }>;

function dns(answers: Answers, asked: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const key = `${url.searchParams.get("name")} ${url.searchParams.get("type")}`;
    asked.push(key);
    return Response.json({ Status: 0, ...answers[key] });
  }) as typeof fetch;
}

describe("domainAcceptsMail", () => {
  it("accepts a domain with an MX record and sends DNS only the domain", async () => {
    const asked: string[] = [];
    const fetcher = dns(
      { "gmail.com MX": { Answer: [{ type: 15, data: "5 gmail-smtp-in.l.google.com." }] } },
      asked,
    );
    expect(await domainAcceptsMail("Reader@Gmail.com", fetcher)).toBe(true);
    expect(asked).toEqual(["gmail.com MX"]);
  });

  it("refuses a domain that doesn't exist", async () => {
    expect(await domainAcceptsMail("a@gmial.con", dns({ "gmial.con MX": { Status: 3 } }))).toBe(
      false,
    );
  });

  it("refuses a null MX", async () => {
    const fetcher = dns({ "example.com MX": { Answer: [{ type: 15, data: "0 ." }] } });
    expect(await domainAcceptsMail("a@example.com", fetcher)).toBe(false);
  });

  it("falls back to an address record when there is no MX", async () => {
    const fetcher = dns({ "tiny.dev A": { Answer: [{ type: 1, data: "203.0.113.4" }] } });
    expect(await domainAcceptsMail("a@tiny.dev", fetcher)).toBe(true);
    expect(await domainAcceptsMail("a@empty.dev", dns({}))).toBe(false);
  });

  it("fails open when DNS is unreachable", async () => {
    const down = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    expect(await domainAcceptsMail("a@example.com", down)).toBe(true);
  });
});
