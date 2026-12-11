/** XI-03: read-only browser regression; use the existing PAT browser tooling. */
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
const pages = [
  "/category/hoi-dap-ky-thuat",
  "/pages/dich-vu",
  "/pages/gioi-thieu",
  "/pages/lien-he",
  "/pages/dat-lich-bao-duong-sua-chua",
  "/products",
];
const widths = args.includes("--quick")
  ? [1440, 390]
  : [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320];
const browser = await chromium.launch({ headless: true });
let passed = 0,
  failed = 0;
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of pages) {
      try {
        const res = await page.goto(new URL(path, base).href, {
          waitUntil: "domcontentloaded",
        });
        assert(res?.ok(), `HTTP ${res?.status()}`);
        assert.equal(new URL(page.url()).origin, base.origin);
        const nav = page.locator("main nav.breadcrumbs");
        assert.equal(await nav.count(), 1, "exactly one breadcrumb");
        assert(await nav.isVisible());
        assert(
          (await nav.getAttribute("aria-label"))?.trim(),
          "accessible landmark",
        );
        const home = nav.locator("li").first().locator("a");
        assert.equal(await home.count(), 1);
        assert.equal(
          new URL(await home.getAttribute("href"), page.url()).href,
          new URL("/", base).href,
          "home href",
        );
        const current = nav.locator('[aria-current="page"]');
        assert.equal(await current.count(), 1);
        assert.equal(await current.evaluate((e) => e.tagName), "SPAN");
        if (path === "/products")
          assert.equal((await current.innerText()).trim(), "Phụ tùng");
        await page.mouse.move(0, 0);
        const color = (el) => el.evaluate((e) => getComputedStyle(e).color);
        assert.equal(await color(home), "rgb(174, 188, 199)", "normal link");
        assert.equal(
          await color(current),
          "rgb(255, 255, 255)",
          "current page",
        );
        assert.equal(
          await nav
            .locator("li")
            .nth(1)
            .evaluate((e) => getComputedStyle(e, "::before").color),
          "rgb(240, 83, 80)",
          "separator",
        );
        await home.hover();
        assert.equal(await color(home), "rgb(255, 255, 255)", "hover link");
        await page.mouse.move(0, 0);
        // Force keyboard modality before focusing; verify visible focus styles.
        await page.keyboard.press("Tab");
        await home.focus();
        assert(
          await home.evaluate((e) => e.matches(":focus-visible")),
          "keyboard focus-visible",
        );
        assert.equal(await color(home), "rgb(255, 255, 255)", "focus link");
        assert(
          await nav.evaluate(
            (e) =>
              e.getBoundingClientRect().right <= window.innerWidth + 1 &&
              e.scrollWidth <= e.clientWidth + 1,
          ),
          "breadcrumb overflow",
        );
        if (path === "/products") {
          assert(
            await page.locator(".archive-filter-bar").isVisible(),
            "product filters retained",
          );
          assert(
            (await page.locator(".archive-grid .product-card").count()) > 0,
            "products retained",
          );
        }
        passed++;
        console.log(`PASS ${width}px ${path}`);
      } catch (err) {
        failed++;
        console.error(`FAIL ${width}px ${path}: ${err.message}`);
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`Breadcrumb regression: ${passed} PASS, ${failed} FAIL`);
if (failed) process.exitCode = 1;
