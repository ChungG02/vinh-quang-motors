/** Task XI-05 — read-only browser checks of the public site's image presentation. */
import { createRequire } from "node:module";
import { resolve } from "node:path";
const args = process.argv.slice(2);
const opt = (key, fallback) =>
  args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const baseArg = opt("--base-url");
if (!baseArg)
  throw new Error(
    "Use --base-url https://your-website [--quick] [--browser chrome]",
  );
const base = new URL(baseArg);
if (!["http:", "https:"].includes(base.protocol))
  throw new Error("Invalid base URL");
const selected = opt("--browser", "chromium");
if (!["chromium", "chrome", "msedge"].includes(selected))
  throw new Error("Use --browser chromium|chrome|msedge");
const req = createRequire(resolve(".cache/vq-browser/package.json"));
let pw;
try {
  pw = req("playwright");
} catch {
  throw new Error(
    "Install Playwright: npm install --prefix .cache/vq-browser --no-save playwright",
  );
}
const widths = args.includes("--quick")
  ? [1440, 390]
  : [1920, 1440, 1280, 1024, 768, 430, 390, 375, 320];
const targets = [
  {
    path: "/products/loc-dau-nhot-o-to",
    required: [
      ".product-detail__media-link img, .product-detail__media > img, .product-detail__media > picture img",
    ],
    optional: [".content-gallery__item img"],
  },
  {
    path: "/products/loc-xang-o-to",
    required: [
      ".product-detail__media-link img, .product-detail__media > img, .product-detail__media > picture img",
    ],
  },
  {
    path: "/products",
    requiredCover: [".product-card__image img"],
    discoverType: true,
  },
  {
    path: "/pages/dich-vu",
    required: [".equipment-photo img"],
    cover: [".service-card__media img"],
  },
  {
    path: "/pages/gioi-thieu",
    optional: [
      ".photo-frame--tall img",
      ".equipment-card figure img",
      ".certificate-card img",
    ],
  },
  { path: "/pages/quy-trinh-ky-thuat", optional: [".process-step figure img"] },
  {
    path: "/pages/dat-lich-bao-duong-sua-chua",
    optional: [".facility-photo img"],
  },
  {
    path: "/posts",
    optional: [".news-card__thumb img"],
    discover: ".news-card__thumb[href]",
  },
  {
    path: "/",
    optional: [
      ".gallery .photo-frame img",
      ".photo-frame.tall img",
      ".article-thumb img",
    ],
    cover: [".hero-media img"],
  },
];
const browser = await pw.chromium.launch({
  headless: true,
  ...(selected === "chromium" ? {} : { channel: selected }),
});
const context = await browser.newContext({ serviceWorkers: "block" });
// Never submit requests or mutate the remote site while checking presentation.
await context.route("**/*", (route) =>
  ["GET", "HEAD", "OPTIONS"].includes(route.request().method())
    ? route.continue()
    : route.abort(),
);
let pass = 0,
  fail = 0,
  skipped = 0;
