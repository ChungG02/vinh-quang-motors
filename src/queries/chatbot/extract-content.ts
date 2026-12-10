// Đọc 127 bài Published tiếng Anh bằng EmDash API

/**
 * Vinh Quang AI Chatbot
 * EmDash D1 Published Content Extraction
 *
 * Read only the published revision for the requested locale.
 * Never use draft_revision_id or draft content.
 *
 * This module is server-only and read-only.
 */

export const CONTENT_COLLECTIONS = [
  "pages",
  "posts",
  "products",
  "services",
] as const;

export type ChatCollection = (typeof CONTENT_COLLECTIONS)[number];

/**
 * Published document used by the indexing pipeline.
 */
export interface PublishedDocument {
  id: string;
  slug: string;
  locale: string;
  revisionId: string;
  title: string;
  excerpt: string;
  content: unknown;
  publicPath: string;
  structuredText: string;
}

/**
 * Database query result.
 */
interface PublishedRow {
  entry_id: string;
  entry_slug: string | null;
  live_revision_id: string;
  revision_data: string;
}

/**
 * Fixed collection-to-table mapping.
 *
 * Do not accept arbitrary SQL table names
 * from an API request.
 */
const TABLES: Record<ChatCollection, string> = {
  pages: "ec_pages",
  posts: "ec_posts",
  products: "ec_products",
  services: "ec_services",
};

/**
 * Validate supported content collections.
 */
export function isChatCollection(value: unknown): value is ChatCollection {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(TABLES, value)
  );
}

/**
 * Get a validated EmDash table name.
 */
export function sourceTable(collection: ChatCollection): string {
  if (!isChatCollection(collection)) {
    throw new Error("Unsupported EmDash content collection");
  }

  return TABLES[collection];
}

/**
 * Parse data stored in revisions.data.
 */
