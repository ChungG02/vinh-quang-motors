import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const database = process.argv[2] ?? "vinhquang";
const root = process.cwd();
const ledger = JSON.parse(await readFile(resolve(root, ".tmp-vinh-quang-part-iv-changes.json"), "utf8"));
const wranglerPath = resolve(root, "node_modules/wrangler/bin/wrangler.js");

function query(statement) {
	const stdout = execFileSync(process.execPath, [
		wranglerPath, "d1", "execute", database, "--remote", "--json", "--command", statement,
	], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
	const payload = JSON.parse(stdout);
	if (!Array.isArray(payload) || payload.some((entry) => entry.success === false)) throw new Error("Production audit query failed");
	return payload.flatMap((entry) => entry.results ?? []);
}

const summary = query(`
	SELECT
		(SELECT COUNT(*) FROM options WHERE name='vinhquang:seo-media-part-iv') AS marker,
		(SELECT COUNT(*) FROM _emdash_seo) AS seo_rows,
		(SELECT COUNT(*) FROM _emdash_seo WHERE seo_title IS NULL OR trim(seo_title)='' OR length(seo_title)>60) AS invalid_seo_titles,
		(SELECT COUNT(*) FROM _emdash_seo WHERE seo_description IS NULL OR length(trim(seo_description))<30 OR length(seo_description)>155) AS invalid_seo_descriptions,
		(SELECT COUNT(*) FROM _emdash_seo WHERE seo_canonical IS NOT NULL) AS hardcoded_canonicals,
		(SELECT COUNT(*) FROM _emdash_seo s LEFT JOIN media m ON m.id=s.seo_image WHERE s.seo_image IS NOT NULL AND m.id IS NULL) AS missing_seo_images,
		(SELECT COUNT(*) FROM _emdash_fields f JOIN _emdash_collections c ON c.id=f.collection_id
			WHERE c.slug='pages' AND f.slug='content_role' AND f.required=1 AND f.indexed=1) AS role_field,
		(SELECT COUNT(*) FROM ec_pages WHERE deleted_at IS NULL AND (content_role IS NULL OR trim(content_role)='')) AS pages_missing_role,
		(SELECT COUNT(*) FROM ec_pages WHERE slug IN ('cum-bom-abs-outlander-sport','giay-chung-nhan-116') AND status='draft' AND live_revision_id IS NULL) AS attachment_drafts,
		(SELECT COUNT(*) FROM _emdash_fts_pages f JOIN ec_pages p ON p.id=f.id WHERE p.slug IN ('cum-bom-abs-outlander-sport','giay-chung-nhan-116')) AS attachment_fts,
		(SELECT COUNT(*) FROM ec_pages WHERE slug='bang-ma-chan-doan-mitsubishi-xpander' AND status='published' AND content_role='technical_reference') AS xpander_reference,
		(SELECT COUNT(*) FROM media WHERE alt IS NULL OR trim(alt)='' OR lower(alt) LIKE 'ảnh đi kèm bài viết:%') AS missing_or_generic_library_alt,
		(SELECT COUNT(*) FROM (
			SELECT t.value FROM ec_pages e, json_tree(e.content) t WHERE t.type='object' AND json_extract(t.value,'$._type')='image'
			UNION ALL SELECT t.value FROM ec_posts e, json_tree(e.content) t WHERE t.type='object' AND json_extract(t.value,'$._type')='image'
			UNION ALL SELECT t.value FROM ec_products e, json_tree(e.description) t WHERE t.type='object' AND json_extract(t.value,'$._type')='image'
			UNION ALL SELECT t.value FROM ec_services e, json_tree(e.content) t WHERE t.type='object' AND json_extract(t.value,'$._type')='image'
		) image_blocks WHERE json_extract(value,'$.asset') IS NOT NULL AND (
			json_extract(value,'$.alt') IS NULL OR trim(json_extract(value,'$.alt'))='' OR lower(json_extract(value,'$.alt')) LIKE 'ảnh đi kèm bài viết:%'
			OR json_extract(value,'$.alt') IS NOT json_extract(value,'$.asset.alt')
		)) AS portable_image_alt_issues,
		(SELECT COUNT(*) FROM media WHERE size>1048576 AND mime_type IN ('image/jpeg','image/png','image/webp','image/gif')) AS large_images,
		(SELECT COUNT(*) FROM ec_products WHERE lower(coalesce(description,'') || ' ' || coalesce(gallery_images,'') || ' ' || coalesce(featured_image,''))
			LIKE '%ảnh minh họa ai%' OR lower(coalesce(description,'') || ' ' || coalesce(gallery_images,'') || ' ' || coalesce(featured_image,'')) LIKE '%vq-ai%') AS ai_product_entries,
		(SELECT COUNT(*) FROM ec_posts p, json_tree(p.content) tree WHERE tree.key='style' AND tree.value='h1') AS post_body_h1
`)[0];

const redirectRows = query(`
	SELECT source, destination, type, enabled FROM _emdash_redirects
	WHERE source IN (
		'/pages/cum-bom-abs-outlander-sport', '/pages/cum-bom-abs-outlander-sport/',
		'/pages/giay-chung-nhan-116', '/pages/giay-chung-nhan-116/'
	) ORDER BY source
`);
const redirects = new Map(redirectRows.map((row) => [row.source, row]));
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const expected = {
	marker: 1,
	seo_rows: ledger.seoEntries.length,
	invalid_seo_titles: 0,
	invalid_seo_descriptions: 0,
	hardcoded_canonicals: 0,
	missing_seo_images: 0,
	role_field: 1,
	pages_missing_role: 0,
	attachment_drafts: 2,
	attachment_fts: 0,
	xpander_reference: 1,
	missing_or_generic_library_alt: 0,
	portable_image_alt_issues: 0,
	large_images: 0,
	ai_product_entries: 0,
	post_body_h1: 0,
};
for (const [key, value] of Object.entries(expected)) check(summary[key] === value, `${key}: expected ${value}, received ${summary[key]}`);
for (const required of ledger.requiredRedirects) {
	const actual = redirects.get(required.source);
	check(actual?.destination === required.destination, `Redirect destination mismatch: ${required.source}`);
	check(actual?.type === 301 && actual?.enabled === 1, `Redirect must be enabled 301: ${required.source}`);
}

if (failures.length) {
	console.error(JSON.stringify({ database, status: "FAIL", failures, summary, redirectRows }, null, 2));
	process.exitCode = 1;
} else {
	console.log(JSON.stringify({ database, status: "PASS", summary, redirectRows }, null, 2));
}
