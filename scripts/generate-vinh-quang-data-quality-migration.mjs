import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { access, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const databasePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-data-quality.db");
const snapshotPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-production-media.json");
const changesPath = resolve(root, process.argv[4] ?? ".tmp-vinh-quang-data-quality-changes.json");
const sqlPath = resolve(root, process.argv[5] ?? ".tmp-vinh-quang-data-quality.sql");
const mediaManifestPath = resolve(root, process.argv[6] ?? ".tmp-vinh-quang-data-quality-media.json");
const uploadsPath = resolve(root, process.argv[7] ?? ".tmp-vinh-quang-data-quality-uploads");

const db = new DatabaseSync(databasePath, { readOnly: true });
const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
const changes = JSON.parse(await readFile(changesPath, "utf8"));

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

const sql = (value) => value == null ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const statements = [
	"-- Vinh Quang Part III data-quality migration",
	"-- Generated from the audited seed database and a read-only production identity/media snapshot.",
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
const fieldColumns = [
	"slug", "label", "type", "column_type", "required", "unique", "default_value",
	"validation", "widget", "options", "sort_order", "searchable", "translatable", "indexed",
];
const addedFields = new Map([
	["posts", [["source_published_at", "TEXT"]]],
	["products", [["source_published_at", "TEXT"]]],
	["pages", [
		["facility_total_area_m2", "INTEGER"],
		["facility_workshop_area_m2", "INTEGER"],
		["facility_area_source", "TEXT"],
	]],
	["services", [
		["contact_phone", "TEXT"],
		["contact_name", "TEXT"],
		["secondary_contact_phone", "TEXT"],
		["secondary_contact_name", "TEXT"],
		["contact_source", "TEXT"],
	]],
]);

for (const collection of ["posts", "products", "pages", "services"]) {
	const canonical = db.prepare(`SELECT * FROM _emdash_collections WHERE slug = ?`).get(collection);
	if (!canonical) throw new Error(`Missing canonical collection ${collection}`);
	add(`UPDATE _emdash_collections SET ${collectionColumns
		.filter((column) => column !== "slug")
		.map((column) => `${identifier(column)} = ${sql(canonical[column])}`)
		.join(", ")}, updated_at = datetime('now') WHERE slug = ${sql(collection)}`);

	for (const [column, type] of addedFields.get(collection)) {
		add(`ALTER TABLE ${identifier(`ec_${collection}`)} ADD COLUMN ${identifier(column)} ${type}`);
		const field = db.prepare(`
			SELECT f.* FROM _emdash_fields f
			JOIN _emdash_collections c ON c.id = f.collection_id
			WHERE c.slug = ? AND f.slug = ?
		`).get(collection, column);
		if (!field) throw new Error(`Missing canonical field ${collection}.${column}`);
		add(`
			INSERT INTO _emdash_fields (id, collection_id, ${fieldColumns.map(identifier).join(", ")})
			SELECT ${sql(ulid())}, c.id, ${fieldColumns.map((name) => sql(field[name])).join(", ")}
			FROM _emdash_collections c
			WHERE c.slug = ${sql(collection)}
			AND NOT EXISTS (
				SELECT 1 FROM _emdash_fields existing
				WHERE existing.collection_id = c.id AND existing.slug = ${sql(column)}
			)
		`);
	}
}
add(`CREATE INDEX IF NOT EXISTS idx_vq_posts_source_published_at ON ec_posts (source_published_at) WHERE deleted_at IS NULL`);
add(`CREATE INDEX IF NOT EXISTS idx_vq_products_source_published_at ON ec_products (source_published_at) WHERE deleted_at IS NULL`);

const localMedia = db.prepare(`SELECT * FROM media ORDER BY id`).all();
const localMediaById = new Map(localMedia.map((row) => [row.id, row]));
const productionMedia = snapshot.rows;
const detailedKey = (row) => [row.filename, row.size, row.width, row.height, row.mime_type, row.alt ?? "", row.caption ?? ""].join("|");
const binaryKey = (row) => [row.filename, row.size, row.width, row.height, row.mime_type].join("|");
function groupBy(rows, keyOf) {
	const result = new Map();
	for (const row of rows) {
		const key = keyOf(row);
		result.set(key, [...(result.get(key) ?? []), row]);
	}
	return result;
}
const productionByDetail = groupBy(productionMedia, detailedKey);
const productionByBinary = groupBy(productionMedia, binaryKey);
const mediaTargets = new Map();
let ambiguousMediaMatches = 0;
for (const local of localMedia) {
	let candidates = productionByDetail.get(detailedKey(local)) ?? [];
	if (!candidates.length) candidates = productionByBinary.get(binaryKey(local)) ?? [];
	if (candidates.length > 1) ambiguousMediaMatches += 1;
	const existing = [...candidates].sort((left, right) => left.id.localeCompare(right.id))[0];
	mediaTargets.set(local.id, existing
		? { id: existing.id, storageKey: existing.storage_key, isNew: false }
		: { id: local.id, storageKey: local.storage_key, isNew: true });
}

const referencedNewMedia = new Set();
function transformMedia(value) {
	if (Array.isArray(value)) return value.map(transformMedia);
	if (!value || typeof value !== "object") return value;
	const result = Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, transformMedia(nested)]));
	const directTarget = typeof value.id === "string" ? mediaTargets.get(value.id) : undefined;
	if (value.provider === "local" && directTarget) {
		result.id = directTarget.id;
		result.meta = { ...(result.meta ?? {}), storageKey: directTarget.storageKey };
		if (directTarget.isNew) referencedNewMedia.add(value.id);
	}
	const referenceTarget = value._type === "reference" && typeof value._ref === "string"
		? mediaTargets.get(value._ref)
		: undefined;
	if (referenceTarget) {
		result._ref = referenceTarget.id;
		if (typeof result.url === "string") result.url = `/_emdash/api/media/file/${referenceTarget.storageKey}`;
		if (referenceTarget.isNew) referencedNewMedia.add(value._ref);
	}
	return result;
}
function transformJson(value, fallback) {
	if (value == null || value === "") return fallback;
	return JSON.stringify(transformMedia(JSON.parse(value)));
}
function sourceUtc(value) {
	const parsed = new Date(value);
	if (Number.isNaN(parsed.valueOf())) throw new Error(`Invalid source datetime ${value}`);
	return parsed.toISOString();
}

