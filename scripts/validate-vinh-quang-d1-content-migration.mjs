import { copyFileSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

const sourcePath = resolve(process.cwd(), process.argv[2] ?? ".tmp-vinh-quang-acceptance.db");
const migrationPath = resolve(process.cwd(), process.argv[3] ?? ".tmp-vinh-quang-content-model.sql");
const fixturePath = resolve(process.cwd(), process.argv[4] ?? ".tmp-vinh-quang-migration-fixture.db");

for (const path of [fixturePath, `${fixturePath}-wal`, `${fixturePath}-shm`]) rmSync(path, { force: true });
copyFileSync(sourcePath, fixturePath);
const db = new DatabaseSync(fixturePath);
const removedColumns = [
	"site_logo", "map_url", "business_hours", "contact_email", "contact_landline", "contact_hotline", "contact_address",
	"contact_url", "contact_phone", "quote_text", "specifications", "compatible_models", "origin", "brand", "part_number",
];
for (const row of db.prepare(`
	SELECT name, sql FROM sqlite_master
	WHERE type = 'index' AND tbl_name IN ('ec_pages', 'ec_products') AND sql IS NOT NULL
`).all()) {
	if (removedColumns.some((column) => row.sql.includes(`"${column}"`))) db.exec(`DROP INDEX "${row.name.replaceAll('"', '""')}"`);
}

db.exec(`
	PRAGMA foreign_keys = OFF;
	DROP TRIGGER IF EXISTS _emdash_fts_pages_insert;
	DROP TRIGGER IF EXISTS _emdash_fts_pages_update;
	DROP TRIGGER IF EXISTS _emdash_fts_pages_delete;
	DROP TRIGGER IF EXISTS _emdash_fts_products_insert;
	DROP TRIGGER IF EXISTS _emdash_fts_products_update;
	DROP TRIGGER IF EXISTS _emdash_fts_products_delete;
	DROP TRIGGER IF EXISTS _emdash_fts_services_insert;
	DROP TRIGGER IF EXISTS _emdash_fts_services_update;
	DROP TRIGGER IF EXISTS _emdash_fts_services_delete;
	DROP TABLE IF EXISTS _emdash_fts_pages;
	DROP TABLE IF EXISTS _emdash_fts_products;
	DROP TABLE IF EXISTS _emdash_fts_services;
	DROP TABLE IF EXISTS ec_services;

	DELETE FROM _emdash_fields WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'services');
	DELETE FROM _emdash_collections WHERE slug = 'services';
	DELETE FROM _emdash_fields
	WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'pages')
	AND slug IN ('site_logo','map_url','business_hours','contact_email','contact_landline','contact_hotline','contact_address');
	DELETE FROM _emdash_fields
	WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'products')
	AND slug IN ('contact_url','contact_phone','quote_text','specifications','compatible_models','origin','brand','part_number');
	DELETE FROM _emdash_block_type_versions WHERE block_type_id = (SELECT id FROM _emdash_block_types WHERE slug = 'home_section');
	DELETE FROM _emdash_block_types WHERE slug = 'home_section';

	ALTER TABLE ec_pages DROP COLUMN site_logo;
	ALTER TABLE ec_pages DROP COLUMN map_url;
	ALTER TABLE ec_pages DROP COLUMN business_hours;
	ALTER TABLE ec_pages DROP COLUMN contact_email;
	ALTER TABLE ec_pages DROP COLUMN contact_landline;
	ALTER TABLE ec_pages DROP COLUMN contact_hotline;
	ALTER TABLE ec_pages DROP COLUMN contact_address;
	ALTER TABLE ec_products DROP COLUMN contact_url;
	ALTER TABLE ec_products DROP COLUMN contact_phone;
	ALTER TABLE ec_products DROP COLUMN quote_text;
	ALTER TABLE ec_products DROP COLUMN specifications;
	ALTER TABLE ec_products DROP COLUMN compatible_models;
	ALTER TABLE ec_products DROP COLUMN origin;
	ALTER TABLE ec_products DROP COLUMN brand;
	ALTER TABLE ec_products DROP COLUMN part_number;

	CREATE VIRTUAL TABLE _emdash_fts_pages USING fts5(
		id UNINDEXED, locale UNINDEXED, title, excerpt, content,
		tokenize='porter unicode61'
	);
	INSERT INTO _emdash_fts_pages (id, locale, title, excerpt, content)
	SELECT id, locale, title, excerpt, content FROM ec_pages WHERE deleted_at IS NULL;
	CREATE VIRTUAL TABLE _emdash_fts_products USING fts5(
		id UNINDEXED, locale UNINDEXED, title, excerpt, description,
		tokenize='porter unicode61'
	);
	INSERT INTO _emdash_fts_products (id, locale, title, excerpt, description)
	SELECT id, locale, title, excerpt, description FROM ec_products WHERE deleted_at IS NULL;
	PRAGMA foreign_keys = ON;
`);

db.exec(readFileSync(migrationPath, "utf8"));

const scalar = (query) => Object.values(db.prepare(query).get())[0];
const result = {
	collections: scalar(`SELECT COUNT(*) FROM _emdash_collections WHERE slug IN ('pages','products','services')`),
	services: scalar(`SELECT COUNT(*) FROM ec_services WHERE status = 'published'`),
	homeBlocks: scalar(`SELECT json_array_length(layout) FROM ec_pages WHERE slug = 'trang-chu' AND locale = 'vi'`),
	productStructuredFields: scalar(`
		SELECT COUNT(*) FROM _emdash_fields f JOIN _emdash_collections c ON c.id = f.collection_id
		WHERE c.slug = 'products' AND f.slug IN ('contact_url','contact_phone','quote_text','specifications','compatible_models','origin','brand','part_number')
	`),
	productsWithBrand: scalar(`SELECT COUNT(*) FROM ec_products WHERE brand <> ''`),
	productsWithOrigin: scalar(`SELECT COUNT(*) FROM ec_products WHERE origin <> ''`),
	productsWithModels: scalar(`SELECT COUNT(*) FROM ec_products WHERE compatible_models <> ''`),
	pageMenuItemsMissingReference: scalar(`SELECT COUNT(*) FROM _emdash_menu_items WHERE type = 'page' AND (reference_collection IS NULL OR reference_id IS NULL)`),
	customMenuItemsMissingUrl: scalar(`SELECT COUNT(*) FROM _emdash_menu_items WHERE type = 'custom' AND custom_url IS NULL`),
	contactHotline: scalar(`SELECT contact_hotline FROM ec_pages WHERE slug = 'lien-he' AND locale = 'vi'`),
	pageFtsColumns: db.prepare(`PRAGMA table_info('_emdash_fts_pages')`).all().map((row) => row.name),
	productFtsColumns: db.prepare(`PRAGMA table_info('_emdash_fts_products')`).all().map((row) => row.name),
	serviceFtsColumns: db.prepare(`PRAGMA table_info('_emdash_fts_services')`).all().map((row) => row.name),
};

const expected = {
	collections: 3,
	services: 8,
	homeBlocks: 9,
	productStructuredFields: 8,
	productsWithBrand: 69,
	productsWithOrigin: 69,
	productsWithModels: 69,
	pageMenuItemsMissingReference: 0,
	customMenuItemsMissingUrl: 0,
	contactHotline: "0912.255.656",
};
for (const [key, value] of Object.entries(expected)) {
	if (result[key] !== value) throw new Error(`${key}: expected ${JSON.stringify(value)}, received ${JSON.stringify(result[key])}`);
}

console.log(JSON.stringify({ fixturePath, result }, null, 2));
