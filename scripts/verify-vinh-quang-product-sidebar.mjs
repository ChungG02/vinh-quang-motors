/** XI-04: read-only browser checks for catalog layout and taxonomy navigation. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const i = args.indexOf("--base-url");
if (i < 0 || !args[i + 1])
  throw new Error("Use --base-url https://your-staging-or-production-url");
const base = new URL(args[i + 1]);
if (!["http:", "https:"].includes(base.protocol))
  throw new Error("HTTP(S) URL required");
const req = createRequire(resolve(".cache/vq-browser/package.json"));
const { chromium } = req("playwright");
const widths = args.includes("--quick")
  ? [1440, 390]
  : [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320];
const browser = await chromium.launch({ headless: true });
let passed = 0,
  failed = 0;
const pathname = (url) =>
  new URL(url, base).pathname.replace(/\/+$/, "") || "/";
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  for (const width of widths) {
    try {
      await page.setViewportSize({ width, height: 900 });
      const res = await page.goto(new URL("/products", base).href, {
        waitUntil: "domcontentloaded",
      });
      assert(res?.ok(), `HTTP ${res?.status()}`);
      const h1 = page.locator("main h1");
      assert.equal(await h1.count(), 1);
      assert.equal((await h1.innerText()).trim(), "Phụ tùng ô tô");
      assert.equal(
        await page.locator(".product-archive-intro .eyebrow").count(),
        0,
      );
      const crumbs = page.locator("main nav.breadcrumbs");
      assert.equal(await crumbs.count(), 1);
      assert.equal(
        (await crumbs.locator('[aria-current="page"]').innerText()).trim(),
        "Phụ tùng",
      );
      assert.equal(
        await crumbs
          .locator("a")
          .first()
          .evaluate((e) => new URL(e.href).pathname),
        "/",
      );
      const sidebar = page.locator(".product-catalog__sidebar");
      const filters = sidebar.locator("nav a");
      const active = sidebar.locator('a[aria-current="page"]');
      assert.equal(await active.count(), 1);
      assert.equal(pathname(await active.getAttribute("href")), "/products");
      assert((await filters.count()) > 1, "CMS type links missing");
      assert(
        (await page.locator(".archive-grid .product-card").count()) > 0,
        "product cards missing",
      );
      const layout = async () =>
        page.evaluate(() => {
          const s = document.querySelector(".product-catalog__sidebar"),
            r = document.querySelector(".product-catalog__results");
          const a = s.getBoundingClientRect(),
            b = r.getBoundingClientRect();
          return {
            position: getComputedStyle(s).position,
            left: a.right <= b.left + 1,
            above: a.bottom <= b.top + 1,
            overflow: document.documentElement.scrollWidth > innerWidth + 2,
            top: a.top,
            header: document
              .querySelector("[data-site-header]")
              .getBoundingClientRect().bottom,
          };
        });
      let l = await layout();
      assert(!l.overflow, "horizontal page overflow");
      assert(
        width > 1200
          ? l.position === "sticky" && l.left
          : l.position === "static" && l.above,
        "catalog layout",
      );
      if (width > 1200) {
        const available = await page.evaluate(() => {
          const s = document.querySelector(".product-catalog__sidebar"),
            p = document.querySelector(".product-catalog__layout");
          const a = s.getBoundingClientRect(),
            b = p.getBoundingClientRect();
          return {
            start: a.top + scrollY,
            room: b.height - a.height,
            offset: parseFloat(getComputedStyle(s).top),
          };
        });
        assert(
          available.room > 180,
          "not enough catalog height to test sticky behavior",
        );
        const start = available.start - available.offset + 40;
        await page.evaluate(
          (y) => window.scrollTo({ top: y, behavior: "instant" }),
          start,
        );
        const a = await layout();
        await page.evaluate(
          (y) => window.scrollTo({ top: y, behavior: "instant" }),
          start + 100,
        );
        const b = await layout();
        assert(Math.abs(a.top - b.top) <= 2, "sidebar moves while scrolling");
        assert(b.top >= b.header - 1, "sidebar overlaps sticky header");
      }
      const selected = filters.nth(1);
      const expected = pathname(await selected.getAttribute("href"));
      assert(expected.startsWith("/type/"), "taxonomy URL changed");
      await selected.click();
      await page.waitForURL((url) => pathname(url.href) === expected);
      assert.equal(await sidebar.locator('a[aria-current="page"]').count(), 1);
      assert.equal(
        pathname(
          await sidebar.locator('a[aria-current="page"]').getAttribute("href"),
        ),
        expected,
      );
      assert.equal(await page.locator("main h1").count(), 1);
      assert.equal(await page.locator("main nav.breadcrumbs").count(), 1);
      l = await layout();
      assert(!l.overflow, "taxonomy page overflow");
      assert(
        width > 1200
          ? l.position === "sticky" && l.left
          : l.position === "static" && l.above,
        "taxonomy layout changed",
      );
      const all = sidebar.locator("nav a").first();
      assert.equal(pathname(await all.getAttribute("href")), "/products");
      await all.click();
      await page.waitForURL((url) => pathname(url.href) === "/products");
      assert.equal(
        pathname(
          await sidebar.locator('a[aria-current="page"]').getAttribute("href"),
        ),
        "/products",
      );
      passed++;
      console.log(
        `PASS ${width}px — H1, breadcrumbs, sticky/layout, taxonomy and all`,
      );
    } catch (e) {
      failed++;
      console.error(`FAIL ${width}px — ${e.message}`);
    }
  }
} finally {
  await browser.close();
}
console.log(`Catalog regression: ${passed} PASS, ${failed} FAIL`);
if (failed) process.exitCode = 1;
