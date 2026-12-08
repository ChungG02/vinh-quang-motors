import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";

const sourcePath = resolve(process.cwd(), process.argv[2] ?? ".tmp-vinh-quang-acceptance.db");
const outputPath = resolve(process.cwd(), process.argv[3] ?? ".tmp-vinh-quang-content-model.sql");
const db = new DatabaseSync(sourcePath, { readOnly: true });

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function ulid() {
	let time = Date.now();
	let encodedTime = "";
	for (let index = 0; index < 10; index += 1) {
		encodedTime = CROCKFORD[time % 32] + encodedTime;
		time = Math.floor(time / 32);
	}
	const bytes = randomBytes(16);
	let encodedRandom = "";
	for (let index = 0; index < 16; index += 1) encodedRandom += CROCKFORD[bytes[index] % 32];
	return `${encodedTime}${encodedRandom}`;
}

const sql = (value) => value == null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const statements = [
	"-- Vinh Quang leader-review content-model migration",
	"-- Generated from a fully seeded local acceptance database.",
	"PRAGMA foreign_keys = ON;",
];

function add(statement) {
	statements.push(statement.trim().replace(/;?$/, ";"));
}

const collectionColumns = [
	"slug", "label", "label_singular", "description", "icon", "supports", "source",
	"search_config", "has_seo", "url_pattern", "comments_enabled", "comments_moderation",
	"comments_closed_after_days", "comments_auto_approve_users", "hidden", "sort_order",
	"admin_config", "title_field", "date_field", "routable", "edit_locking", "nav_group",
];

for (const slug of ["pages", "products", "services"]) {
	const row = db.prepare(`SELECT * FROM _emdash_collections WHERE slug = ?`).get(slug);
	if (!row) throw new Error(`Missing canonical collection: ${slug}`);
	const newId = ulid();
	add(`
		INSERT INTO _emdash_collections (id, ${collectionColumns.map(identifier).join(", ")})
		SELECT ${sql(newId)}, ${collectionColumns.map((column) => sql(row[column])).join(", ")}
		WHERE NOT EXISTS (SELECT 1 FROM _emdash_collections WHERE slug = ${sql(slug)})
	`);
	add(`
		UPDATE _emdash_collections SET
		${collectionColumns.filter((column) => column !== "slug").map((column) => `${identifier(column)} = ${sql(row[column])}`).join(",\n\t\t")},
		updated_at = datetime('now')
		WHERE slug = ${sql(slug)}
	`);
}

const blockType = db.prepare(`SELECT * FROM _emdash_block_types WHERE slug = 'home_section'`).get();
const blockVersion = db.prepare(`
	SELECT v.* FROM _emdash_block_type_versions v
	JOIN _emdash_block_types t ON t.id = v.block_type_id
	WHERE t.slug = 'home_section' AND v.version = 1
`).get();
if (!blockType || !blockVersion) throw new Error("Missing canonical home_section block type");
const blockTypeId = ulid();
const blockVersionId = ulid();
add(`
	INSERT INTO _emdash_block_types (id, slug, label, description, icon, category, current_version, source)
	SELECT ${sql(blockTypeId)}, ${sql(blockType.slug)}, ${sql(blockType.label)}, ${sql(blockType.description)}, ${sql(blockType.icon)}, ${sql(blockType.category)}, ${blockType.current_version}, ${sql(blockType.source)}
	WHERE NOT EXISTS (SELECT 1 FROM _emdash_block_types WHERE slug = 'home_section')
`);
add(`
	UPDATE _emdash_block_types SET label = ${sql(blockType.label)}, description = ${sql(blockType.description)}, icon = ${sql(blockType.icon)}, category = ${sql(blockType.category)}, current_version = ${blockType.current_version}, source = ${sql(blockType.source)}, updated_at = datetime('now')
	WHERE slug = 'home_section'
`);
add(`
	INSERT INTO _emdash_block_type_versions (id, block_type_id, version, fields, fingerprint)
	SELECT ${sql(blockVersionId)}, id, 1, ${sql(blockVersion.fields)}, ${sql(blockVersion.fingerprint)}
	FROM _emdash_block_types
	WHERE slug = 'home_section'
	AND NOT EXISTS (
		SELECT 1 FROM _emdash_block_type_versions existing
		WHERE existing.block_type_id = _emdash_block_types.id AND existing.version = 1
	)
`);
add(`
	UPDATE _emdash_block_type_versions
	SET fields = ${sql(blockVersion.fields)}, fingerprint = ${sql(blockVersion.fingerprint)}, updated_at = datetime('now')
	WHERE block_type_id = (SELECT id FROM _emdash_block_types WHERE slug = 'home_section') AND version = 1
`);