const productionPostLegacyIds = new Set(snapshot.content.posts.map((row) => String(row.legacy_wp_id ?? "")));
const localPosts = db.prepare(`SELECT * FROM ec_posts ORDER BY legacy_wp_id`).all();
const localProducts = db.prepare(`SELECT * FROM ec_products ORDER BY legacy_wp_id`).all();
const newPosts = localPosts.filter((row) => !productionPostLegacyIds.has(String(row.legacy_wp_id ?? "")));
if (newPosts.length !== 47) throw new Error(`Expected 47 new reconciled Posts, found ${newPosts.length}`);

const changedLegacyIds = new Set(changes.piiSanitizedPosts.map((entry) => String(entry.legacyWpId)));
const changedExistingPosts = localPosts.filter((row) =>
	changedLegacyIds.has(String(row.legacy_wp_id)) && productionPostLegacyIds.has(String(row.legacy_wp_id)),
);

function revisionData(collection, row) {
	const revision = db.prepare(`SELECT data FROM revisions WHERE id = ?`).get(row.live_revision_id);
	if (!revision) throw new Error(`Missing live revision for ${collection}/${row.slug}`);
	return JSON.stringify(transformMedia(JSON.parse(revision.data)));
}

const mediaColumns = db.prepare(`SELECT name FROM pragma_table_info('media')`).all().map((row) => row.name);
const postColumns = db.prepare(`SELECT name FROM pragma_table_info('ec_posts')`).all().map((row) => row.name);

for (const row of newPosts) {
	const revisionId = ulid();
	const transformed = {
		...row,
		author_id: null,
		primary_byline_id: null,
		published_at: sourceUtc(row.source_published_at),
		live_revision_id: null,
		draft_revision_id: null,
		featured_image: transformJson(row.featured_image, null),
		content: transformJson(row.content, "[]"),
	};
	const data = revisionData("posts", row);
	add(`INSERT INTO ec_posts (${postColumns.map(identifier).join(", ")}) VALUES (${postColumns.map((column) => sql(transformed[column])).join(", ")})`);
	add(`INSERT INTO revisions (id, collection, entry_id, data, author_id, created_at) VALUES (${sql(revisionId)}, 'posts', ${sql(row.id)}, ${sql(data)}, NULL, datetime('now'))`);
	add(`UPDATE ec_posts SET live_revision_id = ${sql(revisionId)} WHERE id = ${sql(row.id)}`);

	const assigned = db.prepare(`
		SELECT t.* FROM content_taxonomies ct
		JOIN taxonomies t ON t.id = ct.taxonomy_id
		WHERE ct.collection = 'posts' AND ct.entry_id = ?
	`).all(row.id);
	for (const term of assigned) {
		const parent = term.parent_id ? db.prepare(`SELECT name, slug FROM taxonomies WHERE id = ?`).get(term.parent_id) : null;
		add(`
			INSERT INTO taxonomies (id, name, slug, label, parent_id, data, locale, translation_group, sort_order)
			SELECT ${sql(term.id)}, ${sql(term.name)}, ${sql(term.slug)}, ${sql(term.label)},
				${parent ? `(SELECT id FROM taxonomies WHERE name = ${sql(parent.name)} AND slug = ${sql(parent.slug)} LIMIT 1)` : "NULL"},
				${sql(term.data)}, ${sql(term.locale)}, ${sql(term.id)}, ${sql(term.sort_order)}
			WHERE NOT EXISTS (SELECT 1 FROM taxonomies WHERE name = ${sql(term.name)} AND slug = ${sql(term.slug)})
		`);
		add(`
			INSERT INTO content_taxonomies (collection, entry_id, taxonomy_id)
			SELECT 'posts', ${sql(row.id)}, id FROM taxonomies
			WHERE name = ${sql(term.name)} AND slug = ${sql(term.slug)}
			AND NOT EXISTS (
				SELECT 1 FROM content_taxonomies existing
				WHERE existing.collection = 'posts' AND existing.entry_id = ${sql(row.id)} AND existing.taxonomy_id = taxonomies.id
			)
		`);
	}
}

