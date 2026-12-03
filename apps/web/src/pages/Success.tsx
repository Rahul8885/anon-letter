import type { DeliveryStatus, TemplateId } from "@anonletter/shared";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { SealEnvelope, type SealPhase } from "../components/envelope/SealEnvelope";
import { Button } from "../components/ui/Button";
import { StaggeredText } from "../components/ui/StaggeredText";
import { Toast, type ToastMessage } from "../components/ui/Toast";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { api } from "../lib/api";
import { room } from "../lib/moods";
import { useComposerStore } from "../store/composerStore";

interface Receipt {
  deliveryMethod?: "email" | "link";
  messageUrl?: string;
  mood?: TemplateId;
  /** True when the composer already played the sealing; the envelope arrives closed. */
  sealed?: boolean;
  /** The letter was saved but their inbox refused it; the link is now the only way in. */
  emailFailed?: boolean;
  /** Their inbox confirmed it; a refresh needn't ask again. */
  delivered?: boolean;
}

/**
 * Resend accepting the email is not the inbox accepting it: a bounce comes back through its
 * webhook seconds or minutes later. While the page is open it asks every few seconds, for a
 * minute, then settles on "on its way".
 */
const POLL_MS = 3000;
const POLL_FOR_MS = 60_000;

/** checking → delivered | bounced | waiting (no answer within the minute). */
type Outcome = "checking" | "delivered" | "bounced" | "waiting";

function refusedToast(id: number, copy: () => void): ToastMessage {
  return {
    id,
    tone: "error",
    title: "Their inbox didn’t accept it.",
    detail: "Nothing reached them. The link below still works.",
    action: { label: "Copy link", onClick: copy },
  };
}

// router state survives a refresh but is frozen at send time; what the page learned since
// (delivered, bounced) lives in the stored copy, so that copy wins
function readReceipt(slug: string | undefined, state: unknown): Receipt | null {
  let stored: Receipt | null = null;
  try {
    const raw = sessionStorage.getItem(`unsaid-receipt-${slug ?? ""}`);
    stored = raw ? (JSON.parse(raw) as Receipt) : null;
  } catch {}
  if (!state && !stored) return null;
  return { ...(state as Receipt | null), ...stored };
}

/**
 * The inverse of the reveal, and deliberately faster. Arriving from the composer the letter
 * is already sealed and simply comes to rest; arriving any other way, the closure presses on
 * once. Sending should feel like an ending, not a form submission.
 */
