import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const beforePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-data-quality.db");
const targetPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-iv.db");
const snapshotPath = resolve(root, process.argv[4] ?? ".tmp-vinh-quang-part-iv-production-media.json");
const ledgerPath = resolve(root, process.argv[5] ?? ".tmp-vinh-quang-part-iv-changes.json");
const sqlPath = resolve(root, process.argv[6] ?? ".tmp-vinh-quang-part-iv.sql");
const existingSchema = process.argv.includes("--existing-schema");
const before = new DatabaseSync(beforePath, { readOnly: true });
const target = new DatabaseSync(targetPath, { readOnly: true });
const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
const ledger = JSON.parse(await readFile(ledgerPath, "utf8"));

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
	"-- Vinh Quang Part IV content classification, SEO and media migration",
	"-- Generated from the audited Part IV fixture and a read-only production identity/media snapshot.",
	"PRAGMA foreign_keys = ON;",
];
function add(statement) { statements.push(statement.trim().replace(/;?$/, ";")); }

const localMedia = target.prepare("SELECT * FROM media ORDER BY id").all();
const productionMedia = snapshot.rows;
const binaryKey = (row) => [row.filename, row.size, row.width, row.height, row.mime_type].join("|");
const productionByBinary = new Map();
for (const row of productionMedia) productionByBinary.set(binaryKey(row), [...(productionByBinary.get(binaryKey(row)) ?? []), row]);
const productionById = new Map(productionMedia.map((row) => [row.id, row]));
const productionByStorageKey = new Map(productionMedia.map((row) => [row.storage_key, row]));
const mediaTargets = new Map();
let ambiguousMediaMatches = 0;
for (const local of localMedia) {
	let matched = productionById.get(local.id) ?? productionByStorageKey.get(local.storage_key);
	if (!matched) {
		const candidates = productionByBinary.get(binaryKey(local)) ?? [];
		if (candidates.length > 1) ambiguousMediaMatches += 1;
		matched = [...candidates].sort((left, right) => left.id.localeCompare(right.id))[0];
	}
	if (!matched) throw new Error(`No production media match for ${local.id} (${local.filename})`);
	mediaTargets.set(local.id, { id: matched.id, storageKey: matched.storage_key });
}

function transformMedia(value) {
	if (Array.isArray(value)) return value.map(transformMedia);
	if (!value || typeof value !== "object") return value;
	const result = Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, transformMedia(nested)]));
	const targetMedia = typeof value.id === "string" && value.provider === "local" ? mediaTargets.get(value.id) : undefined;
	if (targetMedia) {
		result.id = targetMedia.id;
		if (typeof result.src === "string" && !result.src.startsWith("http")) result.src = targetMedia.storageKey;
		result.meta = { ...(result.meta ?? {}), storageKey: targetMedia.storageKey };
	}
	const referenceTarget = value._type === "reference" && typeof value._ref === "string" ? mediaTargets.get(value._ref) : undefined;
	if (referenceTarget) {
		result._ref = referenceTarget.id;
		if (typeof result.url === "string") result.url = `/_emdash/api/media/file/${referenceTarget.storageKey}`;
	}
	return result;
}

