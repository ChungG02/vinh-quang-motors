import type { MiddlewareHandler } from "astro";

const MEDIA_PATH = "/_emdash/api/media/file/";

/** Permit EmDash's native cache logic, not a blanket rule on all SSR responses. */
export function isMediaCacheCandidate(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const url = new URL(request.url);
  if (url.pathname.startsWith(MEDIA_PATH)) {
    return url.pathname.length > MEDIA_PATH.length && !url.search;
  }
  if (url.pathname !== "/_image") return false;
  const href = url.searchParams.get("href");
  if (!href) return false;
  // Only the internal media URL, relative or same-origin absolute. Do not
  // cache external transforms or admin preview URLs via this policy.
  const relative = href.startsWith(MEDIA_PATH)
    ? href
    : href.startsWith(url.origin + MEDIA_PATH)
      ? href.slice(url.origin.length)
      : null;
  return (
    relative !== null &&
    relative.length > MEDIA_PATH.length &&
    !relative.includes("?") &&
    !relative.includes("#")
  );
}

export const onRequest: MiddlewareHandler = async (context, next) => {
  const candidate = isMediaCacheCandidate(context.request);
  if (!candidate && context.cache?.enabled) context.cache.set(false);
  const response = await next();
  // Layouts and route loaders may add cache hints during rendering. Opt out
  // again afterwards so enabling the provider does not enable HTML/API cache.
  if (!candidate && context.cache?.enabled) context.cache.set(false);
  // EmDash decides content type, partial responses, TTL, key normalization,
  // conditional requests and invalidation for the eligible media routes.
  return response;
};
