/** Best-effort minimization, not a guarantee of PII detection. */
export function redactText(value: string, publicBusiness = false): string {
  let text = value
    .normalize("NFC")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[đã ẩn email]")
    .replace(/\b[A-HJ-NPR-Z0-9]{17}\b/gi, "[đã ẩn VIN]")
    .replace(
      /(?:khách hàng|họ tên|tên khách hàng)\s*[:：]\s*(?!\[)[^\n;]{1,100}?(?=\s+(?:Nhãn hiệu xe|Số điện thoại|Trả lời|Hỏi)\s*[:：]|[\n;]|$)/giu,
      "Khách hàng: [đã ẩn thông tin cá nhân]",
    );
  if (!publicBusiness)
    text = text.replace(
      /(?<!\d)(?:\+?84|0)(?:[ .()-]*\d){8,10}(?!\d)/g,
      "[đã ẩn số điện thoại]",
    );
  return text;
}
export function fold(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d");
}