function result(ok, label, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${label}${detail ? " — " + detail : ""}`,
  );
}
function skip(label) {
  skipped++;
  console.log(`NOT_TESTED ${label}`);
}
const page = await context.newPage();
async function check(selector, expectation, required, prefix) {
  const loc = page.locator(selector);
  if (!(await loc.count())) {
    if (required) result(false, prefix + " " + selector, "missing");
    else skip(prefix + " " + selector + " (no matching media)");
    return;
  }
  // Force lazy images to load in this test DOM only; no remote data is edited.
  await loc.evaluateAll((nodes) =>
    nodes.forEach((el) => {
      if (el instanceof HTMLImageElement) el.loading = "eager";
    }),
  );
  try {
    await page.waitForFunction(
      (sel) => [...document.querySelectorAll(sel)].every((el) => el.complete),
      selector,
      { timeout: 12000 },
    );
  } catch {}
  const values = await loc.evaluateAll((nodes) =>
    nodes.map((el) => {
      const box = el.getBoundingClientRect(),
        style = getComputedStyle(el);
      return {
        fit: style.objectFit,
        loaded: el.complete && el.naturalWidth > 0,
        w: box.width,
        h: box.height,
        src: el.currentSrc || el.src,
      };
    }),
  );
  const errors = values.filter(
    (v) => v.fit !== expectation || !v.loaded || v.w <= 0 || v.h <= 0,
  );
  result(
    !errors.length,
    prefix + " " + selector,
    errors.length
      ? JSON.stringify(errors.slice(0, 3))
      : `${values.length} images; ${expectation}`,
  );
}
try {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const queue = [...targets];
    for (const target of queue) {
      const prefix = `${width}px ${target.path}`;
      try {
        const response = await page.goto(new URL(target.path, base), {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        if (!response?.ok() || new URL(page.url()).origin !== base.origin) {
          result(false, prefix, `HTTP ${response?.status()}`);
          continue;
        }
        for (const selector of target.required ?? [])
          await check(selector, "contain", true, prefix);
        for (const selector of target.requiredCover ?? [])
          await check(selector, "cover", true, prefix);
        for (const selector of target.optional ?? [])
          await check(selector, "contain", false, prefix);
        for (const selector of target.cover ?? [])
          await check(selector, "cover", false, prefix);
        result(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          prefix + " no horizontal overflow",
        );
        if (target.requiredCover?.length) {
          const geometry = await page
            .locator(".product-card__image img, .parts-card__image img")
            .evaluateAll((nodes) =>
              nodes.map((img) => {
                const frame = img.closest(
                  ".product-card__image, .parts-card__image",
                );
                const a = img.getBoundingClientRect(),
                  b = frame.getBoundingClientRect();
                return (
                  Math.abs(a.width - b.width) <= 2 &&
                  Math.abs(a.height - b.height) <= 2
                );
              }),
            );
          result(
            geometry.length > 0 && geometry.every(Boolean),
            prefix + " thumbnails fill frames",
          );
        }
        if (target.path.startsWith("/products/")) {
          const imageGeometry = await page
            .locator(target.required[0])
            .first()
            .evaluate((img) => {
              const a = img.getBoundingClientRect(),
                b = img
                  .closest(".product-detail__media")
                  .getBoundingClientRect();
              return {
                width: a.width,
                frameWidth: b.width,
                height: a.height,
                expectedHeight:
                  (a.width * img.naturalHeight) / img.naturalWidth,
              };
            });
          result(
            Math.abs(imageGeometry.width - imageGeometry.frameWidth) <= 2 &&
              Math.abs(imageGeometry.height - imageGeometry.expectedHeight) <=
                2,
            prefix + " full-width intrinsic image ratio",
            JSON.stringify(imageGeometry),
          );
          result(
            await page
              .locator(".product-detail__showcase-inner")
              .evaluate((el) => getComputedStyle(el).alignItems === "start"),
            prefix + " image top alignment",
          );
          const link = page
            .locator(".product-detail__media-link[data-lightbox-item]")
            .first();
          if (await link.count()) {
            await link.click();
            const dialog = page.locator(".product-detail__media dialog[open]");
            result(await dialog.isVisible(), prefix + " lightbox opens");
            if (await dialog.isVisible()) {
              await check(
                ".product-detail__media .lightbox__image",
                "contain",
                true,
                prefix + " lightbox",
              );
              await page.keyboard.press("Escape");
              result(
                !(await dialog.count()),
                prefix + " lightbox closes with Escape",
              );
            }
          } else skip(prefix + " lightbox (no original-image link)");
        }
        if (target.discoverType) {
          const href = await page
            .locator('a.archive-filter-link[href*="/type/"]')
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (href) {
            const url = new URL(href, base);
            if (url.origin === base.origin)
              queue.push({
                path: url.pathname,
                requiredCover: [".product-card__image img"],
              });
          } else skip(prefix + " category route discovery");
        }
        if (target.discover) {
          const href = await page
            .locator(target.discover)
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (href) {
            const url = new URL(href, base);
            if (url.origin === base.origin)
              queue.push({
                path: url.pathname,
                optional: [".news-detail__cover img"],
              });
          }
        }
      } catch (error) {
        result(false, prefix, String(error?.message ?? error).slice(0, 400));
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`TOTAL: ${pass} PASS, ${fail} FAIL, ${skipped} NOT_TESTED`);
if (fail) process.exitCode = 1;
