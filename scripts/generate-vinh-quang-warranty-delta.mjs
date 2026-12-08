import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const sourcePath = resolve(process.cwd(), process.argv[2] ?? ".tmp-vinh-quang-data-quality.sql");
const outputPath = resolve(process.cwd(), process.argv[3] ?? ".tmp-vinh-quang-warranty-delta.sql");
const targets = new Set([
	"dich-vu-kiem-tra-chan-doan",
	"dich-vu-sua-chua-dong-co",
	"dich-vu-dien-dieu-hoa",
]);
const statements = (await readFile(sourcePath, "utf8")).split(/\n\n+/);
const selected = statements.filter((statement) =>
	[...targets].some((slug) => statement.includes(`slug = '${slug}'`))
	&& (statement.includes("ec_services") || statement.includes("FROM \"ec_services\"")),
);
if (selected.length !== targets.size * 3) {
	throw new Error(`Expected ${targets.size * 3} service statements, found ${selected.length}`);
}
await writeFile(outputPath, `-- Vinh Quang Part III warranty consistency delta\n\n${selected.join("\n\n")}\n`, "utf8");
console.log(JSON.stringify({ outputPath, targets: targets.size, statements: selected.length }, null, 2));
