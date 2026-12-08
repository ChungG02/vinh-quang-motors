import { DatabaseSync } from "node:sqlite";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const currentPath = resolve(root, process.argv[2] ?? ".tmp-vinh-quang-part-iv-current.db");
const targetPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-iv.db");
const outputPath = resolve(root, process.argv[4] ?? ".tmp-vinh-quang-image-alt-delta.sql");
const current = new DatabaseSync(currentPath, { readOnly: true });
const target = new DatabaseSync(targetPath, { readOnly: true });
const sql = (value) => value == null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const jsonPathKey = (key) => /^[A-Za-z_][A-Za-z0-9_]*$/u.test(key) ? `.${key}` : `.${JSON.stringify(key)}`;

function collectImageAltPatches(before, after, path = "$", patches = [], unexpected = []) {
	if (Array.isArray(before) || Array.isArray(after)) {
		if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) {
			unexpected.push(path);
			return { patches, unexpected };
		}
		for (let index = 0; index < before.length; index += 1) collectImageAltPatches(before[index], after[index], `${path}[${index}]`, patches, unexpected);
		return { patches, unexpected };
	}
	if (before && after && typeof before === "object" && typeof after === "object") {
		const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
		for (const key of keys) {
			const childPath = `${path}${jsonPathKey(key)}`;
			if (key === "alt" && before._type === "image" && after._type === "image" && before.alt !== after.alt) {
				patches.push({ path: childPath, before: before.alt ?? null, after: after.alt ?? null });
				continue;
			}
			collectImageAltPatches(before[key], after[key], childPath, patches, unexpected);
		}
		return { patches, unexpected };
	}
	if (before !== after) unexpected.push(path);
	return { patches, unexpected };
}

function parseJson(value) {
	if (typeof value !== "string" || !/^[\[{]/u.test(value)) return null;
	try { return JSON.parse(value); } catch { return null; }
}

const statements = [
	"-- Narrow production delta: synchronize only Portable Text image.alt values.",
	"-- Every UPDATE is guarded by the previously audited alt value.",
];
let paths = 0;
let contentRows = 0;
let revisionRows = 0;

function addJsonPatches({ table, id, column, beforeValue, afterValue, updateEntryMetadata = false }) {
	if (beforeValue === afterValue) return;
	const before = parseJson(beforeValue);
	const after = parseJson(afterValue);
	if (before == null || after == null) throw new Error(`Non-JSON difference at ${table}.${column}/${id}`);
	const { patches, unexpected } = collectImageAltPatches(before, after);
	if (unexpected.length) throw new Error(`Unexpected non-image-alt changes at ${table}.${column}/${id}: ${unexpected.slice(0, 8).join(", ")}`);
	if (!patches.length) throw new Error(`JSON changed without image.alt patches at ${table}.${column}/${id}`);
	for (let offset = 0; offset < patches.length; offset += 40) {
		const batch = patches.slice(offset, offset + 40);
		const jsonSetArguments = batch.flatMap((patch) => [sql(patch.path), sql(patch.after)]).join(", ");
		const guards = batch.map((patch) => patch.before == null
			? `json_extract(${identifier(column)}, ${sql(patch.path)}) IS NULL`
			: `json_extract(${identifier(column)}, ${sql(patch.path)}) IS ${sql(patch.before)}`).join(" AND ");
		const metadata = updateEntryMetadata && offset === 0 ? ", updated_at = datetime('now'), version = version + 1" : "";
		statements.push(`UPDATE ${identifier(table)} SET ${identifier(column)} = json_set(${identifier(column)}, ${jsonSetArguments})${metadata} WHERE id = ${sql(id)} AND ${guards};`);
	}
	paths += patches.length;
}

for (const collection of ["pages", "posts", "products", "services"]) {
	const table = `ec_${collection}`;
	const columns = current.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((row) => row.name);
	const ignored = new Set([
		"id", "slug", "status", "author_id", "primary_byline_id", "created_at", "updated_at", "published_at", "scheduled_at",
		"deleted_at", "version", "live_revision_id", "draft_revision_id", "locale", "translation_group", "title", "excerpt",
		"legacy_wp_id", "legacy_url", "legacy_published_at", "source_published_at", "service_key", "content_role",
	]);
	const jsonColumns = columns.filter((column) => !ignored.has(column));
	const targetRows = new Map(target.prepare(`SELECT * FROM ${identifier(table)}`).all().map((row) => [row.id, row]));
	for (const row of current.prepare(`SELECT * FROM ${identifier(table)}`).all()) {
		const targetRow = targetRows.get(row.id);
		if (!targetRow) throw new Error(`Missing target row ${table}/${row.id}`);
		let changed = false;
		for (const column of jsonColumns) {
			if (row[column] === targetRow[column]) continue;
			addJsonPatches({ table, id: row.id, column, beforeValue: row[column], afterValue: targetRow[column], updateEntryMetadata: true });
			changed = true;
		}
		if (changed) contentRows += 1;
	}
}

const targetRevisions = new Map(target.prepare("SELECT id, data FROM revisions").all().map((row) => [row.id, row.data]));
for (const row of current.prepare("SELECT id, data FROM revisions").all()) {
	const targetData = targetRevisions.get(row.id);
	if (targetData == null || row.data === targetData) continue;
	addJsonPatches({ table: "revisions", id: row.id, column: "data", beforeValue: row.data, afterValue: targetData });
	revisionRows += 1;
}

await writeFile(outputPath, `${statements.join("\n\n")}\n`, "utf8");
current.close();
target.close();
console.log(JSON.stringify({ currentPath, targetPath, outputPath, statements: statements.length - 2, contentRows, revisionRows, paths }, null, 2));
