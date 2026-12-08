import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const database = process.argv[2] ?? "vinhquang";
const root = process.cwd();
const snapshot = JSON.parse(await readFile(resolve(root, ".tmp-vinh-quang-production-media.json"), "utf8"));
const changes = JSON.parse(await readFile(resolve(root, ".tmp-vinh-quang-data-quality-changes.json"), "utf8"));
const mediaManifest = JSON.parse(await readFile(resolve(root, ".tmp-vinh-quang-data-quality-media.json"), "utf8"));
const wranglerPath = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const sql = (value) => `'${String(value).replaceAll("'", "''")}'`;

function query(statement) {
	const stdout = execFileSync(process.execPath, [
		wranglerPath, "d1", "execute", database, "--remote", "--json", "--command", statement,
	], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
	const payload = JSON.parse(stdout);
	if (!Array.isArray(payload) || payload.some((entry) => entry.success === false)) throw new Error("Production audit query failed");
	return payload.flatMap((entry) => entry.results ?? []);
}

const oldLegacyIds = snapshot.content.posts.map((row) => sql(row.legacy_wp_id)).join(",");
const changedLegacyIds = changes.piiSanitizedPosts
	.filter((entry) => snapshot.content.posts.some((row) => String(row.legacy_wp_id) === String(entry.legacyWpId)))
	.map((entry) => sql(entry.legacyWpId)).join(",");
const mediaIds = mediaManifest.items.map((item) => sql(item.id)).join(",");

const summary = query(`
	SELECT
		(SELECT COUNT(*) FROM ec_posts WHERE deleted_at IS NULL) AS posts,
		(SELECT COUNT(*) FROM ec_products WHERE deleted_at IS NULL) AS products,
		(SELECT COUNT(*) FROM ec_posts WHERE legacy_wp_id NOT IN (${oldLegacyIds})) AS new_posts,
		(SELECT COUNT(*) FROM media WHERE id IN (${mediaIds})) AS new_media,
		(SELECT COUNT(*) FROM options WHERE name = 'vinhquang:data-quality-part-iii') AS marker,
		(SELECT COUNT(*) FROM _emdash_fields f JOIN _emdash_collections c ON c.id=f.collection_id
			WHERE (c.slug='posts' OR c.slug='products') AND f.slug='source_published_at') AS source_date_fields,
		(SELECT COUNT(*) FROM ec_posts WHERE source_published_at IS NULL OR published_at <> strftime('%Y-%m-%dT%H:%M:%fZ', source_published_at)) AS posts_wrong_date,
		(SELECT COUNT(*) FROM ec_products WHERE source_published_at IS NULL OR published_at <> strftime('%Y-%m-%dT%H:%M:%fZ', source_published_at)) AS products_wrong_date,
		(SELECT date_field FROM _emdash_collections WHERE slug='posts') AS posts_date_field,
		(SELECT date_field FROM _emdash_collections WHERE slug='products') AS products_date_field
`)[0];

const structured = query(`
	SELECT
		(SELECT contact_phone FROM ec_services WHERE service_key='rescue') AS rescue_primary,
		(SELECT secondary_contact_phone FROM ec_services WHERE service_key='rescue') AS rescue_secondary,
		(SELECT facility_total_area_m2 FROM ec_pages WHERE slug='gioi-thieu') AS facility_total_m2,
		(SELECT facility_workshop_area_m2 FROM ec_pages WHERE slug='gioi-thieu') AS facility_workshop_m2,
		(SELECT COUNT(*) FROM ec_pages WHERE slug IN ('dich-vu','bao-hanh-sua-chua','phu-tung-chinh-hieu')
			AND (lower(content) LIKE '%bảo hành 6 năm%' OR lower(content) LIKE '%bảo hành 06 năm%' OR lower(content) LIKE '%bảo hành 1 năm bởi mitsubishi%')) AS wrong_warranty_pages,
		(SELECT COUNT(*) FROM ec_services WHERE lower(content) LIKE '%bảo hành 6 năm%' OR lower(content) LIKE '%bảo hành 06 năm%' OR lower(content) LIKE '%bảo hành 1 năm bởi mitsubishi%') AS wrong_warranty_services
`)[0];

const integrity = query(`
	SELECT
		(SELECT COUNT(*) FROM ec_posts WHERE legacy_wp_id IN (${changedLegacyIds}) AND json_valid(content) <> 1) AS invalid_changed_content,
		(SELECT COUNT(*) FROM revisions r JOIN ec_posts p ON p.id=r.entry_id
			WHERE r.collection='posts' AND p.legacy_wp_id IN (${changedLegacyIds}) AND json_valid(r.data) <> 1) AS invalid_changed_revisions,
		(SELECT COUNT(*) FROM ec_posts p, json_tree(p.content) tree LEFT JOIN media m ON m.id=tree.value
			WHERE tree.key='_ref' AND m.id IS NULL) AS missing_content_media,
		(SELECT COUNT(*) FROM ec_posts p LEFT JOIN media m ON m.id=json_extract(p.featured_image,'$.id')
			WHERE p.featured_image IS NOT NULL AND json_extract(p.featured_image,'$.id') IS NOT NULL AND m.id IS NULL) AS missing_featured_media,
		(SELECT COUNT(*) FROM ec_posts WHERE slug='loi-c1237-c13aa-c13b4'
			AND instr(title || ' ' || excerpt || ' ' || content, '[đã ẩn thông tin cá nhân]') > 0
			AND instr(title || ' ' || excerpt || ' ' || content, '[đã ẩn số điện thoại]') > 0) AS reported_post_sanitized,
		(SELECT COUNT(*) FROM _emdash_fts_posts f JOIN ec_posts p ON p.id=f.id WHERE p.slug='loi-c1237-c13aa-c13b4') AS reported_post_in_fts
`)[0];

const result = { ...summary, ...structured, ...integrity };
const expected = {
	posts: 2808,
	products: 69,
	new_posts: 47,
	new_media: 120,
	marker: 1,
	source_date_fields: 2,
	posts_wrong_date: 0,
	products_wrong_date: 0,
	posts_date_field: "source_published_at",
	products_date_field: "source_published_at",
	rescue_primary: "0914.486.556",
	rescue_secondary: "0906.681.278",
	facility_total_m2: 2500,
	facility_workshop_m2: 1200,
	wrong_warranty_pages: 0,
	wrong_warranty_services: 0,
	invalid_changed_content: 0,
	invalid_changed_revisions: 0,
	missing_content_media: 0,
	missing_featured_media: 0,
	reported_post_sanitized: 1,
	reported_post_in_fts: 1,
};
for (const [key, value] of Object.entries(expected)) {
	if (result[key] !== value) throw new Error(`${key}: expected ${JSON.stringify(value)}, received ${JSON.stringify(result[key])}`);
}

console.log(JSON.stringify({ database, status: "PASS", result }, null, 2));
