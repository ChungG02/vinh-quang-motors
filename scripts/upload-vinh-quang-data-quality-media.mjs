import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const manifestPath = resolve(process.cwd(), process.argv[2] ?? ".tmp-vinh-quang-data-quality-media.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const wranglerPath = resolve(process.cwd(), "node_modules/wrangler/bin/wrangler.js");
const queue = [...manifest.items];
let uploaded = 0;

async function worker() {
	while (queue.length) {
		const item = queue.shift();
		await execFileAsync(process.execPath, [
			wranglerPath,
			"r2", "object", "put", `${manifest.bucket}/${item.storageKey}`,
			"--remote", "--force", "--file", item.filePath, "--content-type", item.mimeType,
		], {
			cwd: process.cwd(),
			windowsHide: true,
			maxBuffer: 8 * 1024 * 1024,
		});
		uploaded += 1;
		if (uploaded % 10 === 0 || uploaded === manifest.count) {
			console.log(`Uploaded ${uploaded}/${manifest.count}`);
		}
	}
}

await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()));
console.log(JSON.stringify({ bucket: manifest.bucket, uploaded }, null, 2));