export function Success() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const [receipt] = useState(() => readReceipt(slug, location.state));
  const byEmail = receipt?.deliveryMethod === "email";
  const [outcome, setOutcome] = useState<Outcome>(() =>
    receipt?.emailFailed ? "bounced" : receipt?.delivered ? "delivered" : "checking",
  );
  const emailFailed = byEmail && outcome === "bounced";
  const emailDelivery = byEmail && !emailFailed;
  const reduced = useReducedMotion();
  const storeMood = useComposerStore((s) => s.mood);
  const mood = receipt?.mood ?? storeMood;
  const reset = useComposerStore((s) => s.reset);
  const [phase, setPhase] = useState<SealPhase>(reduced || receipt?.sealed ? "sealed" : "close");
  const [copied, setCopied] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const linkInput = useRef<HTMLInputElement>(null);
  // a refused inbox is said once, out loud, as the page arrives; the page itself keeps saying it
  const copyRef = useRef(() => {});
  const [toast, setToast] = useState<ToastMessage | null>(() =>
    emailFailed ? refusedToast(1, () => copyRef.current()) : null,
  );
  const canShare = typeof navigator.share === "function";
  // on phones sharing is the likelier gesture, so it leads there; desks copy first
  const [shareFirst] = useState(() => canShare && window.matchMedia("(pointer: coarse)").matches);

  const url = receipt?.messageUrl || `${window.location.origin}/m/${slug ?? ""}`;
  const r = room(mood);
  const [time] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  );

  // ask until the inbox answers or the minute is up; a bounce is said as loudly as a refusal
  useEffect(() => {
    if (!byEmail || !slug || outcome !== "checking") return;
    let stopped = false;
    let timer = 0;
    const until = Date.now() + POLL_FOR_MS;

    function remember(patch: Partial<Receipt>) {
      try {
        const key = `unsaid-receipt-${slug}`;
        const stored = JSON.parse(sessionStorage.getItem(key) ?? "{}") as Receipt;
        sessionStorage.setItem(key, JSON.stringify({ ...stored, ...patch }));
      } catch {}
    }

    function settle(status: DeliveryStatus | null) {
      if (status === "delivered") {
        remember({ delivered: true });
        setOutcome("delivered");
        return true;
      }
      if (status === "bounced" || status === "failed") {
        remember({ emailFailed: true });
        setOutcome("bounced");
        setToast(refusedToast(Date.now(), () => copyRef.current()));
        return true;
      }
      return false;
    }

    async function ask() {
      const status = await api
        .getDelivery(slug as string)
        .then((result) => result.delivery)
        .catch(() => null);
      if (stopped || settle(status)) return;
      if (Date.now() >= until) setOutcome("waiting");
      else timer = window.setTimeout(ask, POLL_MS);
    }

    timer = window.setTimeout(ask, POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [byEmail, slug, outcome]);

  useEffect(() => {
    if (phase === "sealed") return;
    const timer = window.setTimeout(() => setPhase("sealed"), 500);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => {
      setCopied(false);
      setShareStatus("");
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setShareStatus("Link copied. Ready to share.");
    } catch {
      setCopied(false);
      linkInput.current?.focus();
      linkInput.current?.select();
      setShareStatus("Copy was unavailable. The link is selected so you can copy it manually.");
    }
  }

  copyRef.current = copy;

  async function share() {
    try {
      await navigator.share({ title: "A letter for you", url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setShareStatus("Sharing was unavailable. Copy the link instead.");
      }
    }
  }

  function copyButton(variant: "primary" | "secondary") {
    return (
      <Button variant={variant} className="copy-link" onClick={copy}>
        <svg className="copy-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {copied ? <path d="M4 12l5 5 11-11" /> : <path d="M9 9h10v10H9zM5 15V5h10" />}
        </svg>
        {copied ? "Copied" : "Copy link"}
      </Button>
    );
  }

  return (
    <div className="shell" data-mood={mood} style={{ ["--room-glow" as string]: r.glow }}>
      <div className="glow" />

      <main className="success-page" data-arrived={receipt?.sealed ? "sealed" : "fresh"}>
        <SealEnvelope mood={mood} phase={phase} className="success-seal" />

        <div className="success-copy">
          <p
            className="t-label success-label"
            data-outcome={byEmail ? outcome : undefined}
            style={{ color: "rgba(200,169,110,0.62)" }}
            aria-live="polite"
          >
            {emailDelivery && outcome === "checking" && (
              <span className="delivery-dot" aria-hidden="true" />
            )}
            {!byEmail
              ? "Link ready"
              : {
                  checking: "Sending",
                  delivered: "Delivered",
                  waiting: "Sent",
                  bounced: "Not delivered",
                }[outcome]}{" "}
            — {time}
          </p>

          <StaggeredText
            key={emailFailed ? "bounced" : "sent"}
            as="h1"
            className="t-h1 success-title"
            text={
              emailFailed
                ? "It didn’t reach\ntheir inbox."
                : emailDelivery
                  ? "It’s out of\nyour hands now."
                  : "Your letter is sealed.\nPass it along."
            }
            emphasis={[1]}
            play
            startDelay={240}
          />

          <p
            className="measure-caption"
            style={{ color: "var(--text-dim)", marginBottom: "var(--s8)" }}
          >
            {emailFailed
              ? "Your letter is sealed and safe. Only the delivery failed: the address may have a typo, or that mailbox may not exist. Their address was used once and let go, so we can’t try again from here. Send them the link yourself. It opens the same letter, the same way. It stays for six months."
              : `${
                  !emailDelivery
                    ? "Copy the link and send it wherever you like. Anyone with the link can open your letter."
                    : outcome === "delivered"
                      ? "Their inbox accepted it. Their address was used for delivery and discarded."
                      : outcome === "waiting"
                        ? "Some inboxes take a few minutes to answer. Their address was used and discarded, so keep the link below in case it doesn’t arrive."
                        : "Their address was used for delivery and discarded. You can also share the link below."
                } The letter expires in six months.`}
          </p>

          <div className="link-row" data-copied={copied}>
            <input
              ref={linkInput}
              aria-label="Letter link"
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
            />
            {shareFirst ? (
              <Button variant="primary" onClick={share}>
                Share letter
              </Button>
            ) : (
              copyButton("primary")
            )}
          </div>
          <output className="share-status t-caption">{shareStatus}</output>
          {shareFirst
            ? copyButton("secondary")
            : canShare && (
                <Button variant="secondary" onClick={share}>
                  Share letter
                </Button>
              )}

          <div className="hero-actions">
            <Link className="btn btn-secondary" to="/compose" onClick={reset}>
              Write another
            </Link>
            <Link className="btn btn-quiet" to="/">
              Home
            </Link>
          </div>
        </div>
      </main>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
