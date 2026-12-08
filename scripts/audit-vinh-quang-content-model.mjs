import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

const databasePath = resolve(process.cwd(), process.argv[2] ?? ".tmp-vinh-quang-acceptance.db");
const db = new DatabaseSync(databasePath, { readOnly: true });
const tables = db.prepare(`
	SELECT name
	FROM sqlite_master
	WHERE type = 'table'
	ORDER BY name
`).all();

const collections = db.prepare(`
	SELECT slug
	FROM _emdash_collections
	ORDER BY slug
`).all();

const tableNames = new Set(tables.map((row) => row.name));
const contentCounts = collections.flatMap(({ slug }) => {
	const table = `ec_${slug}`;
	if (!tableNames.has(table)) return [];
	return [{ collection: slug, count: db.prepare(`SELECT COUNT(1) AS count FROM "${table}"`).get().count }];
});

const fields = db.prepare(`
	SELECT c.slug AS collection, f.slug AS field, f.type
	FROM _emdash_fields f
	JOIN _emdash_collections c ON c.id = f.collection_id
	WHERE c.slug IN ('pages', 'products', 'services')
	ORDER BY c.slug, f.sort_order
`).all();

const menuReferences = db.prepare(`
	SELECT m.name, i.label, i.type, i.reference_collection, i.reference_id, i.custom_url
	FROM _emdash_menu_items i
	JOIN _emdash_menus m ON m.id = i.menu_id
	ORDER BY m.name, i.sort_order
`).all();

const pageColumns = db.prepare(`PRAGMA table_info('ec_pages')`).all();
const revisionColumns = db.prepare(`PRAGMA table_info('revisions')`).all();
const homeLayout = db.prepare(`
	SELECT slug, json_array_length(layout) AS blocks
	FROM ec_pages
	WHERE slug = 'trang-chu' AND status = 'published'
	LIMIT 1
`).get() ?? null;
const productQuality = tableNames.has("ec_products") && pageColumns
	? db.prepare(`
		SELECT COUNT(*) AS total,
			SUM(CASE WHEN brand <> '' THEN 1 ELSE 0 END) AS with_brand,
			SUM(CASE WHEN origin <> '' THEN 1 ELSE 0 END) AS with_origin,
			SUM(CASE WHEN compatible_models <> '' THEN 1 ELSE 0 END) AS with_models,
			SUM(CASE WHEN quote_text <> '' THEN 1 ELSE 0 END) AS with_quote,
			SUM(CASE WHEN contact_phone <> '' THEN 1 ELSE 0 END) AS with_phone
		FROM ec_products
	`).get()
	: null;

console.log(JSON.stringify({
	databasePath,
	tables,
	collections,
	contentCounts,
	fields,
	menuReferences,
	homeLayout,
	productQuality,
	pageColumns,
	revisionColumns,
}, null, 2));
