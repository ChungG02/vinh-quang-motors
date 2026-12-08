import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const secondPass = args.has("--second-pass");
const limitArgument = process.argv.find((argument) => argument.startsWith("--limit="));
const limit = limitArgument ? Number(limitArgument.split("=")[1]) : Number.POSITIVE_INFINITY;
const snapshotPath = resolve(root, ".tmp-vinh-quang-part-iv-production-media.json");
const outputPath = resolve(root, ".tmp-vinh-quang-part-iv-media-optimization.json");
const sqlPath = resolve(root, ".tmp-vinh-quang-part-iv-media-metadata.sql");
const backupDirectory = resolve(root, ".tmp-vinh-quang-part-iv-media-backup");
const optimizedDirectory = resolve(root, ".tmp-vinh-quang-part-iv-media-optimized");
const wranglerPath = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
const previous = secondPass ? JSON.parse(await readFile(outputPath, "utf8")) : null;
const bucket = "vinhquang";

await mkdir(backupDirectory, { recursive: true });
await mkdir(optimizedDirectory, { recursive: true });

function wrangler(arguments_) {
	execFileSync(process.execPath, [wranglerPath, ...arguments_], {
		cwd: root,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
		maxBuffer: 16 * 1024 * 1024,
	});
}

function sql(value) {
	return value == null ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
}

const secondPassIds = new Set(previous?.items.filter((item) => item.optimizedSize > 1_048_576).map((item) => item.id) ?? []);
const candidates = snapshot.rows
	.filter((row) => row.size > 1_048_576 && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(row.mime_type))
	.filter((row) => !secondPass || secondPassIds.has(row.id))
	.sort((left, right) => right.size - left.size)
	.slice(0, limit);
const results = [];

for (const [position, row] of candidates.entries()) {
	const backupPath = resolve(backupDirectory, row.storage_key);
	const optimizedPath = resolve(optimizedDirectory, row.storage_key);
	try {
		await stat(backupPath);
	} catch {
		wrangler(["r2", "object", "get", `${bucket}/${row.storage_key}`, "--remote", "--file", backupPath]);
	}

	const original = await stat(backupPath);
	const metadata = await sharp(backupPath, { animated: row.mime_type === "image/gif", limitInputPixels: false }).metadata();
	let selectedOptimizedPath = optimizedPath;
	if (!secondPass) {
		const pipeline = sharp(backupPath, { animated: row.mime_type === "image/gif", limitInputPixels: false })
			.rotate()
			.resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true });
		if (row.mime_type === "image/jpeg") pipeline.jpeg({ quality: 82, progressive: true, mozjpeg: true });
		if (row.mime_type === "image/png") pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
		if (row.mime_type === "image/webp") pipeline.webp({ quality: 82, effort: 5 });
		if (row.mime_type === "image/gif") pipeline.gif({ effort: 7 });
		await pipeline.toFile(optimizedPath);
	} else {
		const attempts = [];
		const retryWidths = row.mime_type === "image/gif" ? [800, 720, 640] : [1600, 1280, 1024];
		for (const width of retryWidths) {
			const extension = row.storage_key.split(".").at(-1) ?? "img";
			const attemptPath = resolve(optimizedDirectory, `${row.storage_key}.pass-${width}.${extension}`);
			const pipeline = sharp(backupPath, { animated: row.mime_type === "image/gif", limitInputPixels: false })
				.rotate()
				.resize({ width, height: width, fit: "inside", withoutEnlargement: true });
			if (row.mime_type === "image/png") {
				pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: true, colors: 256, quality: 90, dither: 0.8 });
			}
			if (row.mime_type === "image/gif") pipeline.gif({ effort: 10, colors: 128, dither: 0.6 });
			await pipeline.toFile(attemptPath);
			const attempt = await stat(attemptPath);
			attempts.push({ path: attemptPath, size: attempt.size });
			if (attempt.size <= 1_048_576) break;
		}
		attempts.sort((left, right) => left.size - right.size);
		selectedOptimizedPath = attempts[0].path;
	}

	const optimized = await stat(selectedOptimizedPath);
	const outputMetadata = await sharp(selectedOptimizedPath, { animated: row.mime_type === "image/gif", limitInputPixels: false }).metadata();
	const useOptimized = optimized.size < original.size;
	const selectedPath = useOptimized ? selectedOptimizedPath : backupPath;
	const selectedSize = useOptimized ? optimized.size : original.size;
	const selectedMetadata = useOptimized ? outputMetadata : metadata;
	const digest = createHash("sha256").update(await readFile(selectedPath)).digest("hex");

	if (apply && useOptimized) {
		wrangler([
			"r2", "object", "put", `${bucket}/${row.storage_key}`,
			"--remote", "--file", selectedPath,
			"--content-type", row.mime_type,
			"--cache-control", "public, max-age=31536000, immutable",
		]);
	}

	results.push({
		id: row.id,
		filename: row.filename,
		storageKey: row.storage_key,
		mimeType: row.mime_type,
		originalSize: original.size,
		optimizedSize: selectedSize,
		savedBytes: original.size - selectedSize,
		width: selectedMetadata.width ?? row.width,
		height: selectedMetadata.height ?? row.height,
		contentHash: digest,
		uploaded: apply && useOptimized,
		backupPath,
	});
	console.log(`[${position + 1}/${candidates.length}] ${row.filename}: ${original.size} -> ${selectedSize}${apply && useOptimized ? " uploaded" : ""}`);
}

const mergedResults = previous
	? previous.items.map((item) => results.find((result) => result.id === item.id) ?? item)
	: results;
const updates = mergedResults.filter((result) => result.uploaded);
const statements = ["-- Vinh Quang Part IV optimized R2 media metadata"];
for (let offset = 0; offset < updates.length; offset += 100) {
	const batch = updates.slice(offset, offset + 100);
	statements.push(`UPDATE media SET
		size = CASE id ${batch.map((item) => `WHEN ${sql(item.id)} THEN ${item.optimizedSize}`).join(" ")} ELSE size END,
		width = CASE id ${batch.map((item) => `WHEN ${sql(item.id)} THEN ${item.width}`).join(" ")} ELSE width END,
		height = CASE id ${batch.map((item) => `WHEN ${sql(item.id)} THEN ${item.height}`).join(" ")} ELSE height END,
		content_hash = CASE id ${batch.map((item) => `WHEN ${sql(item.id)} THEN ${sql(item.contentHash)}`).join(" ")} ELSE content_hash END
	WHERE id IN (${batch.map((item) => sql(item.id)).join(", ")});`);
}

await writeFile(outputPath, `${JSON.stringify({
	generatedAt: new Date().toISOString(),
	apply,
	secondPass,
	processedThisPass: candidates.length,
	candidates: mergedResults.length,
	uploaded: updates.length,
	originalBytes: mergedResults.reduce((total, item) => total + item.originalSize, 0),
	optimizedBytes: mergedResults.reduce((total, item) => total + item.optimizedSize, 0),
	items: mergedResults,
}, null, 2)}\n`, "utf8");
await writeFile(sqlPath, `${statements.join("\n\n")}\n`, "utf8");

console.log(JSON.stringify({
	apply,
	secondPass,
	processedThisPass: candidates.length,
	candidates: mergedResults.length,
	uploaded: updates.length,
	originalBytes: mergedResults.reduce((total, item) => total + item.originalSize, 0),
	optimizedBytes: mergedResults.reduce((total, item) => total + item.optimizedSize, 0),
	outputPath,
	sqlPath,
}, null, 2));
