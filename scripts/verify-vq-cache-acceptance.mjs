import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const origin = "https://vinhquang.chungg02.workers.dev";
const prefix = "/_emdash/api/media/file/";
function getUrls(input) {
  const raw = new URL(input);
  if (
    raw.origin !== origin ||
    raw.username ||
    raw.password ||
    raw.search ||
    raw.hash ||
    !raw.pathname.startsWith(prefix) ||
    !/^[A-Za-z0-9._-]+$/.test(raw.pathname.slice(prefix.length))
  )
    throw new Error(
      "Use an original public Vinh Quang EmDash media URL, with its complete storage key and no query.",
    );
  const resized = new URL("/_image", origin);
  resized.search = new URLSearchParams({
    href: raw.pathname,
    w: "400",
    f: "webp",
  }).toString();
  return { raw, resized };
}
function stableHit(records) {
  return (
    records.length >= 2 &&
    records.every(
      (r) =>
        r.status === 200 &&
        r.type.startsWith("image/") &&
        r.bytes > 0 &&
        r.sha256 === records[0].sha256,
    ) &&
    records.slice(1).some((r) => r.cache === "HIT")
  );
}
function changed(before, after, expected) {
  return (
    stableHit(before) &&
    stableHit(after) &&
    before[0].sha256 !== after[0].sha256 &&
    (!expected || after[0].sha256 === expected)
  );
}
if (process.argv.includes("--self-test")) {
  const a = {
    status: 200,
    type: "image/png",
    bytes: 100,
    sha256: "old",
    cache: "MISS",
  };
  const b = { ...a, cache: "HIT" };
  const c = { ...a, sha256: "new" };
  const d = { ...c, cache: "HIT" };
  assert(stableHit([a, b]));
  assert(!stableHit([a, a]));
  assert(!stableHit([a, d]));
  assert(!stableHit([a, { ...b, status: 404 }]));
  assert(changed([a, b], [c, d], "new"));
  assert(!changed([a, b], [a, b], "new"));
  assert(!changed([a, b], [c, d], "wrong"));
  assert(!changed([a, b], [c, c], "new"));
  assert.equal(
    getUrls(origin + prefix + "test.png").resized.href,
    origin +
      "/_image?href=%2F_emdash%2Fapi%2Fmedia%2Ffile%2Ftest.png&w=400&f=webp",
  );
  assert.throws(() => getUrls("https://example.com" + prefix + "test.png"));
  assert.throws(() => getUrls(origin + prefix + "test.png?_emdash_media=1"));
  console.log(
    "PASS 11/11 assertion checks (local test logic; no production requests).",
  );
} else {
  const [mode, input, fileB] = process.argv.slice(2);
  if (
    !["--resize", "--replace"].includes(mode) ||
    !input ||
    (mode === "--replace" && !fileB)
  )
    throw new Error(
      'Usage: --resize "original URL" OR --replace "test original URL" "replacement PNG file"',
    );
  const { raw, resized } = getUrls(input);
  const { default: sharp } = await import("sharp");
  async function get(url) {
    let target = new URL(url);
    const start = performance.now();
    for (let i = 0; i <= 3; i++) {
      const res = await fetch(target, {
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get("location");
        await res.arrayBuffer();
        if (!loc || i === 3) throw new Error("Unexpected redirect chain");
        const next = new URL(loc, target);
        if (
          next.origin !== origin ||
          next.username ||
          next.password ||
          next.pathname !== url.pathname ||
          (url.pathname === "/_image" &&
            (next.searchParams.get("href") !== raw.pathname ||
              next.searchParams.get("w") !== "400" ||
              next.searchParams.get("f") !== "webp")) ||
          (url.pathname !== "/_image" && next.href !== url.href)
        )
          throw new Error("Unexpected redirect: " + next.href);
        target = next;
        continue;
      }
      const data = Buffer.from(await res.arrayBuffer());
      const type = res.headers.get("content-type") || "";
      const meta =
        res.status === 200 && type.startsWith("image/")
          ? await sharp(data).metadata()
          : {};
      return {
        url: target.href,
        status: res.status,
        cache: res.headers.get("cf-cache-status") || "(none)",
        type,
        bytes: data.length,
        sha256: sha(data),
        width: meta.width ?? null,
        height: meta.height ?? null,
        format: meta.format ?? null,
        elapsedMs: Math.round(performance.now() - start),
      };
    }
  }
  async function series(label, url) {
    const records = [];
    for (let i = 0; i < 3; i++) {
      const r = await get(url);
      records.push(r);
      console.log(JSON.stringify({ stage: label, request: i + 1, ...r }));
      if (i < 2) await sleep(1200);
    }
    return records;
  }
  function resizeOk(rawRecords, variantRecords) {
    return (
      stableHit(variantRecords) &&
      rawRecords[0].status === 200 &&
      rawRecords[0].width > 400 &&
      variantRecords.every((r) => r.width === 400 && r.format === "webp")
    );
  }
  const expected = mode === "--replace" ? sha(await readFile(fileB)) : null;
  const beforeRaw = await series("before-original", raw);
  const beforeVariant = await series("before-resize", resized);
  const resizePass = resizeOk(beforeRaw, beforeVariant);
  console.log(
    resizePass
      ? "PASS: RESIZE width 400, WebP, stable bytes, repeated HIT."
      : "FAIL: RESIZE not demonstrated.",
  );
  if (mode === "--resize") process.exitCode = resizePass ? 0 : 1;
  else {
    if (!resizePass || !stableHit(beforeRaw))
      throw new Error(
        "Baseline original/resize not cached; do not replace yet.",
      );
    if (beforeRaw[0].sha256 === expected)
      throw new Error(
        "Replacement already equals original; select different test image.",
      );
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const answer = await rl.question(
        "In EmDash Admin, REPLACE only the unused test image with the specified PNG, keeping its storage key unchanged. After successful save, type YES: ",
      );
      if (answer.trim() !== "YES")
        throw new Error("Cancelled; no invalidation conclusion.");
    } finally {
      rl.close();
    }
    const afterRaw = await series("after-original", raw);
    const afterVariant = await series("after-resize", resized);
    const originalPass = changed(beforeRaw, afterRaw, expected);
    const variantPass =
      changed(beforeVariant, afterVariant) && resizeOk(afterRaw, afterVariant);
    console.log(
      originalPass
        ? "PASS: INVALIDATION ORIGINAL (new file hash matches local replacement, then HIT)."
        : "FAIL: INVALIDATION ORIGINAL not demonstrated.",
    );
    console.log(
      variantPass
        ? "PASS: INVALIDATION RESIZE (different transformed bytes, then HIT)."
        : "FAIL: INVALIDATION RESIZE not demonstrated.",
    );
    console.log(
      originalPass && variantPass
        ? "PASS: CACHE ACCEPTANCE"
        : "FAIL: CACHE ACCEPTANCE",
    );
    process.exitCode = originalPass && variantPass ? 0 : 1;
  }
}
