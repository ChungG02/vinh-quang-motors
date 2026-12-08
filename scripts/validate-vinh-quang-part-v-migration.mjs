import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const databasePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-part-v-validation.db");
const targetPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-v.db");
const ledger = JSON.parse(await readFile(resolve(root, process.argv[4] ?? ".tmp-vinh-quang-part-v-changes.json"), "utf8"));
const mediaSnapshot = JSON.parse(await readFile(resolve(root, process.argv[5] ?? ".tmp-vinh-quang-part-iv-production-media.json"), "utf8"));
const db = new DatabaseSync(databasePath, { readOnly: true });
const target = new DatabaseSync(targetPath, { readOnly: true });
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

function scrubMedia(value) {
	if (Array.isArray(value)) return value.map(scrubMedia);
	if (!value || typeof value !== "object") return value;
	const result = Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, scrubMedia(nested)]));
	if (value.provider === "local" && typeof value.id === "string") {
		result.id = "MEDIA";
		if (typeof result.src === "string") result.src = "MEDIA";
		if (result.meta && typeof result.meta === "object") result.meta.storageKey = "MEDIA";
	}
	if (value._type === "reference" && typeof value._ref === "string") {
		result._ref = "MEDIA";
		if (typeof result.url === "string") result.url = "MEDIA";
	}
	return result;
}

function comparable(value) {
	if (typeof value !== "string" || !/^[\[{]/.test(value)) return value;
	try { return JSON.stringify(scrubMedia(JSON.parse(value))); } catch { return value; }
}

const targets = new Map();
for (const item of ledger.changes) {
	const key = `${item.collection}/${item.slug}`;
	targets.set(key, [...new Set([...(targets.get(key) ?? []), item.field])]);
}

let checkedFields = 0;
let checkedRevisions = 0;
for (const [key, fields] of targets) {
	const [collection, slug] = key.split("/");
	const table = `ec_${collection}`;
	const row = db.prepare(`SELECT * FROM ${table} WHERE slug = ? AND locale = 'vi' AND deleted_at IS NULL`).get(slug);
	const expected = target.prepare(`SELECT * FROM ${table} WHERE slug = ? AND locale = 'vi' AND deleted_at IS NULL`).get(slug);
	check(Boolean(row && expected), `Missing row ${key}`);
	if (!row || !expected) continue;
	for (const field of fields) {
		check(comparable(row[field]) === comparable(expected[field]), `Field mismatch ${key}.${field}`);
		checkedFields += 1;
	}
	for (const revisionId of [...new Set([row.live_revision_id, row.draft_revision_id].filter(Boolean))]) {
		const actualRevision = db.prepare("SELECT data FROM revisions WHERE id = ?").get(revisionId);
		const expectedRevision = target.prepare("SELECT data FROM revisions WHERE id = ?").get(revisionId);
		check(comparable(actualRevision?.data) === comparable(expectedRevision?.data), `Revision mismatch ${key}/${revisionId}`);
		checkedRevisions += 1;
	}
}

const marker = db.prepare("SELECT value FROM options WHERE name = 'vinhquang:ui-ux-part-v'").get();
check(Boolean(marker), "Part V migration marker missing");
const brandSeo = db.prepare(`SELECT s.seo_description FROM _emdash_seo s JOIN ec_pages p ON p.id = s.content_id
	WHERE s.collection = 'pages' AND p.slug = 'danh-sach-hang-xe-va-dong-xe' AND p.locale = 'vi'`).get();
const expectedBrandSeo = target.prepare(`SELECT s.seo_description FROM _emdash_seo s JOIN ec_pages p ON p.id = s.content_id
	WHERE s.collection = 'pages' AND p.slug = 'danh-sach-hang-xe-va-dong-xe' AND p.locale = 'vi'`).get();
check(brandSeo?.seo_description === expectedBrandSeo?.seo_description, "Brand page SEO description mismatch");

const servicePage = db.prepare("SELECT content FROM ec_pages WHERE slug = 'dich-vu' AND locale = 'vi'").get();
const serviceContent = JSON.parse(servicePage.content);
const mediaIds = new Set([
	...mediaSnapshot.rows.map((item) => item.id),
	...db.prepare("SELECT id FROM media").all().map((item) => item.id),
]);
for (const block of serviceContent.filter((item) => item?._type === "image")) {
	const id = block.asset?.id ?? block.asset?._ref ?? block._ref;
	check(typeof id === "string" && mediaIds.has(id), `Unknown equipment media reference ${id ?? "missing"}`);
	check(!JSON.stringify(block).includes("$media"), "Unresolved $media placeholder in equipment content");
}

db.close();
target.close();
if (failures.length > 0) {
	console.error(JSON.stringify({ ok: false, databasePath, failures }, null, 2));
	process.exitCode = 1;
} else {
	console.log(JSON.stringify({ ok: true, databasePath, entries: targets.size, checkedFields, checkedRevisions }, null, 2));
}
