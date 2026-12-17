import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = (process.argv[2] ?? "https://vinhquang.chungg02.workers.dev").replace(/\/$/u, "");
const root = process.cwd();
const seed = JSON.parse(await readFile(resolve(root, "seed/seed.json"), "utf8"));
const permalinks = JSON.parse(await readFile(resolve(root, "src/site/config/wordpress-permalinks.json"), "utf8"));
const pathFor = (collection, slug) => {
	const row = permalinks.find(([c, s]) => c === collection && s === slug);
	if (!row) throw new Error(`Missing WordPress permalink: ${collection}/${slug}`);
	return row[3];
};
const failures = [];
const checks = [];
const check = (condition, message) => {
	checks.push({ ok: Boolean(condition), message });
	if (!condition) failures.push(message);
};
const normalizedPath = (value) => new URL(value, baseUrl).pathname.replace(/%[0-9a-f]{2}/giu, (s) => s.toUpperCase());
const cleanText = (value) => String(value ?? "")
	.replace(/<[^>]+>/gu, " ")
	.replace(/&amp;/gu, "&")
	.replace(/&quot;/gu, '"')
	.replace(/&#39;|&apos;/gu, "'")
	.replace(/&lt;/gu, "<")
	.replace(/&gt;/gu, ">")
	.replace(/\s+/gu, " ")
	.trim();
const attribute = (tag, name) => String(tag ?? "").match(new RegExp(`\\b${name}=["']([^"']*)["']`, "iu"))?.[1] ?? "";

// WordPress URLs are now canonical; compatibility redirects point TO them.
const legacyRedirects = [
	["/pages/gioi-thieu", pathFor("pages", "gioi-thieu")],
	["/pages/lien-he", pathFor("pages", "lien-he")],
	["/pages/dat-lich-bao-duong-sua-chua", pathFor("pages", "dat-lich-bao-duong-sua-chua")],
	["/pages/quy-trinh-ky-thuat", pathFor("pages", "quy-trinh-ky-thuat")],
	["/pages/cuu-ho-giao-thong", pathFor("pages", "cuu-ho-giao-thong")],
	["/pages/phu-tung-chinh-hieu", pathFor("pages", "phu-tung-chinh-hieu")],
	["/posts/hop-so-camry-bi-loi", pathFor("posts", "hop-so-camry-bi-loi")],
	["/pages/cum-bom-abs-outlander-sport", pathFor("products", "11818")],
	["/pages/giay-chung-nhan-116", pathFor("pages", "gioi-thieu")],
];

for (const [source, destination] of legacyRedirects) {
	const response = await fetch(`${baseUrl}${source}`, { redirect: "manual" });
	const location = response.headers.get("location");
	check([301, 308].includes(response.status), `${source} must return a permanent redirect, received ${response.status}`);
	check(Boolean(location) && normalizedPath(location) === normalizedPath(destination) && new URL(location, baseUrl).origin === new URL(baseUrl).origin, `${source} must redirect directly to ${destination}, received ${location}`);
	if (location) {
		const finalResponse = await fetch(new URL(location, baseUrl), { redirect: "manual" });
		check(finalResponse.status === 200, `${source} redirect destination must return 200, received ${finalResponse.status}`);
	}
}

const samples = [
	["pages", "gioi-thieu"],
	["posts", "loi-c1237-c13aa-c13b4"],
	["products", "11818"],
];
for (const [collection, slug] of samples) {
	const entry = seed.content[collection].find((item) => item.slug === slug);
	const path = pathFor(collection, slug);
	const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
	const html = await response.text();
	check(response.status === 200, `${path} must return 200, received ${response.status}`);
	const title = cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1]);
	const metaTags = [...html.matchAll(/<meta\b[^>]*>/giu)].map((match) => match[0]);
	const linkTags = [...html.matchAll(/<link\b[^>]*>/giu)].map((match) => match[0]);
	const descriptionTag = metaTags.find((tag) => attribute(tag, "name").toLowerCase() === "description");
	const ogTitleTag = metaTags.find((tag) => attribute(tag, "property").toLowerCase() === "og:title");
	const robotsTag = metaTags.find((tag) => attribute(tag, "name").toLowerCase() === "robots");
	const canonicalTag = linkTags.find((tag) => attribute(tag, "rel").toLowerCase() === "canonical");
	const description = cleanText(attribute(descriptionTag, "content"));
	const canonical = attribute(canonicalTag, "href");
	const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)].map((match) => cleanText(match[1]));
	check(title.length > 0 && title.length <= 120, `${path} must render a bounded document title`);
	check(description.length >= 30 && description.length <= 155, `${path} must render a 30-155 character description`);
	check(Boolean(ogTitleTag) && cleanText(attribute(ogTitleTag, "content")).length > 0, `${path} must render og:title`);
	check(Boolean(canonical) && normalizedPath(canonical) === normalizedPath(path) && new URL(canonical, baseUrl).origin === new URL(baseUrl).origin, `${path} canonical must be self-referential, received ${canonical}`);
	check(!/noindex/iu.test(attribute(robotsTag, "content")), `${path} must remain indexable`);
	check(h1.length === 1, `${path} must render exactly one H1, received ${h1.length}`);
	if (collection === "posts") check(h1[0] === cleanText(entry?.data?.title), `${path} H1 must be the article title, received ${h1[0]}`);
	const imageTags = [...html.matchAll(/<img\b[^>]*>/giu)].map((match) => match[0]);
	check(!imageTags.some((tag) => /^ảnh đi kèm bài viết\s*:/iu.test(attribute(tag, "alt"))), `${path} must not render a generic image alt`);
	if (collection === "posts") check(/<img\b[^>]*fetchpriority=["']high["'][^>]*>/iu.test(html), `${path} featured image must be prioritized`);
}

const aiPostSlug = seed.content.posts.find((entry) => /ảnh minh họa ai|ai illustration|vq-ai/iu.test(JSON.stringify(entry.data.featured_image ?? "")))?.slug;
check(Boolean(aiPostSlug), "Seed must contain an AI-disclosed Post sample");
if (aiPostSlug) {
	const path = pathFor("posts", aiPostSlug);
	const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
	const html = await response.text();
	check(response.status === 200, `AI sample ${path} must return 200`);
	check(html.includes("Ảnh minh họa AI, không dùng để xác định hư hỏng thực tế."), `AI sample ${path} must render the disclosure`);
}

const [sitemap, robots] = await Promise.all([fetch(`${baseUrl}/sitemap.xml`), fetch(`${baseUrl}/robots.txt`)]);
const [sitemapText, robotsText] = await Promise.all([sitemap.text(), robots.text()]);
check(sitemap.status === 200 && /<(?:urlset|sitemapindex)\b/iu.test(sitemapText), "sitemap.xml must return a valid sitemap or sitemap index");
const postSitemapUrls = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/gu)]
	.map((match) => new URL(match[1], baseUrl))
	.filter((url) => url.origin === new URL(baseUrl).origin && /^\/sitemap-posts(?:-\d+)?\.xml$/u.test(url.pathname));
check(postSitemapUrls.length > 0, "Sitemap index must advertise the Post sitemaps");
let postsSitemapText = "";
for (const url of postSitemapUrls) {
	const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
	const xml = await response.text();
	check(response.status === 200 && /<urlset\b/iu.test(xml), `${url.pathname} must return a valid URL set`);
	postsSitemapText += xml;
}
check(robots.status === 200 && /sitemap:/iu.test(robotsText), "robots.txt must return 200 and declare the sitemap");
check(postsSitemapText.includes(`${baseUrl}${pathFor("posts", "loi-c1237-c13aa-c13b4")}`), "Post sitemap must contain the original WordPress Post URL");
check(postsSitemapText.includes(`${baseUrl}${pathFor("posts", "hop-so-camry-bi-loi")}`), "Post sitemap must contain the original Camry Post URL");
check(!postsSitemapText.includes(`${baseUrl}/posts/hop-so-camry-bi-loi`), "Post sitemap must not expose the CMS compatibility URL");

const result = { baseUrl, status: failures.length ? "FAIL" : "PASS", checks: checks.length, failures };
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