function transformJson(value) {
	if (typeof value !== "string" || !/^[\[{]/.test(value)) return value;
	try { return JSON.stringify(transformMedia(JSON.parse(value))); } catch { return value; }
}

function whereFor(row) {
	return `slug = ${sql(row.slug)} AND locale = ${sql(row.locale ?? "vi")}`;
}

function addLargeColumnUpdate({ table, column, value, where, prefix = [] }) {
	const bytes = Buffer.byteLength(value ?? "");
	if (bytes <= 350_000) {
		add(`UPDATE ${identifier(table)} SET ${[...prefix, `${identifier(column)} = ${sql(value)}`].join(", ")} WHERE ${where}`);
		return;
	}
	add(`UPDATE ${identifier(table)} SET ${[...prefix, `${identifier(column)} = ''`].join(", ")} WHERE ${where}`);
	for (let offset = 0; offset < value.length; offset += 16_000) {
		add(`UPDATE ${identifier(table)} SET ${identifier(column)} = ${identifier(column)} || ${sql(value.slice(offset, offset + 16_000))} WHERE ${where}`);
	}
}

const targetPageField = target.prepare(`
	SELECT f.* FROM _emdash_fields f
	JOIN _emdash_collections c ON c.id = f.collection_id
	WHERE c.slug = 'pages' AND f.slug = 'content_role'
`).get();
if (!existingSchema) add("ALTER TABLE ec_pages ADD COLUMN content_role TEXT");
add(`CREATE INDEX IF NOT EXISTS idx_vq_pages_content_role ON ec_pages (content_role) WHERE deleted_at IS NULL`);
add(`
	INSERT INTO _emdash_fields
	(id, collection_id, slug, label, type, column_type, required, "unique", default_value, validation, widget, options, sort_order, searchable, translatable, indexed)
	SELECT ${sql(ulid())}, c.id, ${sql(targetPageField.slug)}, ${sql(targetPageField.label)}, ${sql(targetPageField.type)},
		${sql(targetPageField.column_type)}, ${sql(targetPageField.required)}, ${sql(targetPageField.unique)}, ${sql(targetPageField.default_value)},
		${sql(targetPageField.validation)}, ${sql(targetPageField.widget)}, ${sql(targetPageField.options)}, ${sql(targetPageField.sort_order)},
		${sql(targetPageField.searchable)}, ${sql(targetPageField.translatable)}, ${sql(targetPageField.indexed)}
	FROM _emdash_collections c WHERE c.slug = 'pages'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields f WHERE f.collection_id = c.id AND f.slug = 'content_role')
`);

const collections = ["pages", "posts", "products", "services"];
let changedRows = 0;
let changedRevisions = 0;
for (const collection of collections) {
	const table = `ec_${collection}`;
	const baseRows = new Map(before.prepare(`SELECT * FROM ${table}`).all().map((row) => [row.id, row]));
	const rows = target.prepare(`SELECT * FROM ${table}`).all();
	for (const row of rows) {
		const base = baseRows.get(row.id);
		if (!base) throw new Error(`Missing fixture baseline row ${collection}/${row.slug}`);
		const changedColumns = [];
		for (const column of Object.keys(row)) {
			if ([
				"id", "slug", "status", "created_at", "updated_at", "published_at", "version", "live_revision_id", "draft_revision_id",
			].includes(column)) continue;
			if (row[column] !== base[column]) changedColumns.push(column);
		}
		if (collection === "pages") changedColumns.push("content_role");
		const uniqueColumns = [...new Set(changedColumns)];
		const where = whereFor(row);
		if (uniqueColumns.length) {
			const small = [];
			const large = [];
			for (const column of uniqueColumns) {
				const transformed = transformJson(row[column]);
				if (typeof transformed === "string" && Buffer.byteLength(transformed) > 350_000) large.push([column, transformed]);
				else small.push(`${identifier(column)} = ${sql(transformed)}`);
			}
			const prefix = ["updated_at = datetime('now')", "version = version + 1"];
			if (small.length) add(`UPDATE ${identifier(table)} SET ${[...prefix, ...small].join(", ")} WHERE ${where}`);
			else if (large.length) add(`UPDATE ${identifier(table)} SET ${prefix.join(", ")} WHERE ${where}`);
			for (const [column, value] of large) addLargeColumnUpdate({ table, column, value, where });
			changedRows += 1;
		}

		const targetRevisionId = row.draft_revision_id ?? row.live_revision_id;
		const baseRevisionId = base.draft_revision_id ?? base.live_revision_id;
		const targetRevision = targetRevisionId ? target.prepare("SELECT data FROM revisions WHERE id = ?").get(targetRevisionId) : null;
		const baseRevision = baseRevisionId ? before.prepare("SELECT data FROM revisions WHERE id = ?").get(baseRevisionId) : null;
		if (targetRevision && targetRevision.data !== baseRevision?.data) {
			const data = transformJson(targetRevision.data);
			const revisionWhere = `id = (SELECT COALESCE(draft_revision_id, live_revision_id) FROM ${identifier(table)} WHERE ${where} LIMIT 1)`;
			addLargeColumnUpdate({ table: "revisions", column: "data", value: data, where: revisionWhere });
			changedRevisions += 1;
		}
	}
}

for (const slug of ledger.draftAttachmentPages) {
	add(`
		UPDATE ec_pages SET status = 'draft', published_at = NULL,
			draft_revision_id = COALESCE(draft_revision_id, live_revision_id), live_revision_id = NULL,
			updated_at = datetime('now'), version = version + 1
		WHERE slug = ${sql(slug)} AND locale = 'vi'
	`);
	add(`DELETE FROM _emdash_fts_pages WHERE id IN (SELECT id FROM ec_pages WHERE slug = ${sql(slug)} AND locale = 'vi')`);
	add(`DELETE FROM _emdash_seo WHERE collection = 'pages' AND content_id IN (SELECT id FROM ec_pages WHERE slug = ${sql(slug)} AND locale = 'vi')`);
}

const mediaUpdates = [];
for (const local of localMedia) {
	const production = mediaTargets.get(local.id);
	const current = productionById.get(production.id);
	if (current?.alt !== local.alt) mediaUpdates.push({ id: production.id, alt: local.alt });
}
for (let offset = 0; offset < mediaUpdates.length; offset += 200) {
	const batch = mediaUpdates.slice(offset, offset + 200);
	add(`UPDATE media SET alt = CASE id ${batch.map((item) => `WHEN ${sql(item.id)} THEN ${sql(item.alt)}`).join(" ")} ELSE alt END WHERE id IN (${batch.map((item) => sql(item.id)).join(", ")})`);
}

for (const collection of ["pages", "posts", "products"]) {
	const entries = ledger.seoEntries.filter((entry) => entry.collection === collection);
	// Keep each upsert independent. Cloudflare D1's compound SELECT ceiling can
	// be lower than local SQLite's and varies across import execution paths.
	for (const entry of entries) {
		add(`
			INSERT OR IGNORE INTO _emdash_seo
			(collection, content_id, seo_title, seo_description, seo_image, seo_canonical, seo_no_index, created_at, updated_at)
			SELECT ${sql(collection)}, content.id, ${sql(entry.title)}, ${sql(entry.description)},
				json_extract(content.featured_image, '$.id'), NULL, 0, datetime('now'), datetime('now')
			FROM ${identifier(`ec_${collection}`)} AS content
			WHERE content.slug = ${sql(entry.slug)} AND content.locale = 'vi' AND content.status = 'published'
		`);
	}
}

for (const redirect of ledger.requiredRedirects) {
	add(`
		INSERT INTO _emdash_redirects
		(id, source, destination, type, is_pattern, enabled, hits, last_hit_at, group_name, auto, created_at, updated_at, config_revision, source_guard, write_generation)
		SELECT ${sql(ulid())}, ${sql(redirect.source)}, ${sql(redirect.destination)}, 301, 0, 1, 0, NULL,
			'VinhQuang Attachment Reclassification', 0, datetime('now'), datetime('now'), ${sql(ulid())}, 0, 0
		WHERE NOT EXISTS (SELECT 1 FROM _emdash_redirects WHERE source = ${sql(redirect.source)})
	`);
}

add(`
	INSERT INTO options (name, value, revision) VALUES (
		'vinhquang:seo-media-part-iv',
		${sql(JSON.stringify({ generatedAt: new Date().toISOString(), seoEntries: ledger.seoEntries.length, mediaUpdates: mediaUpdates.length }))},
		'0'
	)
	ON CONFLICT(name) DO UPDATE SET value = excluded.value, revision = '0'
`);

await writeFile(sqlPath, `${statements.join("\n\n")}\n`, "utf8");
before.close();
target.close();

console.log(JSON.stringify({
	beforePath,
	targetPath,
	snapshotPath,
	sqlPath,
	statements: statements.length,
	changedRows,
	changedRevisions,
	mediaUpdates: mediaUpdates.length,
	seoEntries: ledger.seoEntries.length,
	ambiguousMediaMatches,
}, null, 2));
