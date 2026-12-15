// A Turnstile token is single-use. Exchange it for a signed, conversation-bound
// browser-session cookie after Siteverify succeeds; never trust a client flag.
const COOKIE = "__Host-vq-chat-session";
const LIFETIME_MS = 8 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
export interface ChatVerification {
  conversationId: string;
  expiresAt: number;
}
async function key(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
function input(origin: string, payload: string) {
  return encoder.encode(`vq-chat-session:v1\n${origin}\n${payload}`);
}
export async function issueChatVerification(
  secret: string,
  origin: string,
  conversationId: string,
  now = Date.now(),
): Promise<{ verification: ChatVerification; cookie: string }> {
  if (!secret || !UUID.test(conversationId))
    throw new Error("Invalid chat session");
  const expiresAt = now + LIFETIME_MS;
  const payload = `${conversationId}.${expiresAt}`;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    input(origin, payload),
  );
  const hex = Array.from(new Uint8Array(signature), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return {
    verification: { conversationId, expiresAt },
    // No Max-Age/Expires: browser-session cookie, bounded server-side as well.
    cookie: `${COOKIE}=${payload}.${hex}; Path=/; Secure; HttpOnly; SameSite=Strict`,
  };
}
export async function readChatVerification(
  request: Request,
  secret: string | undefined,
  origin: string,
  now = Date.now(),
): Promise<ChatVerification | null> {
  if (!secret) return null;
  const value = request.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!value || value.length > 160) return null;
  const [conversationId, expires, signature, extra] = value.split(".");
  const expiresAt = Number(expires);
  if (
    extra !== undefined ||
    !UUID.test(conversationId ?? "") ||
    !/^\d{13}$/.test(expires ?? "") ||
    !/^[0-9a-f]{64}$/.test(signature ?? "") ||
    expiresAt <= now ||
    expiresAt > now + LIFETIME_MS
  )
    return null;
  const bytes = Uint8Array.from(signature.match(/../g)!, (s) =>
    parseInt(s, 16),
  );
  const valid = await crypto.subtle.verify(
    "HMAC",
    await key(secret),
    bytes,
    input(origin, `${conversationId}.${expires}`),
  );
  return valid ? { conversationId, expiresAt } : null;
}
