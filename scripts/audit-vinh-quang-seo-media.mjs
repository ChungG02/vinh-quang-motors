import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const seed = JSON.parse(await readFile(resolve(root, process.argv[2] ?? "seed/seed.json"), "utf8"));
const ledger = JSON.parse(await readFile(resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-iv-changes.json"), "utf8"));
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const pagesCollection = seed.collections.find((collection) => collection.slug === "pages");
const roleField = pagesCollection?.fields.find((field) => field.slug === "content_role");
check(Boolean(roleField), "Pages.content_role is missing");
check(roleField?.required === true, "Pages.content_role must be required");
for (const page of seed.content.pages) {
	check(typeof page.data.content_role === "string" && page.data.content_role.length > 0, `Missing role: pages/${page.slug}`);
}

for (const slug of ledger.draftAttachmentPages) {
	const page = seed.content.pages.find((entry) => entry.slug === slug);
	check(page?.status === "draft", `Attachment Page must be draft: ${slug}`);
	check(page?.data.content_role === "attachment_redirect", `Attachment Page role mismatch: ${slug}`);
}
const xpander = seed.content.pages.find((entry) => entry.slug === "bang-ma-chan-doan-mitsubishi-xpander");
check(xpander?.status === "published", "Xpander technical reference must remain published");
check(xpander?.data.content_role === "technical_reference", "Xpander Page role must be technical_reference");
check(xpander?.data.content?.some((block) => block?._type === "table"), "Xpander technical reference must contain a structured table");
const absProduct = seed.content.products.find((entry) => entry.slug === "11818");
check(Boolean(absProduct), "ABS attachment must resolve to Product /products/11818");
const about = seed.content.pages.find((entry) => entry.slug === "gioi-thieu");
const aboutText = JSON.stringify(about?.data.content ?? []);
check(aboutText.includes("IMG_20190530_0001-1-e1559226384372.jpg"), "Certificate image must remain in About content");

const redirectsBySource = new Map();
for (const redirect of seed.redirects) {
	check(!redirectsBySource.has(redirect.source), `Duplicate redirect source: ${redirect.source}`);
	redirectsBySource.set(redirect.source, redirect);
	check([301, 308].includes(redirect.type), `Non-permanent redirect: ${redirect.source}`);
	check(redirect.source !== redirect.destination, `Self redirect: ${redirect.source}`);
	check(!["/", "/pages/trang-chu"].includes(redirect.destination), `Redirect to homepage is not allowed: ${redirect.source}`);
}
for (const expected of ledger.requiredRedirects) {
	const actual = redirectsBySource.get(expected.source);
	check(actual?.destination === expected.destination, `Missing attachment redirect: ${expected.source}`);
}
for (const source of redirectsBySource.keys()) {
	const visited = new Set();
	let cursor = source;
	while (redirectsBySource.has(cursor)) {
		check(!visited.has(cursor), `Redirect loop starts at ${source}`);
		if (visited.has(cursor)) break;
		visited.add(cursor);
		cursor = redirectsBySource.get(cursor).destination;
	}
	check(visited.size <= 1, `Redirect chain starts at ${source}`);
}

const expectedSeoCount = ["pages", "posts", "products"]
	.flatMap((collection) => seed.content[collection].filter((entry) => entry.status === "published"))
	.length;
check(ledger.seoEntries.length === expectedSeoCount, `SEO ledger count ${ledger.seoEntries.length} != ${expectedSeoCount}`);
for (const entry of ledger.seoEntries) {
	check(entry.title.length > 0 && entry.title.length <= 60, `Invalid SEO title: ${entry.collection}/${entry.slug}`);
	check(entry.description.length >= 30 && entry.description.length <= 155, `Invalid SEO description: ${entry.collection}/${entry.slug}`);
	check(!/^vinh quang auto$/iu.test(entry.description), `Placeholder SEO description: ${entry.collection}/${entry.slug}`);
}

let mediaReferences = 0;
let missingAlt = 0;
let genericAlt = 0;
let aiProductReferences = 0;
function inspectMedia(value, collection) {
	if (Array.isArray(value)) return value.forEach((item) => inspectMedia(item, collection));
	if (!value || typeof value !== "object") return;
	if (value._type === "image" && value.asset && typeof value.asset === "object") {
		mediaReferences += 1;
		const alt = String(value.alt ?? "").trim();
		const filename = String(value.asset.filename ?? value.asset.url?.split("/").at(-1) ?? "");
		if (!alt) missingAlt += 1;
		if (/^ảnh đi kèm bài viết\s*:/iu.test(alt) || alt.toLocaleLowerCase("vi") === filename.replace(/\.[a-z0-9]+$/iu, "").toLocaleLowerCase("vi")) genericAlt += 1;
		if (collection === "products" && /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${alt} ${filename}`)) aiProductReferences += 1;
	}
	if (value.$media) {
		mediaReferences += 1;
		const alt = String(value.$media.alt ?? "").trim();
		const filename = String(value.$media.filename ?? value.$media.url?.split("/").at(-1) ?? "");
		if (!alt) missingAlt += 1;
		if (/^ảnh đi kèm bài viết\s*:/iu.test(alt) || alt.toLocaleLowerCase("vi") === filename.replace(/\.[a-z0-9]+$/iu, "").toLocaleLowerCase("vi")) genericAlt += 1;
		if (collection === "products" && /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${alt} ${filename}`)) aiProductReferences += 1;
		return;
	}
	Object.values(value).forEach((nested) => inspectMedia(nested, collection));
}
for (const [collection, entries] of Object.entries(seed.content)) {
	for (const entry of entries) inspectMedia(entry.data, collection);
}
check(missingAlt === 0, `Missing media alt: ${missingAlt}`);
check(genericAlt === 0, `Generic media alt: ${genericAlt}`);
check(aiProductReferences === 0, `AI media attached to Products: ${aiProductReferences}`);

let postH1 = 0;
for (const post of seed.content.posts) {
	postH1 += (post.data.content ?? []).filter((block) => block?._type === "block" && block.style === "h1").length;
}
check(postH1 === 0, `Post Portable Text contains ${postH1} H1 blocks`);

if (failures.length) {
	console.error(JSON.stringify({ ok: false, failures }, null, 2));
	process.exitCode = 1;
} else {
	console.log(JSON.stringify({
		ok: true,
		pages: seed.content.pages.length,
		redirects: seed.redirects.length,
		seoEntries: ledger.seoEntries.length,
		mediaReferences,
		missingAlt,
		genericAlt,
		aiProductReferences,
		postH1,
	}, null, 2));
}
