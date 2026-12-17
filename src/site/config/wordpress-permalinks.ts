/** WordPress permalink index. Pure, usable from Astro and the Cloudflare Worker. */
import rows from "./wordpress-permalinks.json";
import aliases from "./wordpress-redirect-aliases.json";

export type LegacyCollection = "pages" | "posts" | "products";
export interface WordPressPermalink {
  collection: LegacyCollection;
  slug: string;
  wordpressId: string;
  publicPath: string;
  internalPath: string;
}
const LEGACY_HOSTS = new Set(["vinhquangmotors.com.vn", "www.vinhquangmotors.com.vn"]);
const byPublicPath = new Map<string, WordPressPermalink>();
const byInternalPath = new Map<string, WordPressPermalink>();
const byAlias = new Map<string, WordPressPermalink>();

/** Normalize URL encoding for lookup only; preserve the exact source spelling in public links. */
export function pathnameKey(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//") || /[?#\\]/u.test(value)) return "";
  try {
    // URL serializes raw Unicode without decoding encoded delimiters such as %2F.
    return (new URL(value, "https://local.invalid").pathname.replace(/\/+$/u, "") || "/")
      .replace(/%[0-9a-f]{2}/giu, (part) => part.toUpperCase());
  } catch {
    return "";
  }
}

export function cmsDetailPath(collection: LegacyCollection, slug: string): string {
  return `/${collection}/${encodeURIComponent(slug)}`;
}

for (const [collection, slug, wordpressId, publicPath] of rows) {
  if (collection !== "pages" && collection !== "posts" && collection !== "products") {
    throw new Error(`Unsupported WordPress collection: ${collection}`);
  }
  const internalPath = cmsDetailPath(collection, slug);
  const publicKey = pathnameKey(publicPath);
  const internalKey = pathnameKey(internalPath);
  if (!publicKey || publicKey === "/" || !internalKey || byPublicPath.has(publicKey) || byInternalPath.has(internalKey)) {
    throw new Error(`Duplicate or invalid WordPress permalink: ${publicPath}`);
  }
  const entry: WordPressPermalink = { collection, slug, wordpressId, publicPath, internalPath };
  byPublicPath.set(publicKey, entry);
  byInternalPath.set(internalKey, entry);
}
for (const [source, destination] of aliases) {
  const sourceKey = pathnameKey(source);
  const target = byInternalPath.get(pathnameKey(destination));
  if (!sourceKey || !target || byPublicPath.has(sourceKey) || byInternalPath.has(sourceKey) || byAlias.has(sourceKey)) {
    throw new Error(`Invalid WordPress redirect alias: ${source}`);
  }
  byAlias.set(sourceKey, target);
}

export function findWordPressPermalink(path: string): WordPressPermalink | undefined {
  return byPublicPath.get(pathnameKey(path));
}
export function findCmsPermalink(path: string): WordPressPermalink | undefined {
  const key = pathnameKey(path);
  return byInternalPath.get(key) ?? byAlias.get(key);
}
export function legacyPathForEntry(collection: LegacyCollection, slug: string): string | undefined {
  return byInternalPath.get(pathnameKey(cmsDetailPath(collection, slug)))?.publicPath;
}
/** Return the canonical public path only for an explicitly mapped URL. */
export function mappedPublicPath(path: string): string | undefined {
  return (findWordPressPermalink(path) ?? findCmsPermalink(path))?.publicPath;
}

/** Rewrite an existing known href; never send users to the legacy host or guess an unknown route. */
export function mappedPublicHref(href: string, siteOrigins: readonly string[] = []): string | undefined {
  if (!href || href.startsWith("#") || href.startsWith("?") || /[\\\u0000-\u001f]/u.test(href)) return undefined;
  let url: URL;
  try {
    if (href.startsWith("/") && !href.startsWith("//")) {
      url = new URL(href, "https://local.invalid");
    } else if (/^https?:\/\//iu.test(href) || href.startsWith("//")) {
      url = new URL(href, "https://local.invalid");
      if (url.username || url.password || (!LEGACY_HOSTS.has(url.hostname.toLowerCase()) && !siteOrigins.includes(url.origin))) return undefined;
    } else {
      return undefined;
    }
  } catch {
    return undefined;
  }
  // Preview and edit are internal CMS workflows, not canonical public links.
  if (url.searchParams.has("_preview") || url.searchParams.has("_edit")) return undefined;
  const mapped = mappedPublicPath(url.pathname);
  return mapped ? `${mapped}${url.search}${url.hash}` : undefined;
}
