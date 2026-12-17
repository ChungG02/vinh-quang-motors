import { getRelativeLocaleUrl } from "astro:i18n";
import { DEFAULT_SITE_LOCALE, SITE_LOCALES, type SiteLocale } from "./locale";
import { legacyPathForEntry, mappedPublicHref } from "./wordpress-permalinks";

/** Central URL policy. WordPress permalinks are canonical for the original VI entries. */
export type RoutableCollection = "posts" | "pages" | "products";
export type RoutableTaxonomy = "category" | "tag" | "type";
export type ListableCollection = "posts" | "products";

const COLLECTION_BASE: Record<RoutableCollection, string> = {
  posts: "/posts",
  pages: "/pages",
  products: "/products",
};

const COLLECTION_INDEX: Record<ListableCollection, string> = {
  posts: "/posts",
  products: "/products",
};

const TAXONOMY_BASE: Record<RoutableTaxonomy, string> = {
  category: "/category",
  tag: "/tag",
  type: "/type",
};

const STRUCTURAL_PUBLIC_PATHS = new Set(["/", "/posts", "/products", "/search"]);
export function isStructuralPublicPath(path: string): boolean {
  return STRUCTURAL_PUBLIC_PATHS.has(path);
}

export interface RoutableEntry {
  id: string;
  data: { slug?: string | null };
}
export interface RoutableTerm {
  slug: string;
  label: string;
}
export interface TermLink {
  label: string;
  href: string;
}

export function isRoutableCollection(value: string): value is RoutableCollection {
  return Object.prototype.hasOwnProperty.call(COLLECTION_BASE, value);
}

/** EmDash loader exposes its route identifier in entry.id (possibly locale-prefixed). */
export function entrySlug(entry: RoutableEntry): string {
  return entry.id.split("/").filter(Boolean).at(-1) || entry.id;
}

export function localizePath(path: string, locale: SiteLocale = DEFAULT_SITE_LOCALE): string {
  const normalizedPath = path.replace(/^\/+/, "");
  return getRelativeLocaleUrl(locale, normalizedPath);
}
export function homeHref(locale: SiteLocale = DEFAULT_SITE_LOCALE): string {
  return getRelativeLocaleUrl(locale, "");
}

export function entryHref(
  collection: RoutableCollection,
  entry: RoutableEntry,
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
  return translationHref(collection, entrySlug(entry), locale);
}

/** Use the exact legacy path, including its ID and trailing slash, only in VI. */
export function translationHref(
  collection: RoutableCollection,
  slug: string,
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
  if (locale === "vi" && locale === DEFAULT_SITE_LOCALE) {
    const legacy = legacyPathForEntry(collection, slug);
    if (legacy) return legacy;
  }
  return localizePath(`${COLLECTION_BASE[collection]}/${encodeURIComponent(slug)}`, locale);
}

export function collectionIndexHref(
  collection: ListableCollection,
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
  return localizePath(COLLECTION_INDEX[collection], locale);
}

export function termHref(
  taxonomy: RoutableTaxonomy,
  term: Pick<RoutableTerm, "slug">,
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
  return localizePath(`${TAXONOMY_BASE[taxonomy]}/${encodeURIComponent(term.slug)}`, locale);
}
export function toTermLinks(
  taxonomy: RoutableTaxonomy,
  terms: readonly RoutableTerm[],
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): TermLink[] {
  return terms.map((term) => ({ label: term.label, href: termHref(taxonomy, term, locale) }));
}

/** Preserve external/unmapped URLs, internal APIs and explicit locale routes. */
export function localizePublicHref(href: string, locale: SiteLocale = DEFAULT_SITE_LOCALE): string {
  if (locale === "vi" && locale === DEFAULT_SITE_LOCALE) {
    const mapped = mappedPublicHref(href);
    if (mapped) return mapped;
  }
  if (!href || href.startsWith("#") || href.startsWith("?")) return href;
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith("//")) return href;
  if (!href.startsWith("/") || href.startsWith("/_emdash/")) return href;
  const match = href.match(/^([^?#]*)([?#].*)?$/);
  const pathname = match?.[1] || href;
  const suffix = match?.[2] || "";
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  if (firstSegment && (SITE_LOCALES as readonly string[]).includes(firstSegment)) return href;
  return `${localizePath(pathname, locale)}${suffix}`;
}

export function searchResultHref(
  result: { collection?: string | null; slug?: string | null; id: string },
  locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string | null {
  if (!result.collection || !isRoutableCollection(result.collection) || !result.slug) return null;
  return translationHref(result.collection, result.slug, locale);
}

/** LiveSearch can only interpolate :slug; the Worker resolves those compatibility links. */
export function liveSearchRouteMapFor(locale: SiteLocale = DEFAULT_SITE_LOCALE): Record<RoutableCollection, string> {
  return {
    posts: localizePath(`${COLLECTION_BASE.posts}/:slug`, locale),
    pages: localizePath(`${COLLECTION_BASE.pages}/:slug`, locale),
    products: localizePath(`${COLLECTION_BASE.products}/:slug`, locale),
  };
}
export function absoluteUrl(path: string, siteUrl: string | URL): string {
  return new URL(path, siteUrl).toString();
}
