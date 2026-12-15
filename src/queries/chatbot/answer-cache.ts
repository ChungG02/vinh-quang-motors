/** Exact shared answer cache. Only explicitly approved, public, standalone FAQs.
 * No raw free-form prompts, visitor identifiers, history or diagnostics enter KV.
 */
export const CACHE_SCHEMA = "v1";
export const CACHE_PREFIX = `chatbot:answer:${CACHE_SCHEMA}:vi:`;
const HOUR = 3600;
const DAY = 24 * HOUR;
const MAX_VALUE = 64_000;
export type CacheStatus = "HIT" | "MISS" | "BYPASS";
export type CacheTopic =
  "general" | "maintenance" | "product" | "service" | "warranty";
export interface CachePolicy {
  question: string;
  topic: CacheTopic;
  ttl: number;
}
const TOPICS: Record<
  CacheTopic,
  { ttl: number; questions: readonly string[] }
> = {
  general: {
    ttl: 7 * DAY,
    questions: [
      "Động cơ ô tô hoạt động như thế nào",
      "Hộp số tự động hoạt động như thế nào",
      "Hộp số CVT là gì",
      "Hộp số tự động là gì",
      "Xe hybrid là gì",
      "Xe điện là gì",
      "Dầu động cơ có tác dụng gì",
      "Dầu hộp số có tác dụng gì",
      "Lọc gió động cơ có tác dụng gì",
      "Lọc gió điều hòa có tác dụng gì",
      "Nước làm mát động cơ có tác dụng gì",
      "Hệ thống điều hòa ô tô hoạt động như thế nào",
      "Động cơ diesel và động cơ xăng khác nhau như thế nào",
    ],
  },
  maintenance: {
    ttl: 3 * DAY,
    questions: [
      "Bao lâu nên thay dầu động cơ ô tô",
      "Bao lâu nên thay dầu ô tô",
      "Bao lâu nên thay nhớt ô tô",
      "Khi nào nên thay dầu động cơ ô tô",
      "Khi nào cần thay dầu động cơ",
      "Khi nào cần thay nhớt ô tô",
      "Tại sao cần bảo dưỡng ô tô định kỳ",
      "Bảo dưỡng ô tô định kỳ gồm những gì",
      "Bảo dưỡng ô tô gồm những hạng mục nào",
      "Bao lâu nên bảo dưỡng ô tô",
      "Bao lâu nên thay lọc dầu động cơ",
      "Bao lâu nên thay lọc gió động cơ",
      "Bao lâu nên thay lọc gió điều hòa",
      "Bao lâu nên thay nước làm mát động cơ",
      "Bao lâu nên thay dầu hộp số",
      "Cách chăm sóc ô tô định kỳ",
      "Chu kỳ thay dầu động cơ là bao lâu",
    ],
  },
  product: {
    ttl: DAY,
    questions: [
      "Vinh Quang cung cấp những loại phụ tùng nào",
      "Vinh Quang có những loại phụ tùng nào",
      "Lọc dầu động cơ là gì",
      "Lọc dầu động cơ có tác dụng gì",
      "Lọc nhớt ô tô là gì",
      "Bugi có tác dụng gì",
      "Bugi ô tô là gì",
      "Ắc quy ô tô có tác dụng gì",
      "Ắc quy ô tô là gì",
    ],
  },
  service: {
    ttl: DAY,
    questions: [
      "Vinh Quang có những dịch vụ sửa chữa nào",
      "Vinh Quang có những dịch vụ gì",
      "Vinh Quang cung cấp những dịch vụ gì",
      "Vinh Quang có những dịch vụ nào",
      "Các dịch vụ của Vinh Quang là gì",
      "Quy trình tiếp nhận xe tại Vinh Quang như thế nào",
      "Dịch vụ bảo dưỡng ô tô của Vinh Quang gồm những gì",
      "Dịch vụ thân vỏ và sơn của Vinh Quang là gì",
      "Dịch vụ kiểm tra chẩn đoán của Vinh Quang là gì",
    ],
  },
  warranty: {
    ttl: HOUR,
    questions: [
      "Chính sách bảo hành sửa chữa hiện nay như thế nào",
      "Chính sách bảo hành của Vinh Quang là gì",
      "Chính sách bảo hành sửa chữa của Vinh Quang như thế nào",
      "Điều kiện bảo hành tại Vinh Quang là gì",
    ],
  },
};
export const PUBLIC_FAQ_QUESTIONS = Object.values(TOPICS).flatMap(
  (topic) => topic.questions,
);
/** Do not fold Vietnamese accents, strip numbers, or conflate punctuation. */
export function normalizeCacheQuestion(question: string): string {
  return question
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/\?$/u, "")
    .trim()
    .toLocaleLowerCase("vi");
}
const policies = new Map<string, CachePolicy>();
for (const [topic, rule] of Object.entries(TOPICS) as [
  CacheTopic,
  (typeof TOPICS)[CacheTopic],
][]) {
  for (const question of rule.questions) {
    const normalized = normalizeCacheQuestion(question);
    if (policies.has(normalized)) throw new Error("Duplicate cache FAQ");
    policies.set(normalized, { question: normalized, topic, ttl: rule.ttl });
  }
}
export function cachePolicy(
  question: string,
  hasHistory: boolean,
): CachePolicy | null {
  if (hasHistory || question.length > 250 || /[\p{Cc}\p{Cf}]/u.test(question))
    return null;
  return policies.get(normalizeCacheQuestion(question)) ?? null;
}
export async function sha256(text: string): Promise<string> {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export interface CacheSource {
  id: number;
  title: string;
  url: string;
  collection: string;
  heading: string | null;
}
export interface CacheAnswer {
  answer: string;
  sources: CacheSource[];
  model: string;
  mode: string;
  degraded: boolean;
  incomplete: boolean;
}
export interface CacheKV {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options: { expirationTtl: number },
  ): Promise<void>;
}
export interface CacheScope {
  origin: string;
  model: string;
  thinking: string;
  instructionHash: string;
  knowledgeVersion: string;
  generation: string;
}
export async function answerCacheKey(
  policy: CachePolicy,
  scope: CacheScope,
): Promise<string> {
  return (
    CACHE_PREFIX +
    (await sha256(
      JSON.stringify([
        scope.origin,
        scope.model,
        scope.thinking,
        scope.instructionHash,
        scope.knowledgeVersion,
        scope.generation,
        policy.question,
        policy.topic,
        policy.ttl,
      ]),
    ))
  );
}
interface CacheRecord extends CacheAnswer {
  schema: string;
  key: string;
  question: string;
  topic: CacheTopic;
  locale: "vi";
  knowledgeVersion: string;
  instructionVersion: string;
  generation: string;
  createdAt: number;
  expiresAt: number;
}
const ALLOWED_MODES = new Set([
  "repair",
  "maintenance",
  "product_lookup",
  "comparison",
  "service",
  "warranty",
]);
const COLLECTIONS = new Set(["pages", "posts", "products", "services"]);
// Defense in depth. The FAQ allowlist is the primary input privacy boundary;
// regex checks are best-effort, not a comprehensive PII detector.
function sensitiveOrDynamic(text: string): boolean {
  return /\[đã ẩn|\[số điện thoại chưa xác minh\]|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?<!\d)(?:\+?84|0)(?:[ .()-]*\d){8,10}(?!\d)|\b[A-HJ-NPR-Z0-9]{17}\b|\b\d{2}[A-Z]{1,2}[- .]?\d{3}[. -]?\d{2}\b|(?:họ tên|tên khách hàng|khách hàng|biển số|địa chỉ nhà|số căn cước|CCCD|số điện thoại|VIN)\s*[:：]|(?<!\d)(?:\d[\d.,]*\s*(?:VNĐ|VND|đồng|₫)|\d[\d.,]*\s*(?:triệu|nghìn|ngàn)\s*đồng)(?![\p{L}\p{N}])|(?:còn hàng|hết hàng|tồn kho)\s*[:：]?\s*(?:\d|có|không)|(?:không đủ dữ liệu|chưa đủ dữ liệu|không tìm thấy nguồn|chưa thể xác nhận|chưa thể xác minh|không thể xác nhận|không có nguồn phù hợp|không có thông tin cụ thể|chưa có thông tin cụ thể|không có dữ liệu|chưa có dữ liệu|không thể tạo câu trả lời|vui lòng cung cấp thêm thông tin)/iu.test(
    text,
  );
}
function isObject(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
/** Validate generated and retrieved values identically. Rebuild allowed fields only. */
export function cacheableAnswer(
  value: unknown,
  origin: string,
  expectedMode: string,
): CacheAnswer | null {
  if (
    !isObject(value) ||
    value.degraded !== false ||
    value.incomplete !== false ||
    value.mode !== expectedMode ||
    !ALLOWED_MODES.has(expectedMode)
  )
    return null;
  if (
    typeof value.answer !== "string" ||
    !value.answer.trim() ||
    value.answer.length > 18000 ||
    sensitiveOrDynamic(value.answer)
  )
    return null;
  if (
    typeof value.model !== "string" ||
    !/^[a-zA-Z0-9._-]{1,200}$/.test(value.model)
  )
    return null;
  if (
    !Array.isArray(value.sources) ||
    value.sources.length < 1 ||
    value.sources.length > 6
  )
    return null;
  const sources: CacheSource[] = [];
  const ids = new Set<number>();
  for (const s of value.sources) {
    if (
      !isObject(s) ||
      typeof s.id !== "number" ||
      !Number.isInteger(s.id) ||
      s.id < 1 ||
      s.id > 6 ||
      ids.has(s.id) ||
      typeof s.title !== "string" ||
      !s.title.trim() ||
      s.title.length > 1000 ||
      typeof s.url !== "string" ||
      s.url.length > 2000 ||
      typeof s.collection !== "string" ||
      !COLLECTIONS.has(s.collection) ||
      !(
        s.heading === null ||
        (typeof s.heading === "string" && s.heading.length <= 500)
      )
    )
      return null;
    if (sensitiveOrDynamic(s.title + "\n" + (s.heading ?? ""))) return null;
    try {
      const u = new URL(s.url);
      if (
        u.protocol !== "https:" ||
        u.origin !== origin ||
        u.username ||
        u.password ||
        u.search ||
        u.hash
      )
        return null;
    } catch {
      return null;
    }
    ids.add(s.id);
    sources.push({
      id: s.id,
      title: s.title,
      url: s.url,
      collection: s.collection,
      heading: s.heading,
    });
  }
  const refs = [...value.answer.matchAll(/\[(\d+)\]/g)].map((m) =>
    Number(m[1]),
  );
  if (
    !refs.length ||
    refs.some((id) => !ids.has(id)) ||
    [...ids].some((id) => !refs.includes(id))
  )
    return null;
  return {
    answer: value.answer,
    sources,
    model: value.model,
    mode: expectedMode,
    degraded: false,
    incomplete: false,
  };
}
export interface CacheOutcome {
  cacheStatus: CacheStatus;
  cacheStored: boolean;
  cacheReason: string;
}
export interface CacheOptions<T extends CacheAnswer> {
  enabled: boolean;
  kv?: CacheKV;
  question: string;
  hasHistory: boolean;
  origin: string;
  model: string;
  thinking: string;
  instructionHash: string;
  generation: string;
  mode: string;
  knowledge: () => Promise<string | null>;
  generate: () => Promise<T>;
  now?: () => number;
}
/** Cache failure is fail-open. Generator is called once, never retried here. */
export async function withAnswerCache<T extends CacheAnswer>(
  o: CacheOptions<T>,
): Promise<(T | CacheAnswer) & CacheOutcome> {
  const outcome = (
    value: T | CacheAnswer,
    cacheStatus: CacheStatus,
    cacheStored: boolean,
    cacheReason: string,
  ) => ({ ...value, cacheStatus, cacheStored, cacheReason });
  const bypass = async (reason: string) =>
    outcome(await o.generate(), "BYPASS", false, reason);
  if (!o.enabled || !o.kv) return bypass("disabled");
  const policy = cachePolicy(o.question, o.hasHistory);
  if (!policy || !ALLOWED_MODES.has(o.mode))
    return bypass("question_not_eligible");
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(o.generation))
    return bypass("invalid_generation");
  const now = o.now ?? Date.now;
  let scope: CacheScope, key: string, raw: string | null;
  try {
    const knowledgeVersion = await o.knowledge();
    if (!knowledgeVersion) return bypass("knowledge_not_ready");
    scope = {
      origin: o.origin,
      model: o.model,
      thinking: o.thinking,
      instructionHash: o.instructionHash,
      generation: o.generation,
      knowledgeVersion,
    };
    key = await answerCacheKey(policy, scope);
    raw = await o.kv.get(key);
  } catch {
    return bypass("cache_read_unavailable");
  }
  if (raw && new TextEncoder().encode(raw).length <= MAX_VALUE) {
    try {
      const r: unknown = JSON.parse(raw);
      if (
        isObject(r) &&
        r.schema === CACHE_SCHEMA &&
        r.key === key &&
        r.question === policy.question &&
        r.topic === policy.topic &&
        r.locale === "vi" &&
        r.knowledgeVersion === scope.knowledgeVersion &&
        r.instructionVersion === scope.instructionHash &&
        r.generation === scope.generation &&
        typeof r.createdAt === "number" &&
        typeof r.expiresAt === "number" &&
        Number.isFinite(r.createdAt) &&
        Number.isFinite(r.expiresAt) &&
        r.createdAt <= now() &&
        r.expiresAt > now() &&
        r.expiresAt - r.createdAt === policy.ttl * 1000
      ) {
        const cached = cacheableAnswer(r, o.origin, o.mode);
        // Guard against a concurrent publish / sync during the KV read.
        if (cached && (await o.knowledge()) === scope.knowledgeVersion)
          return outcome(cached, "HIT", false, "reused");
      }
    } catch {
      /* malformed entry or snapshot error: fall back to generation */
    }
  }
  const generated = await o.generate();
  const safe = cacheableAnswer(generated, o.origin, o.mode);
  if (!safe) return outcome(generated, "MISS", false, "answer_not_eligible");
  try {
    if ((await o.knowledge()) !== scope.knowledgeVersion)
      return outcome(generated, "MISS", false, "knowledge_changed");
    const createdAt = now();
    const record: CacheRecord = {
      ...safe,
      schema: CACHE_SCHEMA,
      key,
      question: policy.question,
      topic: policy.topic,
      locale: "vi",
      knowledgeVersion: scope.knowledgeVersion,
      instructionVersion: scope.instructionHash,
      generation: scope.generation,
      createdAt,
      expiresAt: createdAt + policy.ttl * 1000,
    };
    const value = JSON.stringify(record);
    if (new TextEncoder().encode(value).length > MAX_VALUE)
      return outcome(generated, "MISS", false, "value_too_large");
    await o.kv.put(key, value, { expirationTtl: policy.ttl });
    return outcome(generated, "MISS", true, "stored");
  } catch {
    return outcome(generated, "MISS", false, "cache_write_unavailable");
  }
}
