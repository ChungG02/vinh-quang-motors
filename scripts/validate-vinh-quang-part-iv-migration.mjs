import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const databasePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-part-iv-validation.db");
const snapshot = JSON.parse(await readFile(resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-iv-production-media.json"), "utf8"));
const ledger = JSON.parse(await readFile(resolve(root, process.argv[4] ?? ".tmp-vinh-quang-part-iv-changes.json"), "utf8"));
const target = new DatabaseSync(resolve(root, process.argv[5] ?? ".tmp-vinh-quang-part-iv.db"), { readOnly: true });
const db = new DatabaseSync(databasePath, { readOnly: true });
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const columns = db.prepare("SELECT name FROM pragma_table_info('ec_pages')").all().map((row) => row.name);
check(columns.includes("content_role"), "ec_pages.content_role missing");
const roleField = db.prepare(`
	SELECT f.required, f.indexed FROM _emdash_fields f
	JOIN _emdash_collections c ON c.id = f.collection_id
	WHERE c.slug = 'pages' AND f.slug = 'content_role'
`).get();
check(roleField?.required === 1 && roleField?.indexed === 1, "Pages.content_role field metadata invalid");
for (const [slug, role] of Object.entries(ledger.pageRoles)) {
	const page = db.prepare("SELECT status, content_role FROM ec_pages WHERE slug = ? AND locale = 'vi'").get(slug);
	check(page?.content_role === role, `Role mismatch: pages/${slug}`);
	check(page?.status === (role === "attachment_redirect" ? "draft" : "published"), `Status mismatch: pages/${slug}`);
}

const seoRows = db.prepare("SELECT * FROM _emdash_seo ORDER BY collection, content_id").all();
check(seoRows.length === ledger.seoEntries.length, `SEO rows ${seoRows.length} != ${ledger.seoEntries.length}`);
const productionMediaIds = new Set(snapshot.rows.map((row) => row.id));
const validationMediaIds = new Set(db.prepare("SELECT id FROM media").all().map((row) => row.id));
for (const row of seoRows) {
	check(Boolean(row.seo_title) && row.seo_title.length <= 60, `Invalid SEO title: ${row.collection}/${row.content_id}`);
	check(Boolean(row.seo_description) && row.seo_description.length <= 155, `Invalid SEO description: ${row.collection}/${row.content_id}`);
	check(row.seo_canonical == null, `SEO canonical must remain route-derived: ${row.collection}/${row.content_id}`);
	check(row.seo_no_index === 0, `Unexpected noindex: ${row.collection}/${row.content_id}`);
	check(row.seo_image == null || productionMediaIds.has(row.seo_image) || validationMediaIds.has(row.seo_image), `Unknown SEO image: ${row.collection}/${row.content_id}`);
}
for (const slug of ledger.draftAttachmentPages) {
	const count = db.prepare(`SELECT COUNT(*) AS count FROM _emdash_seo s JOIN ec_pages p ON p.id = s.content_id WHERE s.collection = 'pages' AND p.slug = ?`).get(slug).count;
	check(count === 0, `Draft attachment has SEO row: ${slug}`);
	const fts = db.prepare("SELECT COUNT(*) AS count FROM _emdash_fts_pages WHERE id IN (SELECT id FROM ec_pages WHERE slug = ?)").get(slug).count;
	check(fts === 0, `Draft attachment remains in FTS: ${slug}`);
}

let mediaReferences = 0;
let missingAlt = 0;
let genericAlt = 0;
let aiProductReferences = 0;
let postH1 = 0;
function inspect(value, collection) {
	if (Array.isArray(value)) return value.forEach((item) => inspect(item, collection));
	if (!value || typeof value !== "object") return;
	if (value._type === "image" && value.asset && typeof value.asset === "object") {
		mediaReferences += 1;
		const alt = String(value.alt ?? "").trim();
		const filename = String(value.asset.filename ?? value.asset.url?.split("/").at(-1) ?? "");
		if (!alt) missingAlt += 1;
		if (/^ảnh đi kèm bài viết\s*:/iu.test(alt) || alt.toLocaleLowerCase("vi") === filename.replace(/\.[a-z0-9]+$/iu, "").toLocaleLowerCase("vi")) genericAlt += 1;
		if (collection === "products" && /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${alt} ${filename}`)) aiProductReferences += 1;
	}
	if (value.provider === "local" && typeof value.id === "string") {
		mediaReferences += 1;
		const alt = String(value.alt ?? "").trim();
		const filename = String(value.filename ?? "");
		if (!alt) missingAlt += 1;
		if (/^ảnh đi kèm bài viết\s*:/iu.test(alt) || alt.toLocaleLowerCase("vi") === filename.replace(/\.[a-z0-9]+$/iu, "").toLocaleLowerCase("vi")) genericAlt += 1;
		if (collection === "products" && /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${alt} ${filename}`)) aiProductReferences += 1;
	}
	if (collection === "posts" && value._type === "block" && value.style === "h1") postH1 += 1;
	Object.values(value).forEach((nested) => inspect(nested, collection));
}
for (const collection of ["pages", "posts", "products", "services"]) {
	const table = `ec_${collection}`;
	const jsonColumns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((row) => row.name);
	for (const row of db.prepare(`SELECT * FROM ${table}`).all()) {
		for (const column of jsonColumns) {
			if (typeof row[column] !== "string" || !/^[\[{]/.test(row[column])) continue;
			try { inspect(JSON.parse(row[column]), collection); } catch { /* Non-JSON text can legitimately start with '[' or '{'. */ }
		}
	}
}
check(missingAlt === 0, `Embedded media missing alt: ${missingAlt}`);
check(genericAlt === 0, `Embedded media generic alt: ${genericAlt}`);
check(aiProductReferences === 0, `AI media attached to Product: ${aiProductReferences}`);
check(postH1 === 0, `Post Portable Text H1 blocks: ${postH1}`);

const mediaLibrary = target.prepare("SELECT id, filename, alt, size FROM media").all();
const genericLibraryAlt = mediaLibrary.filter((row) => !String(row.alt ?? "").trim() || /^ảnh đi kèm bài viết\s*:/iu.test(row.alt)).length;
check(genericLibraryAlt === 0, `Media Library generic/missing alt: ${genericLibraryAlt}`);

for (const expected of ledger.requiredRedirects) {
	const redirect = db.prepare("SELECT destination, type, enabled FROM _emdash_redirects WHERE source = ?").get(expected.source);
	check(redirect?.destination === expected.destination && redirect?.type === 301 && redirect?.enabled === 1, `Redirect mismatch: ${expected.source}`);
}
const marker = db.prepare("SELECT value FROM options WHERE name = 'vinhquang:seo-media-part-iv'").get();
check(Boolean(marker), "Part IV migration marker missing");

db.close();
target.close();
if (failures.length) {
	console.error(JSON.stringify({ ok: false, failures }, null, 2));
	process.exitCode = 1;
} else {
	console.log(JSON.stringify({
		ok: true,
		databasePath,
		seoRows: seoRows.length,
		mediaReferences,
		missingAlt,
		genericAlt,
		genericLibraryAlt,
		aiProductReferences,
		postH1,
		largeMediaBeforeOptimization: mediaLibrary.filter((row) => row.size > 1_048_576).length,
	}, null, 2));
}