function parseLiveRevision(
  value: string,
  collection: ChatCollection,
  entryId: string,
): Record<string, unknown> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Invalid live revision JSON: ${collection}/${entryId}`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(
      `Unexpected live revision format: ${collection}/${entryId}`,
    );
  }

  return parsed as Record<string, unknown>;
}

/**
 * Fetch the next published document in one exact locale.
 *
 * Reading one entry at a time allows indexing
 * to be resumed without processing all documents
 * in a single Cloudflare Worker request.
 */
export async function getNextPublishedDocument(
  db: D1Database,
  collection: ChatCollection,
  locale: string,
  afterId = "",
): Promise<PublishedDocument | null> {
  const table = sourceTable(collection);

  const row = await db
    .prepare(
      `
      SELECT
        e.id AS entry_id,
        e.slug AS entry_slug,
        e.live_revision_id,
        r.data AS revision_data
      FROM ${table} AS e

      INNER JOIN revisions AS r
        ON r.id = e.live_revision_id
        AND r.entry_id = e.id
        AND r.collection = ?

      WHERE e.status = 'published'
        AND e.deleted_at IS NULL
        AND e.locale = ?
        AND e.live_revision_id IS NOT NULL
        AND e.id > ?
        ${collection === "pages" ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'" : ""}
        ${collection === "services" ? "AND COALESCE(json_extract(r.data, '$.enabled'), 0) IN (1, 'true')" : ""}

      ORDER BY e.id ASC
      LIMIT 1
      `,
    )
    .bind(collection, locale, afterId)
    .first<PublishedRow>();

  if (!row) {
    return null;
  }

  /**
   * Read the live revision only.
   * Never read draft_revision_id.
   */
  const live = parseLiveRevision(row.revision_data, collection, row.entry_id);

  /**
   * Products use "description".
   * Other collections use "content".
   */
  const field = collection === "products" ? "description" : "content";

  const content = live[field];

  const title = typeof live.title === "string" ? live.title.trim() : "";

  const slug = (row.entry_slug ?? "").trim();

  /**
   * Do not silently index invalid documents.
   */
  if (!title || !slug) {
    throw new Error(
      `Missing published title, slug or ${field}: ${collection}/${row.entry_id}`,
    );
  }

  return {
    id: row.entry_id,
    slug,
    locale,
    revisionId: row.live_revision_id,
    title,

    excerpt:
      typeof live.excerpt === "string"
        ? live.excerpt.trim()
        : typeof live.summary === "string"
          ? live.summary.trim()
          : "",

    content: content ?? [],
    publicPath: publicSourcePath(collection, slug, live),
    structuredText: structuredFields(collection, live),
  };
}

/**
 * Check whether a revision is still published.
 *
 * This prevents indexing a revision that was
 * unpublished, deleted or replaced during sync.
 */
export async function isPublishedRevision(
  db: D1Database,
  collection: ChatCollection,
  entryId: string,
  revisionId: string,
  locale: string,
): Promise<boolean> {
  const table = sourceTable(collection);

  const result = await db
    .prepare(
      `
      SELECT e.id
      FROM ${table} AS e

      INNER JOIN revisions AS r
        ON r.id = e.live_revision_id
        AND r.entry_id = e.id
        AND r.collection = ?

      WHERE e.id = ?
        AND e.status = 'published'
        AND e.deleted_at IS NULL
        AND e.locale = ?
        ${collection === "pages" ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'" : ""}
        ${collection === "services" ? "AND COALESCE(json_extract(r.data, '$.enabled'), 0) IN (1, 'true')" : ""}
        AND e.live_revision_id = ?

      LIMIT 1
      `,
    )
    .bind(collection, entryId, locale, revisionId)
    .first<{ id: string }>();

  return result !== null;
}

// Services are non-routable in EmDash. Map only known public service pages;
// other public services cite the service landing page. Use route segments,
// never arbitrary content-supplied external URLs.
const SERVICE_SLUGS = new Set([
  "dich-vu-bao-duong",
  "quy-trinh-ky-thuat",
  "dich-vu-than-vo-son",
  "cuu-ho-giao-thong",
  "dich-vu-kiem-tra-chan-doan",
  "dich-vu-sua-chua-dong-co",
  "dich-vu",
  "dich-vu-dien-dieu-hoa",
]);
export function publicSourcePath(
  collection: ChatCollection,
  slug: string,
  live: Record<string, unknown> = {},
): string {
  if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(slug))
    throw new Error("Invalid public slug");
  if (collection === "pages" && slug === "trang-chu") return "/";
  if (collection === "services") {
    const cta = typeof live.cta_url === "string" ? live.cta_url.split("/") : [];
    const target = SERVICE_SLUGS.has(slug)
      ? slug
      : cta.length === 3 &&
          cta[0] === "" &&
          cta[1] === "pages" &&
          SERVICE_SLUGS.has(cta[2] ?? "")
        ? cta[2]!
        : "dich-vu";
    return ["", "pages", target].join("/");
  }
  return ["", collection, encodeURIComponent(slug)].join("/");
}
function fieldText(value: unknown, depth = 0): string {
  if (depth > 3 || value == null) return "";
  if (typeof value === "string" || typeof value === "number")
    return String(value).trim().slice(0, 2000);
  if (Array.isArray(value))
    return value
      .slice(0, 50)
      .map((v) => fieldText(v, depth + 1))
      .filter(Boolean)
      .join("; ");
  if (typeof value === "object")
    return Object.entries(value)
      .slice(0, 30)
      .map(([k, v]) => `${k}: ${fieldText(v, depth + 1)}`)
      .join("; ");
  return "";
}
export function structuredFields(
  collection: ChatCollection,
  data: Record<string, unknown>,
): string {
  const fields =
    collection === "products"
      ? {
          brand: "Hãng sản xuất",
          origin: "Xuất xứ",
          part_number: "Mã phụ tùng",
          compatible_models: "Dòng xe tương thích",
          specifications: "Thông số",
          quote_text: "Báo giá",
          contact_phone: "Điện thoại công khai",
        }
      : collection === "services"
        ? {
            summary: "Tóm tắt dịch vụ",
            contact_phone: "Hotline công khai",
            secondary_contact_phone: "Hotline thứ hai",
            cta_label: "Hành động",
          }
        : collection === "pages"
          ? {
              total_area: "Tổng diện tích",
              workshop_area: "Diện tích xưởng",
              contact_address: "Địa chỉ",
              contact_hotline: "Hotline công khai",
              contact_landline: "Điện thoại bàn",
              contact_email: "Email công khai",
              business_hours: "Giờ làm việc",
            }
          : {};
  return Object.entries(fields)
    .map(([key, label]) => [label, fieldText(data[key])])
    .filter(([, v]) => v)
    .map(([label, v]) => `${label}: ${v}`)
    .join("\n");
}