const fieldColumns = [
	"slug", "label", "type", "column_type", "required", "unique", "default_value",
	"validation", "widget", "options", "sort_order", "searchable", "translatable", "indexed",
];
const canonicalFields = db.prepare(`
	SELECT c.slug AS collection, f.*
	FROM _emdash_fields f
	JOIN _emdash_collections c ON c.id = f.collection_id
	WHERE c.slug IN ('pages', 'products', 'services')
	ORDER BY c.slug, f.sort_order
`).all();

for (const row of canonicalFields) {
	const newId = ulid();
	add(`
		INSERT INTO _emdash_fields (id, collection_id, ${fieldColumns.map(identifier).join(", ")})
		SELECT ${sql(newId)}, c.id, ${fieldColumns.map((column) => sql(row[column])).join(", ")}
		FROM _emdash_collections c
		WHERE c.slug = ${sql(row.collection)}
		AND NOT EXISTS (
			SELECT 1 FROM _emdash_fields existing
			WHERE existing.collection_id = c.id AND existing.slug = ${sql(row.slug)}
		)
	`);
	add(`
		UPDATE _emdash_fields SET
		${fieldColumns.filter((column) => column !== "slug").map((column) => `${identifier(column)} = ${sql(row[column])}`).join(",\n\t\t")}
		WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = ${sql(row.collection)})
		AND slug = ${sql(row.slug)}
	`);
}

const pageColumns = [
	["site_logo", "TEXT"], ["map_url", "TEXT"], ["business_hours", "TEXT"],
	["contact_email", "TEXT"], ["contact_landline", "TEXT"], ["contact_hotline", "TEXT"],
	["contact_address", "TEXT"],
];
const productColumns = [
	["contact_url", "TEXT"], ["contact_phone", "TEXT"], ["quote_text", "TEXT"],
	["specifications", "TEXT"], ["compatible_models", "TEXT"], ["origin", "TEXT"],
	["brand", "TEXT"], ["part_number", "TEXT"],
];
for (const [column, type] of pageColumns) add(`ALTER TABLE ec_pages ADD COLUMN ${identifier(column)} ${type}`);
for (const [column, type] of productColumns) add(`ALTER TABLE ec_products ADD COLUMN ${identifier(column)} ${type}`);
const addedColumns = new Set([...pageColumns, ...productColumns].map(([column]) => column));
for (const row of db.prepare(`
	SELECT sql FROM sqlite_master
	WHERE type = 'index' AND tbl_name IN ('ec_pages', 'ec_products') AND sql IS NOT NULL
	ORDER BY name
`).all()) {
	if (![...addedColumns].some((column) => row.sql.includes(`"${column}"`))) continue;
	add(row.sql.replace(/^CREATE (UNIQUE )?INDEX/i, (_, unique = "") => `CREATE ${unique}INDEX IF NOT EXISTS`));
}

