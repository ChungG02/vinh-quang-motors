/** Site policy for customer-request forms. No CMS or database access. */
export const CUSTOMER_REQUEST_API = "/api/vinh-quang/requests";
export const MAX_REQUEST_BYTES = 16_384;
export type RequestKind = "appointment" | "contact" | "question";
export type RequestPolicy = { enabled: boolean; validThrough: string | null; closedDates: string[] };
export type CustomerRequest = {
  kind: RequestKind; name: string; phone: string; email: string; topic: string;
  brand: string; model: string; vehicle: string; service: string; date: string;
  message: string; consent: true;
};
export class RequestValidationError extends Error {}
export const vietnamToday = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
export function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
export function normalizePhone(value: string): string {
  const phone = value.replace(/[\s.()-]/g, "").replace(/^\+84/, "0");
  if (!/^0\d{9,10}$/.test(phone)) throw new RequestValidationError("Vui lòng nhập số điện thoại Việt Nam hợp lệ.");
  return phone;
}
export function appointmentError(date: string, policy: RequestPolicy, today = vietnamToday()): string | null {
  if (!validDate(date) || date < today) return "Vui lòng chọn ngày hợp lệ, không trước hôm nay.";
  if (!policy.validThrough || date > policy.validThrough) return "Ngày này chưa có lịch làm việc được xác nhận. Vui lòng liên hệ xưởng.";
  if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0 || policy.closedDates.includes(date)) return "Xưởng không tiếp nhận đặt lịch vào Chủ Nhật hoặc ngày nghỉ đã công bố.";
  return null;
}
export function validateCustomerRequest(input: unknown, policy: RequestPolicy, today = vietnamToday()): CustomerRequest {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new RequestValidationError("Dữ liệu không hợp lệ.");
  const raw = input as Record<string, unknown>;
  if (raw.kind !== "appointment" && raw.kind !== "contact" && raw.kind !== "question") throw new RequestValidationError("Loại yêu cầu không hợp lệ.");
  const kind = raw.kind;
  function field(key: string, max: number, required = false): string {
    const value = raw[key] ?? "";
    if (typeof value !== "string" || value.length > max || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) throw new RequestValidationError("Một trường thông tin không hợp lệ hoặc quá dài.");
    const result = value.trim();
    if (required && !result) throw new RequestValidationError("Vui lòng điền đủ thông tin bắt buộc.");
    return result;
  }
  if (raw.consent !== true && raw.consent !== "yes") throw new RequestValidationError("Vui lòng đồng ý để Vinh Quang tiếp nhận và liên hệ lại.");
  const name = field("name", 100, true);
  if (name.length < 2) throw new RequestValidationError("Vui lòng nhập họ và tên.");
  const phone = normalizePhone(field("phone", 32, true));
  const email = field("email", 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestValidationError("Email không hợp lệ.");
  const date = kind === "appointment" ? field("date", 10, true) : "";
  if (kind === "appointment") { const error = appointmentError(date, policy, today); if (error) throw new RequestValidationError(error); }
  const message = field("message", 4000, kind !== "appointment");
  const vehicle = kind === "question" ? field("vehicle", 150, true) : field("vehicle", 150);
  return { kind, name, phone, email, topic: field("topic", 150), brand: field("brand", 100), model: field("model", 150), vehicle, service: field("service", 150), date, message, consent: true };
}
