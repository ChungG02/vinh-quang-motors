import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const databasePath = resolve(process.cwd(), process.argv[2]);
const migrationPath = resolve(process.cwd(), process.argv[3]);
if (!process.argv[2] || !process.argv[3]) throw new Error("Usage: node scripts/apply-sqlite-migration.mjs <database> <migration.sql>");
const migration = await readFile(migrationPath, "utf8");
const db = new DatabaseSync(databasePath);
db.exec(migration);
db.close();
console.log(JSON.stringify({ databasePath, migrationPath, bytes: Buffer.byteLength(migration) }, null, 2));