const serviceTable = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ec_services'`).get()?.sql;
if (!serviceTable) throw new Error("Missing canonical ec_services table");
add(serviceTable.replace(/^CREATE TABLE/i, "CREATE TABLE IF NOT EXISTS"));
for (const row of db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'ec_services' AND sql IS NOT NULL ORDER BY name`).all()) {
	add(row.sql.replace(/^CREATE (UNIQUE )?INDEX/i, (_, unique = "") => `CREATE ${unique}INDEX IF NOT EXISTS`));
}

const home = db.prepare(`SELECT layout FROM ec_pages WHERE slug = 'trang-chu'`).get();
if (!home || JSON.parse(home.layout).length !== 9) throw new Error("Canonical homepage must contain nine blocks");
add(`
	UPDATE ec_pages SET layout = ${sql(home.layout)}, updated_at = datetime('now'), version = version + 1
	WHERE slug = 'trang-chu' AND locale = 'vi'
`);

const contact = db.prepare(`
	SELECT contact_address, contact_hotline, contact_landline, contact_email, business_hours, map_url
	FROM ec_pages WHERE slug = 'lien-he'
`).get();
if (!contact) throw new Error("Missing canonical contact page");
add(`
	UPDATE ec_pages SET
	contact_address = ${sql(contact.contact_address)},
	contact_hotline = ${sql(contact.contact_hotline)},
	contact_landline = ${sql(contact.contact_landline)},
	contact_email = ${sql(contact.contact_email)},
	business_hours = ${sql(contact.business_hours)},
	map_url = ${sql(contact.map_url)},
	site_logo = (SELECT featured_image FROM ec_pages WHERE slug = 'hoi-dap-ve-o-to' AND locale = 'vi' LIMIT 1),
	updated_at = datetime('now'), version = version + 1
	WHERE slug = 'lien-he' AND locale = 'vi'
`);

const products = db.prepare(`
	SELECT slug, excerpt, description, part_number, brand, origin, compatible_models, specifications, quote_text, contact_phone, contact_url
	FROM ec_products ORDER BY slug
`).all();
if (products.length !== 69) throw new Error(`Expected 69 canonical products, found ${products.length}`);
for (const product of products) {
	const remainingImages = JSON.parse(product.description ?? "[]").filter((block) => block?._type === "image").length;
	if (remainingImages) throw new Error(`Product ${product.slug} still contains ${remainingImages} embedded image block(s)`);
	add(`
		UPDATE ec_products SET
		excerpt = ${sql(product.excerpt)}, description = ${sql(product.description)}, part_number = ${sql(product.part_number)}, brand = ${sql(product.brand)},
		origin = ${sql(product.origin)}, compatible_models = ${sql(product.compatible_models)}, specifications = ${sql(product.specifications)},
		quote_text = ${sql(product.quote_text)}, contact_phone = ${sql(product.contact_phone)}, contact_url = ${sql(product.contact_url)},
		updated_at = datetime('now'), version = version + 1
		WHERE slug = ${sql(product.slug)} AND locale = 'vi'
	`);
}

const serviceSources = new Map([
	["dich-vu", "dich-vu"],
	["dich-vu-bao-duong", "dich-vu-sau-ban-hang"],
	["dich-vu-kiem-tra-chan-doan", "dich-vu"],
	["dich-vu-sua-chua-dong-co", "dich-vu"],
	["dich-vu-than-vo-son", "gioi-thieu"],
	["dich-vu-dien-dieu-hoa", "dich-vu"],
	["cuu-ho-giao-thong", "cuu-ho-giao-thong"],
	["quy-trinh-ky-thuat", "quy-trinh-ky-thuat"],
]);
const services = db.prepare(`
	SELECT slug, title, summary, service_key, mode, sort_order, enabled, show_in_archive, cta_label, cta_url
	FROM ec_services ORDER BY sort_order
`).all();
if (services.length !== 8) throw new Error(`Expected eight canonical services, found ${services.length}`);
for (const service of services) {
	const entryId = ulid();
	const revisionId = ulid();
	const sourceSlug = serviceSources.get(service.slug);
	if (!sourceSlug) throw new Error(`Missing source-page mapping for ${service.slug}`);
	add(`
		INSERT INTO ec_services (
			id, slug, status, created_at, updated_at, published_at, version, locale, translation_group,
			title, summary, image, content, service_key, mode, sort_order, enabled, show_in_archive, cta_label, cta_url
		)
		SELECT ${sql(entryId)}, ${sql(service.slug)}, 'published', datetime('now'), datetime('now'), datetime('now'), 1, 'vi', ${sql(entryId)},
			${sql(service.title)}, ${sql(service.summary)}, source.featured_image, source.content, ${sql(service.service_key)}, ${sql(service.mode)},
			${service.sort_order}, ${service.enabled}, ${service.show_in_archive}, ${sql(service.cta_label)}, ${sql(service.cta_url)}
		FROM ec_pages source
		WHERE source.slug = ${sql(sourceSlug)} AND source.locale = 'vi'
		AND NOT EXISTS (SELECT 1 FROM ec_services existing WHERE existing.slug = ${sql(service.slug)} AND existing.locale = 'vi')
		LIMIT 1
	`);
	add(`
		UPDATE ec_services SET
		title = ${sql(service.title)}, summary = ${sql(service.summary)},
		image = (SELECT featured_image FROM ec_pages WHERE slug = ${sql(sourceSlug)} AND locale = 'vi' LIMIT 1),
		content = (SELECT content FROM ec_pages WHERE slug = ${sql(sourceSlug)} AND locale = 'vi' LIMIT 1),
		service_key = ${sql(service.service_key)}, mode = ${sql(service.mode)}, sort_order = ${service.sort_order},
		enabled = ${service.enabled}, show_in_archive = ${service.show_in_archive}, cta_label = ${sql(service.cta_label)}, cta_url = ${sql(service.cta_url)},
		updated_at = datetime('now'), version = version + 1
		WHERE slug = ${sql(service.slug)} AND locale = 'vi'
	`);
	add(`
		INSERT INTO revisions (id, collection, entry_id, data, created_at)
		SELECT ${sql(revisionId)}, 'services', id,
			json_object('title', title, 'summary', summary, 'image', json(image), 'content', json(content),
				'service_key', service_key, 'mode', mode, 'sort_order', sort_order, 'enabled', json(enabled),
				'show_in_archive', json(show_in_archive), 'cta_label', cta_label, 'cta_url', cta_url),
			datetime('now')
		FROM ec_services WHERE slug = ${sql(service.slug)} AND locale = 'vi'
	`);
	add(`UPDATE ec_services SET live_revision_id = ${sql(revisionId)} WHERE slug = ${sql(service.slug)} AND locale = 'vi'`);
}

function addRevision(collection, table, slug, jsonExpression) {
	const revisionId = ulid();
	add(`
		INSERT INTO revisions (id, collection, entry_id, data, created_at)
		SELECT ${sql(revisionId)}, ${sql(collection)}, id, ${jsonExpression}, datetime('now')
		FROM ${identifier(table)} WHERE slug = ${sql(slug)} AND locale = 'vi'
	`);
	add(`UPDATE ${identifier(table)} SET live_revision_id = ${sql(revisionId)} WHERE slug = ${sql(slug)} AND locale = 'vi'`);
}

addRevision("pages", "ec_pages", "trang-chu", `json_object(
	'title', title, 'excerpt', excerpt, 'featured_image', json(featured_image), 'content', json(content),
	'site_logo', json(site_logo), 'map_url', map_url, 'business_hours', business_hours, 'contact_email', contact_email,
	'contact_landline', contact_landline, 'contact_hotline', contact_hotline, 'contact_address', contact_address,
	'template', template, 'layout', json(layout), 'legacy_wp_id', legacy_wp_id, 'legacy_url', legacy_url,
	'legacy_published_at', legacy_published_at
)`);
addRevision("pages", "ec_pages", "lien-he", `json_object(
	'title', title, 'excerpt', excerpt, 'featured_image', json(featured_image), 'content', json(content),
	'site_logo', json(site_logo), 'map_url', map_url, 'business_hours', business_hours, 'contact_email', contact_email,
	'contact_landline', contact_landline, 'contact_hotline', contact_hotline, 'contact_address', contact_address,
	'template', template, 'layout', json(layout), 'legacy_wp_id', legacy_wp_id, 'legacy_url', legacy_url,
	'legacy_published_at', legacy_published_at
)`);
for (const product of products) {
	addRevision("products", "ec_products", product.slug, `json_object(
		'title', title, 'excerpt', excerpt, 'featured_image', json(featured_image), 'description', json(description),
		'gallery_images', json(gallery_images), 'contact_url', contact_url, 'contact_phone', contact_phone,
		'quote_text', quote_text, 'specifications', specifications, 'compatible_models', compatible_models,
		'origin', origin, 'brand', brand, 'part_number', part_number, 'legacy_wp_id', legacy_wp_id,
		'legacy_url', legacy_url, 'legacy_published_at', legacy_published_at
	)`);
}

for (const ftsName of ["_emdash_fts_pages", "_emdash_fts_products", "_emdash_fts_services"]) {
	const collection = ftsName.replace("_emdash_fts_", "");
	const ftsDdl = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`).get(ftsName)?.sql;
	if (!ftsDdl) throw new Error(`Missing canonical FTS table: ${ftsName}`);
	const columns = db.prepare(`PRAGMA table_info(${identifier(ftsName)})`).all().map((row) => row.name);
	const triggers = db.prepare(`
		SELECT name, sql FROM sqlite_master
		WHERE type = 'trigger' AND tbl_name = ? AND name LIKE ? AND sql IS NOT NULL
		ORDER BY name
	`).all(`ec_${collection}`, `${ftsName}_%`);
	for (const trigger of triggers) add(`DROP TRIGGER IF EXISTS ${identifier(trigger.name)}`);
	add(`DROP TABLE IF EXISTS ${identifier(ftsName)}`);
	add(ftsDdl);
	add(`
		INSERT INTO ${identifier(ftsName)} (${columns.map(identifier).join(", ")})
		SELECT ${columns.map(identifier).join(", ")} FROM ${identifier(`ec_${collection}`)} WHERE deleted_at IS NULL
	`);
	for (const trigger of triggers) add(trigger.sql);
}

