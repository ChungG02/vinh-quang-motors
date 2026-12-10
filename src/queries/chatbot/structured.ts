import { fold, redactText } from "./privacy";
import { extractScientificSections } from "./portable-text";
import {
  publicSourcePath,
  sourceTable,
  type ChatCollection,
  structuredFields,
} from "./extract-content";
import type {
  SelectedEvidenceSource,
  SelectedEvidenceContext,
} from "./evidence";
export async function exactCount(
  db: D1Database,
  question: string,
): Promise<string | null> {
  const s = fold(question)
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Only answer unqualified counts. Unknown filters must never become a total.
  const subject =
    "(?:website(?: vinh quang)?|trang web(?: vinh quang)?|vinh quang)";
  const kinds = "(san pham|phu tung|bai viet|bai|posts|pages|trang|dich vu)";
  const suffix =
    "(?: tieng viet)?(?: da xuat ban| cong khai| dang hien thi)?(?: tren (?:website|trang web)(?: vinh quang)?)?";
  const direct = new RegExp(
    `^(?:${subject} )?(?:hien tai )?(?:co )?bao nhieu ${kinds}${suffix}$`,
  );
  const total = new RegExp(
    `^(?:tong so|so luong) ${kinds}(?: dang hien thi| cong khai| da xuat ban)?(?: cua ${subject}| tren ${subject})?(?: la bao nhieu)?$`,
  );
  const match = direct.exec(s) ?? total.exec(s);
  if (
    !match ||
    !/(website|trang web|vinh quang|hien tai|tong so|so luong)/.test(s)
  )
    return null;
  const k = match[1];
  const collection: ChatCollection =
    k === "san pham" || k === "phu tung"
      ? "products"
      : k === "dich vu"
        ? "services"
        : k === "pages" || k === "trang"
          ? "pages"
          : "posts";
  const label =
    collection === "products"
      ? "sản phẩm"
      : collection === "services"
        ? "dịch vụ"
        : collection === "pages"
          ? "trang"
          : "bài viết";
  const where =
    collection === "services"
      ? "AND COALESCE(json_extract(r.data,'$.enabled'),0) IN (1,'true') AND COALESCE(json_extract(r.data,'$.show_in_archive'),0) IN (1,'true')"
      : collection === "pages"
        ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'"
        : "";
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM ${sourceTable(collection)} e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection=? WHERE e.status='published' AND e.deleted_at IS NULL AND e.locale='vi' ${where}`,
    )
    .bind(collection)
    .first<{ n: number }>();
  if (!row) return null;
  return `Hiện có ${row.n.toLocaleString("vi-VN")} ${label} tiếng Việt ${collection === "services" ? "đang bật hiển thị danh sách dịch vụ" : "đã xuất bản công khai" + (collection === "pages" ? " (không tính trang xác nhận)" : "")}. Số liệu được đếm trực tiếp từ CMS tại thời điểm truy vấn.`;
}
export async function officialEvidence(
  db: D1Database,
  mode: string,
  origin: string,
  question: string,
): Promise<{
  contexts: SelectedEvidenceContext[];
  sources: SelectedEvidenceSource[];
}> {
  let targets: string[] = [];
  if (mode === "warranty") targets = ["bao-hanh-sua-chua"];
  else if (mode === "booking") targets = ["dat-lich-bao-duong-sua-chua"];
  else if (mode === "company_info") targets = ["lien-he", "gioi-thieu"];
  else if (mode === "safety_critical" && /cuu ho|hotline/.test(fold(question)))
    targets = ["cuu-ho-giao-thong", "lien-he"];
  const contexts: SelectedEvidenceContext[] = [];
  const sources: SelectedEvidenceSource[] = [];
  for (const slug of targets) {
    const row = await db
      .prepare(
        `SELECT r.data AS data FROM ec_pages e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection='pages' WHERE e.slug=? AND e.locale='vi' AND e.status='published' AND e.deleted_at IS NULL LIMIT 1`,
      )
      .bind(slug)
      .first<{ data: string }>();
    if (!row) continue;
    const d = JSON.parse(row.data) as Record<string, unknown>;
    const raw = [
      structuredFields("pages", d),
      d.excerpt,
      ...extractScientificSections(d.content).map(
        (v) => `${v.heading}\n${v.text}`,
      ),
    ]
      .filter((x) => typeof x === "string")
      .join("\n");
    const evidence = redactText(
      raw,
      slug === "lien-he" || slug === "cuu-ho-giao-thong",
    ).slice(0, 4500);
    if (!evidence) continue;
    const id = sources.length + 1,
      title = String(d.title ?? slug),
      url = new URL(publicSourcePath("pages", slug, d), origin).href;
    contexts.push({ id, title, collection: "pages", evidence });
    sources.push({
      id,
      title,
      collection: "pages",
      url,
      heading: null,
      score: 1,
      excerpt: evidence.slice(0, 260),
    });
  }
  if (
    mode === "service" &&
    /dich vu nao|nhung dich vu|co.*dich vu|danh sach dich vu/.test(
      fold(question),
    )
  ) {
    const rows = await db
      .prepare(
        `SELECT e.slug,r.data FROM ec_services e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection='services' WHERE e.locale='vi' AND e.status='published' AND e.deleted_at IS NULL AND COALESCE(json_extract(r.data,'$.enabled'),0) IN (1,'true') AND COALESCE(json_extract(r.data,'$.show_in_archive'),0) IN (1,'true') ORDER BY e.slug LIMIT 30`,
      )
      .all<{ slug: string; data: string }>();
    const items = (rows.results ?? []).map((r) => {
      const d = JSON.parse(r.data) as Record<string, unknown>;
      return `${String(d.title ?? r.slug)}: ${String(d.summary ?? "")}`;
    });
    if (items.length) {
      const id = sources.length + 1,
        title = "Danh sách dịch vụ đang hiển thị",
        evidence = redactText(items.join("\n"), true).slice(0, 4500),
        url = new URL(publicSourcePath("pages", "dich-vu"), origin).href;
      contexts.push({ id, title, collection: "services", evidence });
      sources.push({
        id,
        title,
        collection: "services",
        url,
        heading: null,
        score: 1,
        excerpt: evidence.slice(0, 260),
      });
    }
  }
  // Exact literal part numbers and model/brand matches in structured published fields.
  if (["product_lookup", "compatibility", "pricing"].includes(mode)) {
    const rows = await db
      .prepare(
        `SELECT e.slug,r.data FROM ec_products e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection='products' WHERE e.locale='vi' AND e.status='published' AND e.deleted_at IS NULL LIMIT 500`,
      )
      .all<{ slug: string; data: string }>();
    const q = fold(question);
    const matches = (rows.results ?? [])
      .map((row) => {
        const d = JSON.parse(row.data) as Record<string, unknown>;
        const part = fold(String(d.part_number ?? "")).trim();
        const models = fold(JSON.stringify(d.compatible_models ?? ""));
        const brand = fold(String(d.brand ?? ""));
        const modelHits = [
          ...new Set(q.match(/\b[a-z0-9][a-z0-9-]{2,}\b/g) ?? []),
        ].filter(
          (t) =>
            ![
              "cho",
              "voi",
              "mua",
              "gia",
              "phu",
              "tung",
              "xe",
              "bao",
              "nhieu",
              "loc",
              "dau",
              "dung",
              "duoc",
              "khong",
              "hang",
            ].includes(t) && models.includes(t),
        );
        const title = fold(String(d.title ?? ""));
        const titleHits = [
          "loc dau",
          "loc nhot",
          "loc gio",
          "bugi",
          "bom abs",
          "ac quy",
          "loc diesel",
          "loc nhien lieu",
        ].filter(
          (t) =>
            q.includes(t) && title.includes(t === "loc nhot" ? "loc dau" : t),
        );
        const exact = part.length >= 4 && q.includes(part);
        return {
          row,
          d,
          score:
            (exact ? 100 : 0) +
            (brand.length > 2 && q.includes(brand) ? 2 : 0) +
            modelHits.length * 3 +
            titleHits.length * 4,
        };
      })
      .filter((x) => x.score >= 4)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    for (const { row, d } of matches) {
      const id = sources.length + 1,
        title = String(d.title ?? row.slug),
        url = new URL(publicSourcePath("products", row.slug), origin).href;
      const evidence = redactText(structuredFields("products", d), true).slice(
        0,
        2000,
      );
      if (!evidence) continue;
      contexts.push({ id, title, collection: "products", evidence });
      sources.push({
        id,
        title,
        collection: "products",
        url,
        heading: null,
        score: 1,
        excerpt: evidence.slice(0, 260),
      });
    }
  }
  return { contexts, sources };
}