for (const row of changedExistingPosts) {
	const featuredImage = transformJson(row.featured_image, null);
	const content = transformJson(row.content, "[]");
	const data = revisionData("posts", row);
	const largePayload = Buffer.byteLength(content) > 500_000 || Buffer.byteLength(data) > 500_000;
	if (!largePayload) {
		add(`
			UPDATE ec_posts SET title = ${sql(row.title)}, excerpt = ${sql(row.excerpt)},
				featured_image = ${sql(featuredImage)}, content = ${sql(content)},
				source_published_at = ${sql(row.source_published_at)}, published_at = ${sql(sourceUtc(row.source_published_at))},
				updated_at = datetime('now'), version = version + 1
			WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi'
		`);
		add(`
			UPDATE revisions SET data = ${sql(data)}
			WHERE collection = 'posts'
			AND entry_id = (SELECT id FROM ec_posts WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi' LIMIT 1)
		`);
		continue;
	}

	add(`
		UPDATE ec_posts SET title = ${sql(row.title)}, excerpt = ${sql(row.excerpt)},
			featured_image = ${sql(featuredImage)}, content = '',
			source_published_at = ${sql(row.source_published_at)}, published_at = ${sql(sourceUtc(row.source_published_at))},
			updated_at = datetime('now'), version = version + 1
		WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi'
	`);
	add(`
		UPDATE revisions SET data = ''
		WHERE collection = 'posts'
		AND entry_id = (SELECT id FROM ec_posts WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi' LIMIT 1)
	`);
	for (let offset = 0; offset < content.length; offset += 16_000) {
		const chunk = content.slice(offset, offset + 16_000);
		add(`
			UPDATE ec_posts SET content = content || ${sql(chunk)}
			WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi'
		`);
	}
	for (let offset = 0; offset < data.length; offset += 16_000) {
		const chunk = data.slice(offset, offset + 16_000);
		add(`
			UPDATE revisions SET data = data || ${sql(chunk)}
			WHERE collection = 'posts'
			AND entry_id = (SELECT id FROM ec_posts WHERE legacy_wp_id = ${sql(row.legacy_wp_id)} AND locale = 'vi' LIMIT 1)
		`);
	}
}

function addDateUpdates(table, rows, batchSize = 250) {
	for (let offset = 0; offset < rows.length; offset += batchSize) {
		const batch = rows.slice(offset, offset + batchSize);
		const sourceCase = batch.map((row) => `WHEN ${sql(row.legacy_wp_id)} THEN ${sql(row.source_published_at)}`).join(" ");
		const publishedCase = batch.map((row) => `WHEN ${sql(row.legacy_wp_id)} THEN ${sql(sourceUtc(row.source_published_at))}`).join(" ");
		const ids = batch.map((row) => sql(row.legacy_wp_id)).join(", ");
		add(`
			UPDATE ${identifier(table)} SET
				source_published_at = CASE legacy_wp_id ${sourceCase} ELSE source_published_at END,
				published_at = CASE legacy_wp_id ${publishedCase} ELSE published_at END
			WHERE legacy_wp_id IN (${ids})
		`);
	}
}
addDateUpdates("ec_posts", localPosts.filter((row) => productionPostLegacyIds.has(String(row.legacy_wp_id))));
addDateUpdates("ec_products", localProducts);
add(`UPDATE revisions SET data = json_set(data, '$.source_published_at', (SELECT source_published_at FROM ec_posts WHERE ec_posts.id = revisions.entry_id)) WHERE collection = 'posts' AND EXISTS (SELECT 1 FROM ec_posts WHERE ec_posts.id = revisions.entry_id)`);
add(`UPDATE revisions SET data = json_set(data, '$.source_published_at', (SELECT source_published_at FROM ec_products WHERE ec_products.id = revisions.entry_id)) WHERE collection = 'products' AND EXISTS (SELECT 1 FROM ec_products WHERE ec_products.id = revisions.entry_id)`);