const primaryMenuId = ulid();
const footerMenuId = ulid();
add(`INSERT INTO _emdash_menus (id, name, label, locale, translation_group) SELECT ${sql(primaryMenuId)}, 'primary', 'Primary Navigation', 'vi', ${sql(primaryMenuId)} WHERE NOT EXISTS (SELECT 1 FROM _emdash_menus WHERE name = 'primary' AND locale = 'vi')`);
add(`INSERT INTO _emdash_menus (id, name, label, locale, translation_group) SELECT ${sql(footerMenuId)}, 'footer', 'Footer Navigation', 'vi', ${sql(footerMenuId)} WHERE NOT EXISTS (SELECT 1 FROM _emdash_menus WHERE name = 'footer' AND locale = 'vi')`);
add(`DELETE FROM _emdash_menu_items WHERE menu_id IN (SELECT id FROM _emdash_menus WHERE name IN ('primary', 'footer') AND locale = 'vi')`);

const primaryItems = [
	{ type: "custom", label: "Trang chủ", url: "/" },
	{ type: "page", label: "Dịch vụ", page: "dich-vu", children: services.filter((service) => service.show_in_archive).map((service) => ({ type: "custom", label: service.title, url: service.cta_url })) },
	{ type: "custom", label: "Phụ tùng", url: "/products" },
	{ type: "custom", label: "Hỏi đáp kỹ thuật", url: "/category/hoi-dap-ky-thuat" },
	{ type: "custom", label: "Tin tức", url: "/posts" },
	{ type: "page", label: "Giới thiệu", page: "gioi-thieu" },
	{ type: "page", label: "Liên hệ", page: "lien-he" },
];
const footerItems = [
	{ type: "page", label: "Giới thiệu về Vinh Quang", page: "gioi-thieu" },
	{ type: "page", label: "Đường dây nóng", page: "lien-he" },
	{ type: "page", label: "Gửi câu hỏi tới Vinh Quang", page: "hoi-dap-ve-o-to" },
	{ type: "page", label: "Đặt lịch bảo dưỡng", page: "dat-lich-bao-duong-sua-chua" },
	{ type: "page", label: "Thông tin dịch vụ", page: "dich-vu" },
	{ type: "page", label: "Quy trình kỹ thuật", page: "quy-trinh-ky-thuat" },
	{ type: "custom", label: "Phụ tùng chính hãng", url: "/products" },
	{ type: "page", label: "Cứu hộ giao thông", page: "cuu-ho-giao-thong" },
	{ type: "custom", label: "Hỏi đáp kỹ thuật", url: "/category/hoi-dap-ky-thuat" },
];

