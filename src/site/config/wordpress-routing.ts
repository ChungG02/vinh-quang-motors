import { findCmsPermalink, findWordPressPermalink, mappedPublicHref } from "./wordpress-permalinks";

type Render<Cf> = (request: Request<unknown, Cf>) => Response | Promise<Response>;

function redirect(path: string): Response {
  return new Response(null, { status: 301, headers: { Location: path, "Cache-Control": "public, max-age=300" } });
}
function isSitemap(pathname: string): boolean {
  return /^\/sitemap(?:-[^/]+)?\.xml$/u.test(pathname);
}
function isPublicPage(pathname: string): boolean {
  return !/^\/(?:_|\.|api(?:\/|$)|cdn-cgi(?:\/|$))/u.test(pathname) && !/\.[a-z\d]{1,10}$/iu.test(pathname);
}
function siteOriginsFor(requestOrigin: string, configuredSiteUrl?: string): string[] {
  const origins = [requestOrigin];
  try {
    if (configuredSiteUrl) {
      const url = new URL(configuredSiteUrl);
      if ((url.protocol === "http:" || url.protocol === "https:") && !origins.includes(url.origin)) origins.push(url.origin);
    }
  } catch { /* Invalid site setting must not break routing. */ }
  return origins;
}
function xmlDecode(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos);/gu, (entity) => ({
    "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'",
  }[entity] ?? entity));
}
function xmlEncode(value: string): string {
  return value.replace(/[&<>"']/gu, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
  }[char] ?? char));
}

/** Keep the native EmDash sitemap index, publish/noindex filtering, lastmod and alternates. */
export function rewriteSitemapXml(xml: string, origins: readonly string[]): string {
  function rewriteUrl(encoded: string): string {
    const original = xmlDecode(encoded);
    const mapped = mappedPublicHref(original, origins);
    if (!mapped) return encoded;
    try {
      const source = new URL(original, origins[0]);
      const origin = origins.includes(source.origin) ? source.origin : origins[0];
      return xmlEncode(new URL(mapped, origin).href);
    } catch { return encoded; }
  }
  return xml
    .replace(/(<loc>)([^<]+)(<\/loc>)/gu, (_all, start: string, url: string, end: string) => start + rewriteUrl(url) + end)
    .replace(/(<xhtml:link\b[^>]*?\bhref=")([^"]+)(")/gu, (_all, start: string, url: string, end: string) => start + rewriteUrl(url) + end);
}

function responseWithBody(response: Response, body: BodyInit): Response {
  const headers = new Headers(response.headers);
  // The transformed body no longer has the origin entity's byte length or validators.
  for (const name of ["content-length", "content-encoding", "etag", "content-md5", "digest"]) headers.delete(name);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Runs outside Astro/EmDash, so existing WordPress→CMS redirects cannot win over
 * a canonical legacy request. No D1 writes, no bypass of the actual entry loader.
 */
export async function routeWordPressRequest<Cf extends CfProperties>(request: Request<unknown, Cf>, render: Render<Cf>, configuredSiteUrl?: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return render(request);
  const url = new URL(request.url);
  const sitemap = isSitemap(url.pathname);
  if (!sitemap && !isPublicPage(url.pathname)) return render(request);
  const preview = url.searchParams.has("_preview") || url.searchParams.has("_edit");
  const origins = siteOriginsFor(url.origin, configuredSiteUrl);
  const legacy = findWordPressPermalink(url.pathname);
  const cms = findCmsPermalink(url.pathname);

  if (cms && !preview) return redirect(cms.publicPath + url.search);
  // Normalize slash variants, but not percent-escape casing (Cloudflare may normalize it).
  if (legacy && !preview && url.pathname.endsWith("/") !== legacy.publicPath.endsWith("/")) {
    return redirect(legacy.publicPath + url.search);
  }
  let response: Response;
  if (legacy) {
    const internal = new URL(legacy.internalPath, url.origin);
    internal.search = url.search;
    // Workers copies request.cf, but the shared DOM constructor loses its type.
    const forwarded = new Request(internal, request) as Request<unknown, Cf>;
    response = await render(forwarded);
  } else {
    response = await render(request);
  }
  if (preview) return response;

  // Preserve unrelated native redirects; collapse redirects whose destination is a known migrated entry.
  const location = response.headers.get("location");
  if (location && [301, 302, 303, 307, 308].includes(response.status)) {
    const mapped = mappedPublicHref(location, origins);
    if (mapped) {
      const destination = new URL(mapped, url.origin);
      // A stale conflicting CMS redirect must never cause a loop.
      if (destination.pathname.replace(/%[0-9a-f]{2}/giu, x => x.toUpperCase()) === url.pathname.replace(/%[0-9a-f]{2}/giu, x => x.toUpperCase()) && destination.search === url.search) {
        console.error("[wordpress-routing] Conflicting CMS redirect for mapped entry", url.pathname);
        return new Response("Conflicting URL redirect configuration", { status: 500, headers: { "Cache-Control": "no-store" } });
      }
      const headers = new Headers(response.headers);
      headers.set("Location", mapped);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
    return response;
  }
  if (response.status !== 200 || request.method === "HEAD") return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (sitemap && /xml/iu.test(contentType)) {
    const xml = await response.text();
    return responseWithBody(response, rewriteSitemapXml(xml, origins));
  }
  if (!sitemap && /text\/html/iu.test(contentType) && typeof HTMLRewriter !== "undefined") {
    // Covers CMS rich text / widget anchors and compatibility links that don't use entryHref.
    // HTMLRewriter is native to workerd (dev + production); HTML remains streamed.
    const rewriter = new HTMLRewriter().on("a[href]", {
      element(element) {
        const href = element.getAttribute("href");
        if (!href) return;
        const mapped = mappedPublicHref(href, origins);
        if (mapped && mapped !== href) element.setAttribute("href", mapped);
      },
    });
    if (legacy) {
      const canonical = new URL(legacy.publicPath, url.origin).href;
      rewriter.on('link[rel="canonical"]', { element(element) { element.setAttribute("href", canonical); } });
      rewriter.on('meta[property="og:url"]', { element(element) { element.setAttribute("content", canonical); } });
    }
    return rewriter.transform(response);
  }
  return response;
}