function updateEntryWithRevision(collection, table, row, dataColumns) {
	const values = Object.fromEntries(dataColumns.map((column) => {
		const isJson = ["featured_image", "image", "content", "layout", "site_logo"].includes(column);
		return [column, isJson ? transformJson(row[column], row[column] == null ? null : "[]") : row[column]];
	}));
	const revision = revisionData(collection, row);
	const revisionId = ulid();
	add(`
		UPDATE ${identifier(table)} SET ${dataColumns.map((column) => `${identifier(column)} = ${sql(values[column])}`).join(", ")},
			updated_at = datetime('now'), version = version + 1
		WHERE slug = ${sql(row.slug)} AND locale = 'vi'
	`);
	add(`
		INSERT INTO revisions (id, collection, entry_id, data, author_id, created_at)
		SELECT ${sql(revisionId)}, ${sql(collection)}, id, ${sql(revision)}, NULL, datetime('now')
		FROM ${identifier(table)} WHERE slug = ${sql(row.slug)} AND locale = 'vi'
	`);
	add(`UPDATE ${identifier(table)} SET live_revision_id = ${sql(revisionId)} WHERE slug = ${sql(row.slug)} AND locale = 'vi'`);
}

const pageDataColumns = [
	"title", "excerpt", "featured_image", "content", "site_logo", "map_url", "business_hours", "contact_email",
	"contact_landline", "contact_hotline", "contact_address", "template", "layout", "legacy_wp_id", "legacy_url",
	"legacy_published_at", "facility_total_area_m2", "facility_workshop_area_m2", "facility_area_source",
];
for (const slug of ["dich-vu", "bao-hanh-sua-chua", "phu-tung-chinh-hieu", "gioi-thieu"]) {
	const row = db.prepare(`SELECT * FROM ec_pages WHERE slug = ? AND locale = 'vi'`).get(slug);
	if (!row) throw new Error(`Missing canonical Page ${slug}`);
	updateEntryWithRevision("pages", "ec_pages", row, pageDataColumns);
}

const serviceDataColumns = [
	"title", "summary", "image", "content", "service_key", "mode", "sort_order", "enabled", "show_in_archive",
	"cta_label", "cta_url", "contact_phone", "contact_name", "secondary_contact_phone", "secondary_contact_name", "contact_source",
];
for (const slug of db.prepare(`SELECT slug FROM ec_services WHERE locale = 'vi' ORDER BY sort_order`).all().map((row) => row.slug)) {
	const row = db.prepare(`SELECT * FROM ec_services WHERE slug = ? AND locale = 'vi'`).get(slug);
	if (!row) throw new Error(`Missing canonical Service ${slug}`);
	updateEntryWithRevision("services", "ec_services", row, serviceDataColumns);
}

const mediaManifest = [];
for (const id of [...referencedNewMedia].sort()) {
	const row = localMediaById.get(id);
	if (!row) throw new Error(`Missing local media row ${id}`);
	const filePath = resolve(uploadsPath, row.storage_key);
	await access(filePath);
	add(`
		INSERT INTO media (${mediaColumns.map(identifier).join(", ")})
		SELECT ${mediaColumns.map((column) => sql(row[column])).join(", ")}
		WHERE NOT EXISTS (SELECT 1 FROM media WHERE id = ${sql(row.id)} OR storage_key = ${sql(row.storage_key)})
	`);
	mediaManifest.push({
		id: row.id,
		filename: row.filename,
		storageKey: row.storage_key,
		mimeType: row.mime_type,
		filePath,
	});
}

add(`
	INSERT INTO options (name, value, revision) VALUES (
		'vinhquang:data-quality-part-iii',
		${sql(JSON.stringify({ generatedAt: new Date().toISOString(), newPosts: newPosts.length, piiPosts: changedExistingPosts.length }))},
		'0'
	)
	ON CONFLICT(name) DO UPDATE SET value = excluded.value, revision = '0'
`);

await writeFile(sqlPath, `${statements.join("\n\n")}\n`, "utf8");
await writeFile(mediaManifestPath, `${JSON.stringify({
	generatedAt: new Date().toISOString(),
	bucket: "vinhquang",
	count: mediaManifest.length,
	items: mediaManifest,
}, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
	databasePath,
	snapshotPath,
	sqlPath,
	mediaManifestPath,
	statements: statements.length,
	newPosts: newPosts.length,
	piiPosts: changedExistingPosts.length,
	newMedia: mediaManifest.length,
	ambiguousMediaMatches,
}, null, 2));
