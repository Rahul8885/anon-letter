const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 1500;

/** DNS RR types in DoH JSON answers. */
const TYPE_A = 1;
const TYPE_AAAA = 28;
const TYPE_MX = 15;
const NXDOMAIN = 3;

interface DohAnswer {
  Status: number;
  Answer?: { type: number; data: string }[];
}

/**
 * Whether the domain of an address can receive mail at all, asked of Cloudflare's DNS over
 * HTTPS. Catches `gmial.con` before a letter is sealed for nobody; a missing mailbox at a real
 * domain still gets through and is caught later by the bounce webhook.
 *
 * Only the domain is sent, never the mailbox. Fails open: if DNS is slow or unreachable the
 * send goes ahead, because a wrongly refused letter is worse than a late bounce.
 */
export async function domainAcceptsMail(
  email: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const domain = email
    .slice(email.lastIndexOf("@") + 1)
    .trim()
    .toLowerCase();
  if (!domain) return false;

  try {
    const mx = await query(fetcher, domain, "MX");
    if (mx.Status === NXDOMAIN) return false;
    const records = (mx.Answer ?? []).filter((answer) => answer.type === TYPE_MX);
    if (records.length > 0) {
      // RFC 7505 "null MX" (`0 .`): the domain says outright that it takes no mail
      return !records.every((record) => /^\d+\s+\.?$/.test(record.data.trim()));
    }
    // RFC 5321 §5.1: with no MX, mail goes to the domain's own address record
    for (const type of ["A", "AAAA"] as const) {
      const fallback = await query(fetcher, domain, type);
      const wanted = type === "A" ? TYPE_A : TYPE_AAAA;
      if ((fallback.Answer ?? []).some((answer) => answer.type === wanted)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

async function query(fetcher: typeof fetch, name: string, type: string): Promise<DohAnswer> {
  const url = `${DOH_ENDPOINT}?name=${encodeURIComponent(name)}&type=${type}`;
  const response = await fetcher(url, {
    headers: { Accept: "application/dns-json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`DoH ${response.status}`);
  return (await response.json()) as DohAnswer;
}
