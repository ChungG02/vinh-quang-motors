import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = (process.argv[2] ?? "https://vinhquang.chungg02.workers.dev").replace(/\/$/u, "");
const root = process.cwd();
const seed = JSON.parse(await readFile(resolve(root, "seed/seed.json"), "utf8"));
const failures = [];
const checks = [];
const check = (condition, message) => {
	checks.push({ ok: Boolean(condition), message });
	if (!condition) failures.push(message);
};
const normalizedPath = (value) => {
	const path = new URL(value, baseUrl).pathname;
	return path === "/" ? path : path.replace(/\/$/u, "");
};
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

const legacyRedirects = [
	["/gioi-thieu/", "/pages/gioi-thieu"],
	["/lien-he/", "/pages/lien-he"],
	["/dat-lich-bao-duong-sua-chua/", "/pages/dat-lich-bao-duong-sua-chua"],
	["/quy-trinh-ky-thuat/", "/pages/quy-trinh-ky-thuat"],
	["/cuu-ho-giao-thong/", "/pages/cuu-ho-giao-thong"],
	["/phu-tung-chinh-hieu/", "/pages/phu-tung-chinh-hieu"],
	["/19012/hop-so-camry-bi-loi/", "/posts/hop-so-camry-bi-loi"],
	["/pages/cum-bom-abs-outlander-sport", "/products/11818"],
	["/pages/giay-chung-nhan-116", "/pages/gioi-thieu"],
];

for (const [source, destination] of legacyRedirects) {
	const response = await fetch(`${baseUrl}${source}`, { redirect: "manual" });
	const location = response.headers.get("location");
	check([301, 308].includes(response.status), `${source} must return a permanent redirect, received ${response.status}`);
	check(Boolean(location) && normalizedPath(location) === destination, `${source} must redirect directly to ${destination}, received ${location}`);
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
	const path = `/${collection}/${slug}`;
	const response = await fetch(`${baseUrl}${path}`);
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
	check(Boolean(canonical) && normalizedPath(canonical) === path, `${path} canonical must be self-referential, received ${canonical}`);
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
	const response = await fetch(`${baseUrl}/posts/${aiPostSlug}`);
	const html = await response.text();
	check(response.status === 200, `AI sample /posts/${aiPostSlug} must return 200`);
	check(html.includes("Ảnh minh họa AI, không dùng để xác định hư hỏng thực tế."), `AI sample /posts/${aiPostSlug} must render the disclosure`);
}

const [sitemap, robots] = await Promise.all([fetch(`${baseUrl}/sitemap.xml`), fetch(`${baseUrl}/robots.txt`)]);
const [sitemapText, robotsText] = await Promise.all([sitemap.text(), robots.text()]);
const postsSitemap = await fetch(`${baseUrl}/sitemap-posts.xml`);
const postsSitemapText = await postsSitemap.text();
check(sitemap.status === 200 && /<(?:urlset|sitemapindex)\b/iu.test(sitemapText), "sitemap.xml must return a valid sitemap or sitemap index");
check(postsSitemap.status === 200 && /<urlset\b/iu.test(postsSitemapText), "sitemap-posts.xml must return a valid URL set");
check(robots.status === 200 && /sitemap:/iu.test(robotsText), "robots.txt must return 200 and declare the sitemap");
check(postsSitemapText.includes(`${baseUrl}/posts/loi-c1237-c13aa-c13b4`), "Post sitemap must contain the reported Post URL");
check(!postsSitemapText.includes(`${baseUrl}/19012/hop-so-camry-bi-loi`), "Post sitemap must not expose the legacy Post URL");

const result = { baseUrl, status: failures.length ? "FAIL" : "PASS", checks: checks.length, failures };
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