function insertMenuItems(menuName, items, parentId = null) {
	items.forEach((item, sortOrder) => {
		const id = ulid();
		const referenceCollection = item.type === "page" ? "'pages'" : "NULL";
		const referenceId = item.type === "page" ? `(SELECT id FROM ec_pages WHERE slug = ${sql(item.page)} AND locale = 'vi' LIMIT 1)` : "NULL";
		const customUrl = item.type === "custom" ? sql(item.url) : "NULL";
		add(`
			INSERT INTO _emdash_menu_items (
				id, menu_id, parent_id, sort_order, type, reference_collection, reference_id, custom_url, label, locale, translation_group
			) VALUES (
				${sql(id)}, (SELECT id FROM _emdash_menus WHERE name = ${sql(menuName)} AND locale = 'vi'), ${sql(parentId)}, ${sortOrder},
				${sql(item.type)}, ${referenceCollection}, ${referenceId}, ${customUrl}, ${sql(item.label)}, 'vi', ${sql(id)}
			)
		`);
		if (item.children) insertMenuItems(menuName, item.children, id);
	});
}
insertMenuItems("primary", primaryItems);
insertMenuItems("footer", footerItems);

for (const option of db.prepare(`SELECT name, value FROM options WHERE name IN ('site:url', 'site:seo')`).all()) {
	add(`
		INSERT INTO options (name, value, revision) VALUES (${sql(option.name)}, ${sql(option.value)}, '1')
		ON CONFLICT(name) DO UPDATE SET value = excluded.value, revision = CAST(CAST(options.revision AS INTEGER) + 1 AS TEXT)
	`);
}

add(`PRAGMA foreign_keys = OFF`);
await writeFile(outputPath, `${statements.join("\n\n")}\n`, "utf8");
console.log(JSON.stringify({
	sourcePath,
	outputPath,
	statementCount: statements.length,
	productCount: products.length,
	serviceCount: services.length,
	homeBlocks: JSON.parse(home.layout).length,
}, null, 2));
