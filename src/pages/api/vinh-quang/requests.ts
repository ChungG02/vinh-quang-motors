import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { MAX_REQUEST_BYTES, RequestValidationError, validDate, vietnamToday, validateCustomerRequest, type RequestPolicy } from "@site/config/customer-requests";

export const prerender = false;
const runtime = env as unknown as { DB: D1Database; VQ_FORM_HMAC_KEY?: string; VQ_FORM_BOOKING_WINDOW_DAYS?: string };
const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers });
const unavailable = () => json({ ok: false, message: "Hệ thống tiếp nhận chưa sẵn sàng. Vui lòng liên hệ trực tiếp với xưởng." }, 503);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
async function readPolicy(): Promise<RequestPolicy> {
  const row = await runtime.DB.prepare("SELECT enabled, calendar_valid_through, closed_dates_json FROM vq_customer_form_policy WHERE id = 1").first<{ enabled: number; calendar_valid_through: string | null; closed_dates_json: string }>();
  if (!row) return { enabled: false, validThrough: null, closedDates: [] };
  const dates: unknown = JSON.parse(row.closed_dates_json);
  const datesValid = Array.isArray(dates) && dates.every(d => typeof d === "string" && validDate(d));
  const days = Number(runtime.VQ_FORM_BOOKING_WINDOW_DAYS);
  const rollingWindow = Number.isInteger(days) && days >= 1 && days <= 90;
  const validThrough = rollingWindow
    ? new Date(Date.parse(vietnamToday() + "T00:00:00Z") + days * 86400_000).toISOString().slice(0, 10)
    : row.calendar_valid_through && validDate(row.calendar_valid_through) ? row.calendar_valid_through : null;
  return { enabled: row.enabled === 1 && (runtime.VQ_FORM_HMAC_KEY?.length ?? 0) >= 32, validThrough: datesValid ? validThrough : null, closedDates: datesValid ? dates as string[] : [] };
}
async function digest(key: CryptoKey, text: string) {
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
async function readSmallJson(request: Request): Promise<unknown> {
  const length = request.headers.get("content-length");
  if (length && Number(length) > MAX_REQUEST_BYTES) throw new RequestValidationError("Dữ liệu quá dài.");
  const reader = request.body?.getReader();
  if (!reader) throw new RequestValidationError("Thiếu dữ liệu.");
  let total = 0; const chunks: Uint8Array[] = [];
  try { while (true) { const { done, value } = await reader.read(); if (done) break; total += value.byteLength; if (total > MAX_REQUEST_BYTES) { await reader.cancel(); throw new RequestValidationError("Dữ liệu quá dài."); } chunks.push(value); } } finally { reader.releaseLock(); }
  const body = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); } catch { throw new RequestValidationError("Dữ liệu không hợp lệ."); }
}
export const GET: APIRoute = async () => {
  try { const policy = await readPolicy(); return json({ ok: true, ...policy, today: vietnamToday() }); } catch { return unavailable(); }
};
export const POST: APIRoute = async ({ request, url }) => {
  // JSON-only, same-origin requests; no CORS access, no public read of submissions.
  if (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site") return json({ ok: false, message: "Nguồn gửi không hợp lệ." }, 403);
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return json({ ok: false, message: "Định dạng yêu cầu không hợp lệ." }, 415);
  try {
    const policy = await readPolicy(); if (!policy.enabled) return unavailable();
    const raw = await readSmallJson(request);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new RequestValidationError("Dữ liệu không hợp lệ.");
    const data = raw as Record<string, unknown>;
    if (data.website !== "" || typeof data.requestKey !== "string" || !UUID.test(data.requestKey)) throw new RequestValidationError("Yêu cầu không hợp lệ. Vui lòng tải lại trang.");
    const payload = validateCustomerRequest(data, policy);
    const key = await crypto.subtle.importKey("raw", encoder.encode(runtime.VQ_FORM_HMAC_KEY!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const body = JSON.stringify(payload);
    // Store keyed digests, never raw IP addresses. CF supplies Connecting-IP on Workers.
    const [payloadDigest, ipDigest, phoneDigest] = await Promise.all([
      digest(key, `payload:${body}`), digest(key, `ip:${request.headers.get("CF-Connecting-IP") ?? "unknown"}`), digest(key, `phone:${payload.phone}`),
    ]);
    const now = Date.now(); const id = crypto.randomUUID();
    const db = runtime.DB;
    const findByKey = () => db.prepare("SELECT id, payload_digest FROM vq_customer_requests WHERE request_key = ?").bind(data.requestKey).first<{ id: string; payload_digest: string }>();
    const success = (receipt: string, duplicate: boolean) => json({ ok: true, receipt, duplicate, message: "Vinh Quang đã tiếp nhận yêu cầu. Nhân viên sẽ liên hệ lại; đây chưa phải xác nhận lịch hẹn." }, duplicate ? 200 : 201);
    const old = await findByKey();
    if (old) return old.payload_digest === payloadDigest ? success(old.id, true) : json({ ok: false, message: "Mã gửi đã dùng cho nội dung khác. Vui lòng gửi lại." }, 409);
    // Single atomic INSERT: throttle and duplicate checks are evaluated by D1 together with write.
    const inserted = await db.prepare(`INSERT INTO vq_customer_requests
      (id, request_key, kind, payload_json, payload_digest, ip_digest, phone_digest, created_at, consent_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM vq_customer_requests WHERE ip_digest = ? AND created_at >= ?) < 8
        AND (SELECT COUNT(*) FROM vq_customer_requests WHERE phone_digest = ? AND created_at >= ?) < 3
        AND NOT EXISTS (SELECT 1 FROM vq_customer_requests WHERE payload_digest = ? AND created_at >= ?)
      ON CONFLICT(request_key) DO NOTHING`).bind(id, data.requestKey, payload.kind, body, payloadDigest, ipDigest, phoneDigest, now, now, ipDigest, now - 3600_000, phoneDigest, now - 3600_000, payloadDigest, now - 600_000).run();
    if (!inserted.success) return unavailable();
    if (inserted.meta.changes === 1) return success(id, false);
    const concurrent = await findByKey();
    if (concurrent) return concurrent.payload_digest === payloadDigest ? success(concurrent.id, true) : json({ ok: false, message: "Mã gửi đã dùng cho nội dung khác." }, 409);
    // A different key with identical payload is suppressed. Do not reveal another receipt.
    return json({ ok: false, message: "Yêu cầu tương tự vừa được tiếp nhận hoặc vượt giới hạn gửi. Vui lòng chờ nhân viên liên hệ hoặc gọi xưởng." }, 429);
  } catch (error) {
    if (error instanceof RequestValidationError) return json({ ok: false, message: error.message }, 400);
    // Intentionally do not log input, query bindings or personal data.
    console.error("VQ customer request storage unavailable");
    return unavailable();
  }
};
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { ...headers, Allow: "GET, POST" } });
