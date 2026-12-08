import { readFile, readdir, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const SEED_PATH = resolve(ROOT, "seed/seed.json");
const LEDGER_PATH = resolve(ROOT, ".tmp-vinh-quang-wordpress-reconciliation.json");
const WORDPRESS_API = "https://vinhquangmotors.com.vn/wp-json/wp/v2";
const WRITE = process.argv.includes("--write");
const CHECK_MEDIA = process.argv.includes("--check-media");

// These live WordPress rows have reused or spam/casino slugs and are not a
// trustworthy source for a production migration. They remain visible in the
// reconciliation ledger instead of being silently discarded.
const EXCLUDED_SOURCE_POSTS = new Map([
	[19482, "Reused Polish casino slug; title/content identity is inconsistent"],
	[19378, "Reused unrelated English slug; title/content identity is inconsistent"],
	[19447, "Casino/spam slug"],
	[19327, "Casino/spam slug"],
	[19411, "Casino/spam slug"],
	[19431, "Casino/spam slug"],
	[19328, "Casino/spam slug"],
	[19330, "Casino/spam slug"],
]);

const CATEGORY_ALIASES = new Map([
	["tin-tuc", "tin-tuc-thi-truong"],
	["thong-tin-khuyen-mai", "su-kien-uu-dai"],
]);

async function getConverter() {
	const pnpmDir = resolve(ROOT, "node_modules/.pnpm");
	const packageDir = (await readdir(pnpmDir)).find((name) =>
		name.startsWith("@emdash-cms+gutenberg-to-portable-text@"),
	);
	if (!packageDir) throw new Error("Missing @emdash-cms/gutenberg-to-portable-text package");
	const modulePath = resolve(
		pnpmDir,
		packageDir,
		"node_modules/@emdash-cms/gutenberg-to-portable-text/dist/index.mjs",
	);
	return import(pathToFileURL(modulePath).href);
}

async function fetchJson(url) {
	const response = await fetch(url, {
		headers: { "user-agent": "VinhQuang-EmDash-Migration/1.0" },
	});
	if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`);
	return { response, value: await response.json() };
}

async function fetchAll(resource, fields) {
	const firstUrl = new URL(`${WORDPRESS_API}/${resource}`);
	firstUrl.searchParams.set("per_page", "100");
	firstUrl.searchParams.set("page", "1");
	firstUrl.searchParams.set("status", "publish");
	if (fields) firstUrl.searchParams.set("_fields", fields);
	const first = await fetchJson(firstUrl);
	const totalPages = Number(first.response.headers.get("x-wp-totalpages") ?? 1);
	const total = Number(first.response.headers.get("x-wp-total") ?? first.value.length);
	const rows = [...first.value];
	for (let page = 2; page <= totalPages; page += 1) {
		const url = new URL(firstUrl);
		url.searchParams.set("page", String(page));
		rows.push(...(await fetchJson(url)).value);
	}
	return { rows, total };
}

async function fetchIncluded(resource, ids, fields) {
	const rows = [];
	const uniqueIds = [...new Set(ids)].filter(Boolean);
	for (let offset = 0; offset < uniqueIds.length; offset += 100) {
		const url = new URL(`${WORDPRESS_API}/${resource}`);
		url.searchParams.set("per_page", "100");
		url.searchParams.set("include", uniqueIds.slice(offset, offset + 100).join(","));
		if (fields) url.searchParams.set("_fields", fields);
		rows.push(...(await fetchJson(url)).value);
	}
	return rows;
}

function mediaIdsFromHtml(html) {
	const ids = new Set();
	for (const match of html.matchAll(/\bwp-image-(\d+)\b/g)) ids.add(Number(match[1]));
	for (const match of html.matchAll(/<!--\s*wp:image\s+\{[^}]*"id"\s*:\s*(\d+)/g)) ids.add(Number(match[1]));
	return [...ids];
}

function mediaValue(url, filename, alt) {
	if (!url) return null;
	let inferred = filename;
	try {
		inferred ||= decodeURIComponent(basename(new URL(url).pathname));
	} catch {
		inferred ||= "wordpress-media";
	}
	return {
		$media: {
			url,
			filename: inferred || "wordpress-media",
			alt: alt || inferred || "Ảnh bài viết Vinh Quang",
		},
	};
}

function normalisePortableMedia(value, mediaByUrl) {
	if (Array.isArray(value)) return value.map((item) => normalisePortableMedia(item, mediaByUrl));
	if (!value || typeof value !== "object") return value;
	if (value._type === "image" && value.asset && !value.asset.$media) {
		const url = value.asset.url || (String(value.asset._ref ?? "").startsWith("http") ? value.asset._ref : "");
		const source = mediaByUrl.get(url);
		return {
			...value,
			asset: mediaValue(url, source?.filename, value.alt || source?.alt)?.$media
				? mediaValue(url, source?.filename, value.alt || source?.alt)
				: value.asset,
		};
	}
	return Object.fromEntries(
		Object.entries(value).map(([key, nested]) => [key, normalisePortableMedia(nested, mediaByUrl)]),
	);
}

function sourceDate(value) {
	return String(value ?? "").replace("T", " ").replace(/(?:Z|[+-]\d\d:\d\d)$/, "");
}

async function mapLimit(values, limit, mapper) {
	const results = new Array(values.length);
	let cursor = 0;
	async function worker() {
		while (cursor < values.length) {
			const index = cursor++;
			results[index] = await mapper(values[index], index);
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
	return results;
}

async function verifyMedia(urls) {
	const checks = await mapLimit(urls, 8, async (url) => {
		try {
			const response = await fetch(url, {
				headers: { "user-agent": "VinhQuang-EmDash-Migration/1.0", range: "bytes=0-4095" },
			});
			const type = response.headers.get("content-type") ?? "";
			return { url, ok: response.ok && type.startsWith("image/"), status: response.status, type };
		} catch (error) {
			return { url, ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	});
	return checks;
}

const seed = JSON.parse(await readFile(SEED_PATH, "utf8"));
const converter = await getConverter();
const source = await fetchAll(
	"posts",
	"id,date,modified,slug,status,link,title,excerpt,content,featured_media,categories,tags",
);
const localByLegacyId = new Map(
	[...seed.content.posts, ...seed.content.products]
		.filter((entry) => entry.data.legacy_wp_id)
		.map((entry) => [Number(entry.data.legacy_wp_id), entry]),
);
const sourceById = new Map(source.rows.map((post) => [post.id, post]));
const missingFromSeed = source.rows.filter((post) => !localByLegacyId.has(post.id));
const excluded = missingFromSeed.filter((post) => EXCLUDED_SOURCE_POSTS.has(post.id));
const importable = missingFromSeed.filter((post) => !EXCLUDED_SOURCE_POSTS.has(post.id));
const historicalOnly = [...localByLegacyId.keys()].filter((id) => !sourceById.has(id));

const categoryIds = importable.flatMap((post) => post.categories ?? []);
const tagIds = importable.flatMap((post) => post.tags ?? []);
const inlineMediaIds = importable.flatMap((post) => mediaIdsFromHtml(post.content?.rendered ?? ""));
const mediaIds = importable.flatMap((post) => [post.featured_media, ...mediaIdsFromHtml(post.content?.rendered ?? "")]);
const [categories, tags, media] = await Promise.all([
	fetchIncluded("categories", categoryIds, "id,slug,name"),
	fetchIncluded("tags", tagIds, "id,slug,name"),
	fetchIncluded("media", mediaIds, "id,slug,source_url,alt_text,media_details"),
]);
const categoryById = new Map(categories.map((term) => [term.id, term]));
const tagById = new Map(tags.map((term) => [term.id, term]));
const mediaById = new Map(media.map((item) => [item.id, item]));
const mediaByUrl = new Map(media.map((item) => [item.source_url, {
	filename: item.media_details?.file ? basename(item.media_details.file) : undefined,
	alt: item.alt_text,
}]));

const importedEntries = importable.map((post) => {
	const html = post.content?.rendered ?? "";
	const mediaMap = new Map(mediaIdsFromHtml(html).map((id) => [id, mediaById.get(id)?.source_url]).filter(([, url]) => url));
	const converted = html.includes("<!-- wp:")
		? converter.gutenbergToPortableText(html, { mediaMap })
		: converter.htmlToPortableText(html, { mediaMap });
	const featured = mediaById.get(post.featured_media);
	const categorySlugs = (post.categories ?? []).flatMap((id) => {
		const term = categoryById.get(id);
		if (!term) return [];
		return [CATEGORY_ALIASES.get(term.slug) ?? term.slug];
	});
	const tagSlugs = (post.tags ?? []).flatMap((id) => tagById.get(id)?.slug ?? []);
	return {
		id: `post-wp-${post.id}`,
		slug: post.slug,
		status: "published",
		data: {
			title: converter.extractText(post.title?.rendered ?? "").trim(),
			excerpt: converter.extractText(post.excerpt?.rendered ?? "").replace(/\s+/g, " ").trim(),
			content: normalisePortableMedia(converted, mediaByUrl),
			legacy_wp_id: String(post.id),
			legacy_url: post.link,
			legacy_published_at: sourceDate(post.date),
			...(featured?.source_url ? {
				featured_image: mediaValue(
					featured.source_url,
					featured.media_details?.file ? basename(featured.media_details.file) : undefined,
					featured.alt_text || converter.extractText(post.title?.rendered ?? "").trim(),
				),
			} : {}),
		},
		taxonomies: { category: categorySlugs, tag: tagSlugs },
	};
});

const categoryTaxonomy = seed.taxonomies.find((taxonomy) => taxonomy.name === "category");
const tagTaxonomy = seed.taxonomies.find((taxonomy) => taxonomy.name === "tag");
for (const term of categories) {
	const slug = CATEGORY_ALIASES.get(term.slug) ?? term.slug;
	if (!categoryTaxonomy.terms.some((existing) => existing.slug === slug)) {
		categoryTaxonomy.terms.push({ slug, label: converter.extractText(term.name) });
	}
}
for (const term of tags) {
	if (!tagTaxonomy.terms.some((existing) => existing.slug === term.slug)) {
		tagTaxonomy.terms.push({ slug: term.slug, label: converter.extractText(term.name) });
	}
}

if (WRITE && importedEntries.length > 0) {
	seed.content.posts.push(...importedEntries);
	seed.content.posts.sort((left, right) => {
		const dateCompare = String(left.data.legacy_published_at ?? "").localeCompare(String(right.data.legacy_published_at ?? ""));
		return dateCompare || left.slug.localeCompare(right.slug, "vi");
	});
	await writeFile(SEED_PATH, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
}

const importedMediaUrls = [...new Set(importedEntries.flatMap((entry) => {
	const urls = [];
	const visit = (value) => {
		if (Array.isArray(value)) return value.forEach(visit);
		if (!value || typeof value !== "object") return;
		if (value.$media?.url) urls.push(value.$media.url);
		Object.values(value).forEach(visit);
	};
	visit(entry.data);
	return urls;
}))];
const mediaChecks = CHECK_MEDIA ? await verifyMedia(importedMediaUrls) : [];

const ledger = {
	generatedAt: new Date().toISOString(),
	source: {
		api: WORDPRESS_API,
		publishedPosts: source.total,
	},
	seedBefore: {
		posts: seed.content.posts.length - (WRITE ? importedEntries.length : 0),
		products: seed.content.products.length,
		uniqueLegacyRows: localByLegacyId.size,
	},
	reconciliation: {
		missingFromSeed: missingFromSeed.length,
		importedValidPosts: importedEntries.length,
		excludedCompromisedPosts: excluded.map((post) => ({
			legacyWpId: post.id,
			slug: post.slug,
			reason: EXCLUDED_SOURCE_POSTS.get(post.id),
		})),
		historicalSeedRowsAbsentFromLiveSource: historicalOnly.length,
		historicalLegacyWpIds: historicalOnly.toSorted((a, b) => a - b),
		inlineMediaIds: [...new Set(inlineMediaIds)].length,
		mediaUrlsChecked: mediaChecks.length,
		mediaFailures: mediaChecks.filter((check) => !check.ok),
	},
	seedAfter: {
		posts: seed.content.posts.length,
		products: seed.content.products.length,
	},
	status: "PARTIAL",
	remainingGate: "A full historical WordPress WXR/database export is still required to prove deleted/private/draft history completeness.",
};
await writeFile(LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
console.log(JSON.stringify(ledger, null, 2));
