import assert from "node:assert/strict";
import { createHash } from "node:crypto";

if (process.argv.includes("--self-test")) {
  const { isMediaCacheCandidate, onRequest } =
    await import("../src/middleware.ts");
  const origin = "https://vinhquang.example";
  const raw = "/_emdash/api/media/file/demo.webp";
  const resize = (href) =>
    "/_image?" + new URLSearchParams({ href, w: "320", f: "webp" });
  const cases = [
    [raw, "GET", true],
    [raw, "HEAD", true],
    [raw, "POST", false],
    [raw + "?_emdash_media=1", "GET", false],
    ["/_emdash/api/media/file/", "GET", false],
    [resize(raw), "GET", true],
    [resize(origin + raw), "GET", true],
    [resize("https://foreign.example" + raw), "GET", false],
    [resize(raw + "?_emdash_media=1"), "GET", false],
    [resize(raw + "#fragment"), "GET", false],
    ["/_image?w=320", "GET", false],
    ["/", "GET", false],
    ["/posts/example", "GET", false],
    ["/products/example", "GET", false],
    ["/search?q=car", "GET", false],
    ["/_emdash/admin", "GET", false],
    ["/api/chatbot/ask", "POST", false],
    ["/api/internal/chatbot/sync", "GET", false],
    ["/api/vinh-quang/requests", "POST", false],
  ];
  for (const [path, method, expected] of cases) {
    const request = new Request(origin + path, { method });
    assert.equal(isMediaCacheCandidate(request), expected, `${method} ${path}`);
    const calls = [];
    const response = new Response("fixture");
    const result = await onRequest(
      { request, cache: { enabled: true, set: (value) => calls.push(value) } },
      async () => response,
    );
    assert.equal(result, response);
    assert.deepEqual(calls, expected ? [] : [false, false]);
  }
  console.log(
    `PASS ${cases.length}/${cases.length} middleware policy fixtures. No Cloudflare calls.`,
  );
} else {
  const inputs = process.argv.slice(2);
  if (!inputs.length) {
    console.error(
      'Usage: node scripts/verify-vq-image-cache.mjs "https://.../_emdash/api/media/file/..." ["https://.../_image?..."]',
    );
    process.exit(2);
  }
  const origin = new URL(inputs[0]).origin;
  const urls = inputs.map((x) => new URL(x, origin));
  for (const u of urls) {
    if (
      u.origin !== origin ||
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.hash ||
      !(
        u.pathname.startsWith("/_emdash/api/media/file/") ||
        u.pathname === "/_image"
      )
    )
      throw new Error(`Expected HTTPS EmDash image URL from ${origin}`);
  }
  let failures = 0;
  async function get(url) {
    const start = performance.now();
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });
    const data = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      cache: res.headers.get("cf-cache-status") ?? "(none)",
      age: res.headers.get("age"),
      browserCache: res.headers.get("cache-control"),
      edgeCache: res.headers.get("cloudflare-cdn-cache-control"),
      type: res.headers.get("content-type") ?? "",
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
      elapsedMs: Math.round(performance.now() - start),
      location: res.headers.get("location"),
    };
  }
  for (const url of urls) {
    const records = [];
    for (let i = 0; i < 3; i++) {
      records.push(await get(url));
      console.log(
        JSON.stringify({ url: url.href, request: i + 1, ...records.at(-1) }),
      );
      if (i < 2) await new Promise((r) => setTimeout(r, 1200));
    }
    const ok =
      records.every(
        (r) =>
          r.status === 200 &&
          r.type.startsWith("image/") &&
          r.bytes > 0 &&
          r.sha256 === records[0].sha256,
      ) && records.slice(1).some((r) => r.cache === "HIT");
    console.log(
      ok
        ? "PASS: image bytes stable and repeated request HIT."
        : "FAIL / not demonstrated: expected HTTP 200 image and repeated HIT. For redirects use the canonical URL from DevTools.",
    );
    if (!ok) failures++;
  }
  const home = new URL("/", origin);
  const page = [await get(home), await get(home)];
  console.log(JSON.stringify({ url: home.href, home: page }));
  const pageOk = page.every(
    (r) =>
      r.status === 200 &&
      r.type.includes("text/html") &&
      !["HIT", "STALE", "UPDATING", "REVALIDATED"].includes(r.cache),
  );
  if (!pageOk) failures++;
  console.log(
    pageOk
      ? "PASS: home HTML did not report a cache hit."
      : "FAIL / not demonstrated: check HTML response and Workers Cache policy.",
  );
  process.exitCode = failures ? 1 : 0;
}
