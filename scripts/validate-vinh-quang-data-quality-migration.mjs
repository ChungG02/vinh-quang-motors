import { copyFileSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

const root = process.cwd();
const sourcePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-data-quality.db");
const migrationPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-data-quality.sql");
const snapshotPath = resolve(root, process.argv[4] ?? ".tmp-vinh-quang-production-media.json");
const changesPath = resolve(root, process.argv[5] ?? ".tmp-vinh-quang-data-quality-changes.json");
const fixturePath = resolve(root, process.argv[6] ?? ".tmp-vinh-quang-data-quality-fixture.db");

const source = new DatabaseSync(sourcePath);
source.exec("PRAGMA wal_checkpoint(TRUNCATE)");
source.close();
for (const path of [fixturePath, `${fixturePath}-wal`, `${fixturePath}-shm`]) rmSync(path, { force: true });
copyFileSync(sourcePath, fixturePath);

const db = new DatabaseSync(fixturePath);
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
const changes = JSON.parse(readFileSync(changesPath, "utf8"));
const productionPostIds = new Set(snapshot.content.posts.map((row) => String(row.legacy_wp_id ?? "")));
const newPosts = db.prepare(`SELECT id, legacy_wp_id FROM ec_posts`).all()
	.filter((row) => !productionPostIds.has(String(row.legacy_wp_id ?? "")));
if (newPosts.length !== 47) throw new Error(`Fixture expected 47 new Posts, found ${newPosts.length}`);

db.exec("PRAGMA foreign_keys = OFF");
for (const row of newPosts) {
	db.prepare(`DELETE FROM content_taxonomies WHERE collection = 'posts' AND entry_id = ?`).run(row.id);
	db.prepare(`DELETE FROM revisions WHERE collection = 'posts' AND entry_id = ?`).run(row.id);
	db.prepare(`DELETE FROM ec_posts WHERE id = ?`).run(row.id);
}

const addedFields = {
	posts: ["source_published_at"],
	products: ["source_published_at"],
	pages: ["facility_total_area_m2", "facility_workshop_area_m2", "facility_area_source"],
	services: ["contact_phone", "contact_name", "secondary_contact_phone", "secondary_contact_name", "contact_source"],
};
for (const [collection, fields] of Object.entries(addedFields)) {
	for (const index of db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL`).all(`ec_${collection}`)) {
		if (fields.some((field) => index.sql.includes(`"${field}"`) || index.sql.includes(`(${field})`) || index.sql.includes(` ${field} `))) {
			db.exec(`DROP INDEX "${index.name.replaceAll('"', '""')}"`);
		}
	}
	db.prepare(`DELETE FROM _emdash_fields WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = ?) AND slug IN (${fields.map(() => "?").join(",")})`).run(collection, ...fields);
	for (const field of fields) db.exec(`ALTER TABLE "ec_${collection}" DROP COLUMN "${field}"`);
}
db.exec(`UPDATE _emdash_collections SET date_field = NULL WHERE slug IN ('posts', 'products')`);
db.exec(`DELETE FROM options WHERE name = 'vinhquang:data-quality-part-iii'`);

