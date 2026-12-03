/**
 * "Did you mean …@gmail.com?" for the commonest slips in an address's domain. A bounce can only
 * be reported while the success page is open, so catching `gmial.com` before sending is worth
 * more than any message afterwards. Only suggests; never rewrites what the writer typed.
 */
const KNOWN = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.co.uk",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "rediffmail.com",
  "zoho.com",
  "gmx.com",
  "mail.com",
  "fastmail.com",
  "hey.com",
];

/** Endings typed for ".com" often enough to fix on any domain. */
const COM_SLIPS = ["con", "cmo", "ocm", "vom", "xom", "comm", "cm", "om"];

export function suggestEmail(address: string): string | null {
  const value = address.trim();
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).toLowerCase();
  if (KNOWN.includes(domain)) return null;

  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  // short names (me.com, aol.com) sit one letter from real domains like mi.com: exact match only
  for (const known of KNOWN.filter((name) => name.length >= 8)) {
    const distance = editDistance(domain, known);
    if (distance < bestDistance) {
      best = known;
      bestDistance = distance;
    }
  }
  const allowed = domain.length < 8 ? 1 : 2;
  if (best && bestDistance <= allowed) return `${local}@${best}`;

  // an unfamiliar domain with a slipped ".com": fix the ending alone
  const dot = domain.lastIndexOf(".");
  if (dot > 0 && COM_SLIPS.includes(domain.slice(dot + 1))) {
    return `${local}@${domain.slice(0, dot)}.com`;
  }
  return null;
}

/** Optimal string alignment distance: insertions, deletions, substitutions and swaps cost 1. */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}
