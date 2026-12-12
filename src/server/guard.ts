/*
 * Request hardening for /api/chat.
 *
 * Everything here is cheap and in-memory. The point is to make abuse of the
 * endpoint (huge payloads, floods, junk shapes) fail fast, not to be a full
 * auth system — keys already cover that.
 */

export const LIMITS = {
  /** Per-key messages per minute — matches the "hold to spam" reality. */
  perKeyPerMinute: 20,
  /** Per-IP messages per minute, so one person can't spin up many keys. */
  perIpPerMinute: 40,
  /** Total request body, bytes. */
  maxBodyBytes: 8 * 1024 * 1024,
  /** A single uploaded image, characters of base64. ~4MB decoded. */
  maxImageChars: 5_500_000,
  /** Max images attached to one message. */
  maxImages: 4,
  /** Max characters in one user message. */
  maxTextChars: 32_000,
  /** Max number of messages a client may send as history. */
  maxMessages: 120,
};

type Bucket = { count: number; reset: number };

/* Map<id, Bucket> with lazy pruning so a long-lived process can't leak. */
const buckets = new Map<string, Bucket>();
let lastPrune = Date.now();

function prune() {
  const now = Date.now();
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
}

export function rateLimit(id: string, limit: number): { ok: boolean; retryAfter: number } {
  prune();
  const now = Date.now();
  let b = buckets.get(id);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + 60_000 };
    buckets.set(id, b);
  }
  b.count++;
  return { ok: b.count <= limit, retryAfter: Math.ceil((b.reset - now) / 1000) };
}

export function clientIp(req: Request): string {
  const h = req.headers;
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return h.get("x-real-ip") || h.get("cf-connecting-ip") || "unknown";
}

/** Validate the shape of an incoming message list. Returns an error string or null. */
export function validateMessages(messages: unknown): string | null {
  if (!Array.isArray(messages)) return "messages must be an array";
  if (messages.length === 0) return "no messages";
  if (messages.length > LIMITS.maxMessages) return `too many messages (max ${LIMITS.maxMessages})`;

  for (const raw of messages) {
    if (!raw || typeof raw !== "object") return "bad message shape";
    const m = raw as Record<string, unknown>;
    if (m.role !== "user" && m.role !== "assistant") return "bad role";
    if (typeof m.text !== "string") return "bad text";
    if (m.text.length > LIMITS.maxTextChars) return `message too long (max ${LIMITS.maxTextChars})`;

    if (m.images !== undefined) {
      if (!Array.isArray(m.images)) return "images must be an array";
      if (m.images.length > LIMITS.maxImages) return `too many images (max ${LIMITS.maxImages})`;
      for (const img of m.images) {
        if (typeof img !== "string") return "bad image";
        if (img.length > LIMITS.maxImageChars) return "image too large";
        // Only base64 data URLs from the browser, not arbitrary remote URLs.
        if (!/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(img)) {
          return "image must be a base64 data URL";
        }
      }
    }
  }
  return null;
}

/** Rough byte size of the raw body, checked before JSON.parse. */
export function bodyTooLarge(raw: string): boolean {
  return raw.length > LIMITS.maxBodyBytes;
}
