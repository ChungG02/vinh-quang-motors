import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const databasePath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-part-iv.db");
const seed = JSON.parse(await readFile(resolve(root, process.argv[3] ?? "seed/seed.json"), "utf8"));
const ledger = JSON.parse(await readFile(resolve(root, process.argv[4] ?? ".tmp-vinh-quang-part-iv-changes.json"), "utf8"));
const skipImageBlockSync = process.argv.includes("--skip-image-block-sync");
const db = new DatabaseSync(databasePath);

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

function filenameHint(filename = "") {
	const stem = filename.replace(/\.[a-z0-9]+$/iu, "")
		.replace(/^(?:img|dsc|dscn|image|photo)[-_ ]*\d*/iu, "")
		.replace(/(?:scaled|edited?|copy|final|small|large|thumb|thumbnail)/giu, " ")
		.replace(/[-_]+/g, " ")
		.replace(/\b\d{4,}\b/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	if (stem.length < 4 || !/[\p{L}]{3}/u.test(stem)) return "";
	return stem.replace(/\b\w/g, (character) => character.toUpperCase());
}

function isGenericAlt(alt = "", filename = "") {
	const normalized = alt.trim().toLocaleLowerCase("vi");
	const filenameStem = filename.replace(/\.[a-z0-9]+$/iu, "").trim().toLocaleLowerCase("vi");
	return !normalized
		|| /^ảnh đi kèm bài viết\s*:/iu.test(alt)
		|| /^(?:ảnh|image|photo|hình ảnh|hình minh họa)$/iu.test(alt.trim())
		|| normalized === filenameStem
		|| /^(?:img|dsc|dscn)[-_ ]?\d+/iu.test(alt.trim());
}

function createAlt({ alt, filename, title, collection, role, index }) {
	const existing = String(alt ?? "").trim();
	const ai = /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${existing} ${filename}`);
	if (!isGenericAlt(existing, filename)) return existing;
	if (ai) return `${title} – ảnh minh họa AI`;
	if (collection === "products") {
		return index === 1 ? `${title} – hình ảnh phụ tùng` : `${title} – chi tiết phụ tùng ${index}`;
	}
	const hint = filenameHint(filename);
	if (hint) return `${hint} – ${title}`;
	return `${role === "featured" ? "Hình đại diện" : `Hình minh họa ${index}`} cho “${title}”`;
}

const mediaRows = db.prepare("SELECT id, filename, alt FROM media").all();
const mediaById = new Map(mediaRows.map((row) => [row.id, row]));
const canonicalAlt = new Map();
const priority = { products: 4, pages: 3, services: 2, posts: 1 };
const stats = { rowsChanged: 0, revisionsChanged: 0, mediaChanged: 0, referencesChanged: 0 };

function transformMedia(value, context) {
	if (Array.isArray(value)) return value.map((item) => transformMedia(item, context));
	if (!value || typeof value !== "object") return value;
	const result = {};
	for (const [key, nested] of Object.entries(value)) result[key] = transformMedia(nested, context);
	if (!skipImageBlockSync && value._type === "image" && result.asset && typeof result.asset === "object") {
		const filename = String(result.asset.filename ?? result.asset.url?.split("/").at(-1) ?? "");
		const nextBlockAlt = String(result.asset.alt ?? createAlt({
				alt: value.alt,
				filename,
				title: context.title,
				collection: context.collection,
				role: context.role,
				index: Math.max(context.index, 1),
			}));
		if (nextBlockAlt !== value.alt) {
			result.alt = nextBlockAlt;
			stats.referencesChanged += 1;
		}
	}
	const mediaId = typeof value.id === "string" && value.provider === "local"
		? value.id
		: value._type === "reference" && typeof value._ref === "string" ? value._ref : null;
	if (!mediaId) return result;
	context.index += 1;
	const library = mediaById.get(mediaId);
	const filename = String(value.filename ?? library?.filename ?? "");
	const nextAlt = createAlt({
		alt: value.alt ?? library?.alt,
		filename,
		title: context.title,
		collection: context.collection,
		role: context.role,
		index: context.index,
	});
	if (nextAlt !== value.alt) {
		result.alt = nextAlt;
		stats.referencesChanged += 1;
	}
	const existing = canonicalAlt.get(mediaId);
	if (!existing || priority[context.collection] > existing.priority) {
		canonicalAlt.set(mediaId, { alt: nextAlt, priority: priority[context.collection] });
	}
	return result;
}

function parseJson(value) {
	if (typeof value !== "string" || !/^[\[{]/.test(value)) return null;
	try { return JSON.parse(value); } catch { return null; }
}

function transformJsonString(value, context) {
	const parsed = parseJson(value);
	if (parsed == null) return value;
	return JSON.stringify(transformMedia(parsed, context));
}

const collections = ["pages", "posts", "products", "services"];
db.exec("BEGIN IMMEDIATE");
try {
	const pageColumns = db.prepare("SELECT name FROM pragma_table_info('ec_pages')").all().map((row) => row.name);
	if (!pageColumns.includes("content_role")) db.exec("ALTER TABLE ec_pages ADD COLUMN content_role TEXT");

	const pageCollection = db.prepare("SELECT id FROM _emdash_collections WHERE slug = 'pages'").get();
	const fieldExists = db.prepare("SELECT 1 FROM _emdash_fields WHERE collection_id = ? AND slug = 'content_role'").get(pageCollection.id);
	if (!fieldExists) {
		db.prepare(`INSERT INTO _emdash_fields
			(id, collection_id, slug, label, type, column_type, required, "unique", default_value, validation, widget, options, sort_order, searchable, translatable, indexed)
			VALUES (?, ?, 'content_role', 'Vai trò nội dung', 'select', 'TEXT', 1, 0, NULL, ?, NULL, NULL, 19, 0, 1, 1)`)
			.run(ulid(), pageCollection.id, JSON.stringify({ options: [...new Set(Object.values(ledger.pageRoles))] }));
	}

	for (const collection of collections) {
		const table = `ec_${collection}`;
		const columns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((row) => row.name);
		const jsonColumns = columns.filter((column) => ![
			"id", "slug", "status", "author_id", "primary_byline_id", "created_at", "updated_at", "published_at",
			"scheduled_at", "deleted_at", "version", "live_revision_id", "draft_revision_id", "locale", "translation_group",
			"title", "excerpt", "legacy_wp_id", "legacy_url", "legacy_published_at", "source_published_at", "service_key",
		].includes(column));
		const rows = db.prepare(`SELECT * FROM ${table}`).all();
		for (const row of rows) {
			const updates = {};
			for (const column of jsonColumns) {
				if (typeof row[column] !== "string" || !/^[\[{]/.test(row[column])) continue;
				const context = { title: row.title || row.slug, collection, role: column === "featured_image" ? "featured" : "content", index: 0 };
				const transformed = transformJsonString(row[column], context);
				if (transformed !== row[column]) updates[column] = transformed;
			}
			if (collection === "pages") updates.content_role = ledger.pageRoles[row.slug];
			if (Object.keys(updates).length) {
				const statement = db.prepare(`UPDATE ${table} SET ${Object.keys(updates).map((column) => `"${column}" = ?`).join(", ")}, updated_at = datetime('now'), version = version + 1 WHERE id = ?`);
				statement.run(...Object.values(updates), row.id);
				stats.rowsChanged += 1;
			}

			for (const revisionId of [row.live_revision_id, row.draft_revision_id].filter(Boolean)) {
				const revision = db.prepare("SELECT data FROM revisions WHERE id = ?").get(revisionId);
				if (!revision) continue;
				const context = { title: row.title || row.slug, collection, role: "content", index: 0 };
				let transformed = transformJsonString(revision.data, context);
				if (collection === "pages") {
					const parsed = JSON.parse(transformed);
					parsed.content_role = ledger.pageRoles[row.slug];
					transformed = JSON.stringify(parsed);
				}
				if (transformed !== revision.data) {
					db.prepare("UPDATE revisions SET data = ? WHERE id = ?").run(transformed, revisionId);
					stats.revisionsChanged += 1;
				}
			}
		}
	}

	for (const [mediaId, candidate] of canonicalAlt) {
		const current = mediaById.get(mediaId);
		if (current && current.alt !== candidate.alt) {
			db.prepare("UPDATE media SET alt = ? WHERE id = ?").run(candidate.alt, mediaId);
			stats.mediaChanged += 1;
		}
	}

	for (const slug of ledger.draftAttachmentPages) {
		db.prepare(`UPDATE ec_pages SET status = 'draft', published_at = NULL,
			draft_revision_id = COALESCE(draft_revision_id, live_revision_id), live_revision_id = NULL,
			updated_at = datetime('now'), version = version + 1 WHERE slug = ? AND locale = 'vi'`).run(slug);
		db.prepare("DELETE FROM _emdash_fts_pages WHERE id IN (SELECT id FROM ec_pages WHERE slug = ? AND locale = 'vi')").run(slug);
	}

	db.exec("DELETE FROM _emdash_seo");
	const seoInsert = db.prepare(`INSERT INTO _emdash_seo
		(collection, content_id, seo_title, seo_description, seo_image, seo_canonical, seo_no_index, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, NULL, 0, datetime('now'), datetime('now'))`);
	for (const metadata of ledger.seoEntries) {
		const row = db.prepare(`SELECT id, featured_image FROM ec_${metadata.collection} WHERE slug = ? AND locale = 'vi' AND status = 'published'`).get(metadata.slug);
		if (!row) throw new Error(`Missing published SEO target ${metadata.collection}/${metadata.slug}`);
		const featured = parseJson(row.featured_image);
		seoInsert.run(metadata.collection, row.id, metadata.title, metadata.description, featured?.id ?? null);
	}

	const redirectInsert = db.prepare(`INSERT INTO _emdash_redirects
		(id, source, destination, type, is_pattern, enabled, hits, last_hit_at, group_name, auto, created_at, updated_at, config_revision, source_guard, write_generation)
		VALUES (?, ?, ?, 301, 0, 1, 0, NULL, 'VinhQuang Attachment Reclassification', 0, datetime('now'), datetime('now'), ?, 0, 0)`);
	let redirectsAdded = 0;
	for (const redirect of ledger.requiredRedirects) {
		const existing = db.prepare("SELECT id FROM _emdash_redirects WHERE source = ?").get(redirect.source);
		if (existing) db.prepare("UPDATE _emdash_redirects SET destination = ?, type = 301, enabled = 1, group_name = 'VinhQuang Attachment Reclassification', updated_at = datetime('now') WHERE id = ?").run(redirect.destination, existing.id);
		else {
			redirectInsert.run(ulid(), redirect.source, redirect.destination, ulid());
			redirectsAdded += 1;
		}
	}

	db.exec("COMMIT");
} catch (error) {
	db.exec("ROLLBACK");
	throw error;
} finally {
	db.close();
}

console.log(JSON.stringify({ databasePath, ...stats, seoRows: ledger.seoEntries.length }, null, 2));
