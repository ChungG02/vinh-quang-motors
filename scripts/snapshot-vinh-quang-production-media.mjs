import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const database = process.argv[2] ?? "vinhquang";
const outputPath = resolve(process.cwd(), process.argv[3] ?? ".tmp-vinh-quang-production-media.json");
const batchSize = 500;
const wranglerPath = resolve(process.cwd(), "node_modules/wrangler/bin/wrangler.js");

function sql(value) {
	return `'${String(value).replaceAll("'", "''")}'`;
}

function query(statement) {
	const stdout = execFileSync(process.execPath, [
		wranglerPath, "d1", "execute", database,
		"--remote", "--json", "--command", statement,
	], {
		cwd: process.cwd(),
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
		stdio: ["ignore", "pipe", "inherit"],
	});
	const payload = JSON.parse(stdout);
	if (!Array.isArray(payload) || payload.some((result) => result.success === false)) {
		throw new Error("Production D1 query failed");
	}
	return payload.flatMap((result) => result.results ?? []);
}

function queryBatched(select, table) {
	const rows = [];
	let cursor = "";
	while (true) {
		const batch = query(`
			SELECT ${select}
			FROM ${table}
			WHERE id > ${sql(cursor)}
			ORDER BY id
			LIMIT ${batchSize}
		`);
		rows.push(...batch);
		if (batch.length < batchSize) break;
		cursor = batch.at(-1).id;
	}
	return rows;
}

const rows = queryBatched(
	"id, filename, mime_type, size, width, height, alt, caption, storage_key, status",
	"media",
);
const content = {
	posts: queryBatched("id, slug, legacy_wp_id", "ec_posts"),
	products: queryBatched("id, slug, legacy_wp_id", "ec_products"),
	pages: queryBatched("id, slug, legacy_wp_id", "ec_pages"),
	services: queryBatched("id, slug, service_key", "ec_services"),
};

await writeFile(outputPath, `${JSON.stringify({
	generatedAt: new Date().toISOString(),
	database,
	count: rows.length,
	rows,
	content,
}, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
	database,
	outputPath,
	count: rows.length,
	content: Object.fromEntries(Object.entries(content).map(([name, entries]) => [name, entries.length])),
}, null, 2));
