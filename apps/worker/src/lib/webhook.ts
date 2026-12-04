/** Resend signs webhooks the Svix way; a delivery older or newer than this is refused as a replay. */
const TOLERANCE_SECONDS = 5 * 60;

/**
 * Verifies a Svix-signed webhook: HMAC-SHA256 over `${id}.${timestamp}.${body}`, keyed with the
 * base64 part of the `whsec_…` secret, compared against every `v1,<base64>` in the signature
 * header (there can be several while a secret is being rotated).
 */
export async function verifySvix(opts: {
  secret: string;
  id: string | undefined;
  timestamp: string | undefined;
  signature: string | undefined;
  body: string;
  now?: number;
}): Promise<boolean> {
  const { id, timestamp, signature } = opts;
  if (!id || !timestamp || !signature) return false;

  const sentAt = Number(timestamp);
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(sentAt) || Math.abs(now - sentAt) > TOLERANCE_SECONDS) return false;

  let expected: Uint8Array;
  try {
    expected = await hmac(opts.secret, `${id}.${timestamp}.${opts.body}`);
  } catch {
    return false;
  }

  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    try {
      return equal(fromBase64(value), expected);
    } catch {
      return false;
    }
  });
}

/** Signs like Svix does. Used by the tests to build genuine deliveries. */
export async function signSvix(secret: string, id: string, timestamp: string, body: string) {
  const mac = await hmac(secret, `${id}.${timestamp}.${body}`);
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

async function hmac(secret: string, content: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase64(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(content)));
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const bytes = atob(value);
  const out = new Uint8Array(new ArrayBuffer(bytes.length));
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i);
  return out;
}

/** Constant time for equal lengths, so the comparison leaks nothing about the expected MAC. */
function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
