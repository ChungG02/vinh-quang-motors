import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const database = process.argv[2] ?? "vinhquang";
const outputPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-production-image-alt-delta.sql");
const wranglerPath = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const sql = (value) => value == null ? "NULL" : `'${String(value).replaceAll("'", "''")}'`;
const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;

function query(statement) {
	const stdout = execFileSync(process.execPath, [
		wranglerPath, "d1", "execute", database, "--remote", "--json", "--command", statement,
	], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
	const payload = JSON.parse(stdout);
	if (!Array.isArray(payload) || payload.some((entry) => entry.success === false)) throw new Error("Production snapshot query failed");
	return payload.flatMap((entry) => entry.results ?? []);
}

const mismatchWhere = `
	t.type='object'
	AND json_extract(t.value,'$._type')='image'
	AND json_extract(t.value,'$.asset.alt') IS NOT NULL
	AND trim(json_extract(t.value,'$.asset.alt'))<>''
	AND json_extract(t.value,'$.alt') IS NOT json_extract(t.value,'$.asset.alt')
`;

const patches = [];
for (const collection of ["pages", "posts"]) {
	patches.push(...query(`
		SELECT ${sql(`ec_${collection}`)} AS table_name, e.id, 'content' AS column_name,
			t.fullkey || '.alt' AS path, json_extract(t.value,'$.alt') AS old_alt, json_extract(t.value,'$.asset.alt') AS new_alt
		FROM ec_${collection} e, json_tree(e.content) t
		WHERE ${mismatchWhere}
	`));
	patches.push(...query(`
		SELECT 'revisions' AS table_name, r.id, 'data' AS column_name,
			t.fullkey || '.alt' AS path, json_extract(t.value,'$.alt') AS old_alt, json_extract(t.value,'$.asset.alt') AS new_alt
		FROM revisions r
		JOIN ec_${collection} e ON r.id=e.live_revision_id OR r.id=e.draft_revision_id
		JOIN json_tree(r.data) t
		WHERE r.collection=${sql(collection)} AND ${mismatchWhere}
	`));
}

for (const source of [
	{
		table: "ec_services",
		column: "content",
		query: `FROM ec_services e, json_tree(e.content) t JOIN media m ON m.id=json_extract(t.value,'$.asset._ref')`,
		where: `t.type='object' AND json_extract(t.value,'$._type')='image' AND trim(coalesce(m.alt,''))<>''
			AND (json_extract(t.value,'$.alt') IS NOT m.alt OR json_extract(t.value,'$.asset.alt') IS NOT m.alt)`,
	},
	{
		table: "revisions",
		column: "data",
		query: `FROM revisions r JOIN ec_services e ON r.id=e.live_revision_id OR r.id=e.draft_revision_id
			JOIN json_tree(r.data) t JOIN media m ON m.id=json_extract(t.value,'$.asset._ref')`,
		where: `r.collection='services' AND t.type='object' AND json_extract(t.value,'$._type')='image' AND trim(coalesce(m.alt,''))<>''
			AND (json_extract(t.value,'$.alt') IS NOT m.alt OR json_extract(t.value,'$.asset.alt') IS NOT m.alt)`,
	},
]) {
	const rows = query(`SELECT ${sql(source.table)} AS table_name, ${source.table === "revisions" ? "r" : "e"}.id,
		${sql(source.column)} AS column_name, t.fullkey AS image_path,
		json_extract(t.value,'$.alt') AS old_alt, json_extract(t.value,'$.asset.alt') AS old_asset_alt, m.alt AS new_alt
		${source.query} WHERE ${source.where}`);
	for (const row of rows) {
		patches.push({ ...row, path: `${row.image_path}.alt`, old_alt: row.old_alt, new_alt: row.new_alt });
		patches.push({ ...row, path: `${row.image_path}.asset.alt`, old_alt: row.old_asset_alt, new_alt: row.new_alt });
	}
}

const grouped = new Map();
for (const patch of patches) {
	const key = `${patch.table_name}\u0000${patch.id}\u0000${patch.column_name}`;
	grouped.set(key, [...(grouped.get(key) ?? []), patch]);
}

const statements = [
	"-- Production-derived narrow delta: synchronize only Portable Text image.alt with image.asset.alt.",
	"-- Every path and old value was read from production immediately before generation.",
];
for (const entries of grouped.values()) {
	const { table_name: table, id, column_name: column } = entries[0];
	for (let offset = 0; offset < entries.length; offset += 40) {
		const batch = entries.slice(offset, offset + 40);
		const setArgs = batch.flatMap((patch) => [sql(patch.path), sql(patch.new_alt)]).join(", ");
		const guards = batch.map((patch) => patch.old_alt == null
			? `json_extract(${identifier(column)}, ${sql(patch.path)}) IS NULL`
			: `json_extract(${identifier(column)}, ${sql(patch.path)}) IS ${sql(patch.old_alt)}`).join(" AND ");
		const metadata = table !== "revisions" && offset === 0 ? ", updated_at=datetime('now'), version=version+1" : "";
		statements.push(`UPDATE ${identifier(table)} SET ${identifier(column)}=json_set(${identifier(column)}, ${setArgs})${metadata} WHERE id=${sql(id)} AND ${guards};`);
	}
}

await writeFile(outputPath, `${statements.join("\n\n")}\n`, "utf8");
console.log(JSON.stringify({ database, outputPath, paths: patches.length, records: grouped.size, statements: statements.length - 2 }, null, 2));