const migration = readFileSync(migrationPath, "utf8");
const mediaIds = [...migration.matchAll(/INSERT INTO media[\s\S]*?WHERE NOT EXISTS \(SELECT 1 FROM media WHERE id = '([^']+)'/g)].map((match) => match[1]);
for (const id of mediaIds) {
	db.prepare(`DELETE FROM _emdash_media_usage WHERE media_id = ?`).run(id);
	db.prepare(`DELETE FROM media WHERE id = ?`).run(id);
}

const mediaColumns = db.prepare(`SELECT name FROM pragma_table_info('media')`).all().map((row) => row.name);
const placeholders = mediaColumns.map(() => "?").join(",");
const insertMedia = db.prepare(`INSERT OR IGNORE INTO media (${mediaColumns.map((name) => `"${name}"`).join(",")}) VALUES (${placeholders})`);
for (const row of snapshot.rows) insertMedia.run(...mediaColumns.map((column) => row[column] ?? null));

for (const [index, statement] of migration.split(/\n\n+/).entries()) {
	if (!statement.trim()) continue;
	try {
		db.exec(statement);
	} catch (error) {
		throw new Error(`Migration statement ${index + 1} failed: ${statement.slice(0, 500)}`, { cause: error });
	}
}
db.exec("PRAGMA foreign_keys = ON");

const scalar = (statement, ...params) => Object.values(db.prepare(statement).get(...params))[0];
const textOf = (value) => {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(textOf).join(" ");
	if (!value || typeof value !== "object") return "";
	if (typeof value.text === "string") return value.text;
	return Object.entries(value)
		.filter(([key]) => !key.startsWith("_") && !["asset", "marks", "markDefs", "meta"].includes(key))
		.map(([, nested]) => textOf(nested)).join(" ");
};
const normalizePhone = (value) => {
	let digits = value.replace(/\D/g, "");
	if (digits.startsWith("84")) digits = `0${digits.slice(2)}`;
	return digits;
};
const approvedPhones = new Set(["0904320404", "0906681278", "0912255656", "0912475455", "0912824333", "0913208785", "0914486556"]);
const personalPhones = (text) => [...text.matchAll(/(?<!\d)(?:\+?84|0)(?:[\s.()-]*\d){8,10}(?!\d)/g)]
	.map((match) => normalizePhone(match[0]))
	.filter((phone) => /^0[35789]\d{8}$/.test(phone) && !approvedPhones.has(phone));

const changedIds = new Set(changes.piiSanitizedPosts.map((entry) => String(entry.legacyWpId)));
const piiFindings = [];
for (const row of db.prepare(`SELECT legacy_wp_id, title, excerpt, content FROM ec_posts WHERE legacy_wp_id IN (${[...changedIds].map(() => "?").join(",")})`).all(...changedIds)) {
	const text = [row.title, row.excerpt, textOf(JSON.parse(row.content ?? "[]"))].filter(Boolean).join(" ");
	if (personalPhones(text).length || /Tên khách hàng\s*:(?!\s*\[đã ẩn)/iu.test(text) || /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.test(text)) {
		piiFindings.push(row.legacy_wp_id);
	}
}

const mediaReferences = new Set();
function collectMedia(value) {
	if (Array.isArray(value)) return value.forEach(collectMedia);
	if (!value || typeof value !== "object") return;
	if (value.provider === "local" && typeof value.id === "string") mediaReferences.add(value.id);
	if (value._type === "reference" && typeof value._ref === "string") mediaReferences.add(value._ref);
	Object.values(value).forEach(collectMedia);
}
for (const row of db.prepare(`SELECT featured_image, content FROM ec_posts`).all()) {
	collectMedia(JSON.parse(row.featured_image ?? "null"));
	collectMedia(JSON.parse(row.content ?? "[]"));
}
const missingMedia = [...mediaReferences].filter((id) => !db.prepare(`SELECT 1 FROM media WHERE id = ?`).get(id));

const reported = db.prepare(`SELECT title, excerpt, content FROM ec_posts WHERE slug = 'loi-c1237-c13aa-c13b4'`).get();
const reportedText = textOf(reported);
const warrantyRows = db.prepare(`SELECT slug, content FROM ec_pages WHERE slug IN ('dich-vu','bao-hanh-sua-chua','phu-tung-chinh-hieu')`).all();
const warrantyText = warrantyRows.map((row) => textOf(JSON.parse(row.content ?? "[]"))).join(" ");
const result = {
	posts: scalar(`SELECT COUNT(*) FROM ec_posts WHERE deleted_at IS NULL`),
	products: scalar(`SELECT COUNT(*) FROM ec_products WHERE deleted_at IS NULL`),
	newPosts: scalar(`SELECT COUNT(*) FROM ec_posts WHERE legacy_wp_id NOT IN (${snapshot.content.posts.map(() => "?").join(",")})`, ...snapshot.content.posts.map((row) => row.legacy_wp_id)),
	newMedia: mediaIds.length,
	missingMedia: missingMedia.length,
	piiFindings: piiFindings.length,
	piiFindingIds: piiFindings,
	reportedPostSanitized: /đã ẩn thông tin cá nhân/iu.test(reportedText) && /đã ẩn số điện thoại/iu.test(reportedText),
	wrongWarrantyClaims: /bảo hành[^.]{0,80}(?:06|6) năm/iu.test(warrantyText) || /bảo hành 1 năm bởi Mitsubishi/iu.test(warrantyText),
	postsWithWrongDate: scalar(`SELECT COUNT(*) FROM ec_posts WHERE source_published_at IS NULL OR published_at <> strftime('%Y-%m-%dT%H:%M:%fZ', source_published_at)`),
	productsWithWrongDate: scalar(`SELECT COUNT(*) FROM ec_products WHERE source_published_at IS NULL OR published_at <> strftime('%Y-%m-%dT%H:%M:%fZ', source_published_at)`),
	rescuePrimary: scalar(`SELECT contact_phone FROM ec_services WHERE service_key = 'rescue'`),
	rescueSecondary: scalar(`SELECT secondary_contact_phone FROM ec_services WHERE service_key = 'rescue'`),
	facilityTotalM2: scalar(`SELECT facility_total_area_m2 FROM ec_pages WHERE slug = 'gioi-thieu'`),
	facilityWorkshopM2: scalar(`SELECT facility_workshop_area_m2 FROM ec_pages WHERE slug = 'gioi-thieu'`),
	postsDateField: scalar(`SELECT date_field FROM _emdash_collections WHERE slug = 'posts'`),
	productsDateField: scalar(`SELECT date_field FROM _emdash_collections WHERE slug = 'products'`),
	marker: scalar(`SELECT COUNT(*) FROM options WHERE name = 'vinhquang:data-quality-part-iii'`),
};

const expected = {
	posts: 2808,
	products: 69,
	newPosts: 47,
	missingMedia: 0,
	piiFindings: 0,
	reportedPostSanitized: true,
	wrongWarrantyClaims: false,
	postsWithWrongDate: 0,
	productsWithWrongDate: 0,
	rescuePrimary: "0914.486.556",
	rescueSecondary: "0906.681.278",
	facilityTotalM2: 2500,
	facilityWorkshopM2: 1200,
	postsDateField: "source_published_at",
	productsDateField: "source_published_at",
	marker: 1,
};
for (const [key, value] of Object.entries(expected)) {
	if (result[key] !== value) throw new Error(`${key}: expected ${JSON.stringify(value)}, received ${JSON.stringify(result[key])}; evidence=${JSON.stringify(result.piiFindingIds ?? [])}`);
}

console.log(JSON.stringify({ fixturePath, result }, null, 2));
