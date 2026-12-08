import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const databasePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-part-v.db");
const seed = JSON.parse(await readFile(resolve(root, process.argv[3] ?? "seed/seed.json"), "utf8"));
const db = new DatabaseSync(databasePath);

function seedEntry(collection, slug) {
	const value = seed.content?.[collection]?.find((item) => item.slug === slug);
	if (!value) throw new Error(`Missing seed entry ${collection}/${slug}`);
	return value.data;
}

function parseJson(value, fallback) {
	if (typeof value !== "string") return fallback;
	try { return JSON.parse(value); } catch { return fallback; }
}

function databaseValue(value) {
	return value && typeof value === "object" ? JSON.stringify(value) : value;
}

const changed = [];
function updateEntry(collection, slug, fields) {
	const table = `ec_${collection}`;
	const row = db.prepare(`SELECT * FROM ${table} WHERE slug = ? AND locale = 'vi' AND deleted_at IS NULL`).get(slug);
	if (!row) throw new Error(`Missing database entry ${collection}/${slug}`);
	const names = Object.keys(fields);
	db.prepare(`UPDATE ${table} SET ${names.map((name) => `"${name}" = ?`).join(", ")}, updated_at = datetime('now'), version = version + 1 WHERE id = ?`)
		.run(...names.map((name) => databaseValue(fields[name])), row.id);
	for (const revisionId of [...new Set([row.live_revision_id, row.draft_revision_id].filter(Boolean))]) {
		const revision = db.prepare("SELECT data FROM revisions WHERE id = ?").get(revisionId);
		if (!revision) continue;
		const data = parseJson(revision.data, {});
		for (const name of names) data[name] = fields[name];
		db.prepare("UPDATE revisions SET data = ? WHERE id = ?").run(JSON.stringify(data), revisionId);
	}
	changed.push({ collection, slug, fields: names });
}

function imageBlocks(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((item) => item && typeof item === "object" && item._type === "image");
}

db.exec("BEGIN IMMEDIATE");
try {
	for (const slug of [
		"dich-vu",
		"dich-vu-bao-duong",
		"dich-vu-kiem-tra-chan-doan",
		"dich-vu-sua-chua-dong-co",
		"dich-vu-than-vo-son",
		"dich-vu-dien-dieu-hoa",
		"quy-trinh-ky-thuat",
		"cuu-ho-giao-thong",
	]) {
		const source = seedEntry("services", slug);
		updateEntry("services", slug, {
			title: source.title,
			summary: source.summary,
			content: source.content,
			cta_label: source.cta_label,
		});
	}

	const homeSeed = seedEntry("pages", "trang-chu");
	const homeRow = db.prepare("SELECT layout FROM ec_pages WHERE slug = 'trang-chu' AND locale = 'vi'").get();
	const homeLayout = parseJson(homeRow.layout, []);
	const seedSections = new Map((homeSeed.layout ?? []).filter((item) => item?._type === "home_section").map((item) => [item.section, item]));
	for (const section of homeLayout) {
		if (section?._type !== "home_section") continue;
		const source = seedSections.get(section.section);
		if (!source) continue;
		if (section.section === "services") {
			section.title = source.title;
			section.summary = source.summary;
			section.primary_label = source.primary_label;
		}
		if (section.section === "process") section.item_limit = source.item_limit;
	}
	updateEntry("pages", "trang-chu", { layout: homeLayout });

	for (const [slug, fields] of [
		["dich-vu-sau-ban-hang", ["title", "excerpt"]],
		["danh-sach-hang-xe-va-dong-xe", ["excerpt", "content"]],
		["lien-he", ["excerpt"]],
		["bao-hanh-sua-chua", ["title", "excerpt", "content"]],
	]) {
		const source = seedEntry("pages", slug);
		updateEntry("pages", slug, Object.fromEntries(fields.map((field) => [field, source[field]])));
	}
	const brandPage = seedEntry("pages", "danh-sach-hang-xe-va-dong-xe");
	db.prepare(`UPDATE _emdash_seo SET seo_description = ?, updated_at = datetime('now')
		WHERE collection = 'pages' AND content_id = (
			SELECT id FROM ec_pages WHERE slug = 'danh-sach-hang-xe-va-dong-xe' AND locale = 'vi' LIMIT 1
		)`).run(brandPage.excerpt);

	const servicePageSeed = seedEntry("pages", "dich-vu");
	const servicePageRow = db.prepare("SELECT content FROM ec_pages WHERE slug = 'dich-vu' AND locale = 'vi'").get();
	const currentServiceContent = parseJson(servicePageRow.content, []);
	const currentImages = imageBlocks(currentServiceContent);
	let imageIndex = 0;
	const normalizedServiceContent = servicePageSeed.content.map((block) => {
		if (block?._type !== "image") return block;
		const image = currentImages[imageIndex];
		imageIndex += 1;
		if (!image) throw new Error(`Missing normalized equipment image ${imageIndex}`);
		return image;
	});
	if (imageIndex !== imageBlocks(servicePageSeed.content).length) throw new Error("Equipment image normalization count mismatch");
	updateEntry("pages", "dich-vu", { content: normalizedServiceContent });

	const oilFilter = seedEntry("products", "loc-dau-nhot-o-to");
	updateEntry("products", "loc-dau-nhot-o-to", {
		excerpt: oilFilter.excerpt,
		specifications: oilFilter.specifications,
		description: oilFilter.description,
		contact_url: oilFilter.contact_url,
	});

	db.prepare(`INSERT INTO options (name, value, revision) VALUES ('vinhquang:ui-ux-part-v', ?, '0')
		ON CONFLICT(name) DO UPDATE SET value = excluded.value, revision = '0'`)
		.run(JSON.stringify({ generatedAt: new Date().toISOString(), changedEntries: changed.length }));

	db.exec("COMMIT");
} catch (error) {
	db.exec("ROLLBACK");
	throw error;
} finally {
	db.close();
}

console.log(JSON.stringify({ databasePath, changedEntries: changed.length, changed }, null, 2));
