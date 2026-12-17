// Real widget script/CSS in Chromium; API and Turnstile are fixtures, no paid calls.
// Uses the existing optional browser tooling; never installs dependencies.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { createServer } from "node:http";
import { resolve } from "node:path";
const require = createRequire(resolve(".cache/vq-browser/package.json"));
const { chromium } = require("playwright");
const source = readFileSync(
  new URL("../src/site/components/VinhQuangChatbot.astro", import.meta.url),
  "utf8",
);
const markup = source
  .slice(source.indexOf('<div id="vq-chatbot"'), source.indexOf("<script>"))
  .replace(
    /<div class="vq-actions">[\s\S]*?<\/div>/,
    '<div class="vq-actions"><a href="/booking">Đặt lịch</a><a href="/contact">Liên hệ xưởng</a></div>',
  );
const script = stripTypeScriptTypes(
  source.match(/<script>([\s\S]*?)<\/script>/)[1],
);
const css = source.match(/<style>([\s\S]*?)<\/style>/)[1]
  .replace(/:global\(([^)]+)\)/g, "$1");
const server = createServer((req, res) => {
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(
    `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0}${css}</style><body>${markup}<script type="module">${script}</script></body></html>`,
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
let passed = 0;
try {
  browser = await chromium.launch({ headless: true });
  for (const width of [320, 390, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: width === 390 ? "reduce" : "no-preference",
    });
    const page = await context.newPage();
    await page.clock.install();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let posts = 0,
      configs = 0,
      fail = false,
      incomplete = false;
    let verification = null;
    let challenges = 0;
    await page.addInitScript(() =>
      sessionStorage.setItem("vq-chatbot-preview-token", "a".repeat(64)),
    );
    await page.route("**/api/chatbot/ask", async (route) => {
      const req = route.request();
      if (req.method() === "GET") {
        configs++;
        return route.fulfill(
          req.headers().authorization
            ? { status: 401, json: { error: "Expired fixture review" } }
            : {
                json: {
                  enabled: true,
                  siteKey: "fixture",
                  saveHistory: width === 1440,
                  popularQuestions: ["Vinh Quang có những dịch vụ sửa chữa nào?"],
                  knowledgeUpdating: true,
                  verification,
                },
              },
        );
      }
      posts++;
      const body = req.postDataJSON();
      assert.equal(req.headers().authorization, undefined);
      if (verification?.conversationId === body.conversationId) {
        assert.equal(body.turnstileToken, "");
      } else {
        assert.equal(body.turnstileToken, "fixture-token");
        verification = {
          conversationId: body.conversationId,
          expiresAt: Date.now() + 8 * 3600000,
        };
      }
      assert.equal(body.consent, undefined);
      await new Promise((r) => setTimeout(r, process.env.VQ_CHATBOT_SCREENSHOTS ? 1500 : 500));
      return route.fulfill(
        fail
          ? {
              status: 503,
              json: { error: "Fixture unavailable", verification },
            }
          : {
              json: {
                answer: "**Tài liệu** <img src=x onerror=alert(1)>",
                sources: [],
                degraded: incomplete,
                incomplete,
                saved: width === 1440,
                verification,
              },
            },
      );
    });
    await page.route("https://challenges.cloudflare.com/**", (route) => {
      challenges++;
      return route.fulfill({
        contentType: "application/javascript",
        body: `let options;window.challengeResets=0;window.turnstile={render(el,o){el.textContent="Fixture challenge";options=o;window.challengeOptions=o;setTimeout(()=>o.callback('fixture-token'),0);return 'fixture'},reset(){window.challengeResets++;setTimeout(()=>options.callback('fixture-token'),0)},remove(){}};`,
      });
    });
    await page.goto(base);
    await page.locator("[data-vq-open]").waitFor({ state: "visible" });
    assert.equal(configs, 2, "expired preview retries public config once");
    assert.equal(
      await page.evaluate(() =>
        sessionStorage.getItem("vq-chatbot-preview-token"),
      ),
      null,
    );
    await page.locator("[data-vq-open]").click();
    assert.equal(await page.locator("[data-vq-knowledge]").count(), 0);
    assert.equal(await page.locator("[data-vq-storage]").isHidden(), true);
    assert.equal(await page.locator("[data-vq-new]").innerText(), "Chat mới");
    assert.equal(await page.locator("[data-vq-history]").count(), 0);
    await page.locator("[data-vq-prompt]").first().click();
    await page.waitForFunction(
      () => !document.querySelector("[data-vq-send]").disabled,
    );
    assert.equal(posts, 0, "no question sent yet");
    const questionInput = page.locator("[data-vq-question]");
    const promptText = await questionInput.inputValue();
    await questionInput.press("Shift+Enter");
    assert((await questionInput.inputValue()).includes("\n"), "Shift+Enter inserts a newline");
    await questionInput.fill(promptText);
    await questionInput.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await questionInput.dispatchEvent("compositionstart");
    await questionInput.dispatchEvent("keydown", { key: "Enter" });
    await questionInput.evaluate((el) => {
      el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    assert.equal(posts, 0, "IME confirmation must not submit, including compositionend before Enter");
    await page.clock.fastForward(1);
    assert(await page.locator("[data-vq-turnstile]").isVisible());
    await page.clock.fastForward(4000);
    assert(await page.locator("[data-vq-turnstile]").isVisible(), "success remains visible before 5 seconds");
    await page.clock.fastForward(1100);
    assert(await page.locator("[data-vq-turnstile]").isHidden(), "hide after 5 seconds without a POST");
    await page.evaluate(() => window.challengeOptions["expired-callback"]());
    assert(await page.locator("[data-vq-turnstile]").isVisible());
    assert(await page.locator("[data-vq-send]").isDisabled());
    await page.evaluate(() => window.challengeOptions.callback("fixture-token"));
    await page.clock.fastForward(2000);
    await page.evaluate(() => window.challengeOptions["error-callback"]());
    await page.clock.fastForward(4000);
    assert(await page.locator("[data-vq-turnstile]").isVisible(), "error cancels old success timer");
    await page.evaluate(() => window.challengeOptions.callback("fixture-token"));
    assert(await page.locator("[data-vq-turnstile]").isVisible());
    const box = await page.locator("#vq-chat-panel").boundingBox();
    assert(
      box.x >= -1 && box.x + box.width <= width + 1,
      `panel fits ${width}`,
    );
    assert(box.y >= -1 && box.y + box.height <= 901, "panel fits height");
    await questionInput.press("Enter");
    assert.equal(await page.locator("[data-vq-typing]").isVisible(), true);
    assert.equal(await page.locator(".vq-typing-dots span").count(), 3);
    const bubble = page.locator(".vq-typing-dots span").first();
    const before = await bubble.evaluate(el => getComputedStyle(el)[matchMedia("(prefers-reduced-motion: reduce)").matches ? "opacity" : "transform"]);
    await page.waitForTimeout(100);
    const after = await bubble.evaluate(el => getComputedStyle(el).transform);
    assert.notEqual(after, before, "Typing dots visibly animate while awaiting the answer");
    assert.equal(await page.locator("[data-vq-status]").innerText(), "");
    if (process.env.VQ_CHATBOT_SCREENSHOTS && [320, 1440].includes(width)) {
      await page.screenshot({path:`.cache/vq-chatbot-ui-${width}.png`});
    }
    await page
      .waitForFunction(
        () => document.querySelectorAll(".vq-assistant").length === 1,
      )
      .catch(async (error) => {
        console.error({
          posts,
          errors,
          status: await page.locator("[data-vq-status]").textContent(),
        });
        throw error;
      });
    assert.equal(posts, 1);
    assert(await page.locator("[data-vq-turnstile]").isVisible(), "fast answer preserves the remaining success display time");
    await page.clock.fastForward(5100);
    assert(await page.locator("[data-vq-turnstile]").isHidden());
    assert.equal(await page.locator("[data-vq-typing]").isHidden(), true);
    assert.equal(
      await page.locator(".vq-assistant img").count(),
      0,
      "model output remains text",
    );
    assert.equal(await page.locator(".vq-assistant strong").count(), 1);
    fail = true;
    await page.locator("[data-vq-question]").fill("Câu hỏi cần thử lại");
    await page.locator("[data-vq-send]").click();
    await page.waitForFunction(
      () =>
        document.querySelector("[data-vq-status]").textContent ===
      "Fixture unavailable",
    );
    assert.equal(await page.locator("[data-vq-typing]").isHidden(), true);
    assert.equal(
      await page.locator("[data-vq-question]").inputValue(),
      "Câu hỏi cần thử lại",
    );
    assert.equal(
      await page.locator(".vq-user").count(),
      1,
      "failed turn removed",
    );
    fail = false;
    incomplete = true;
    await page.locator("[data-vq-send]").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".vq-assistant").length === 2,
    );
    assert.match(
      await page.locator("[data-vq-status]").textContent(),
      /AI tạm gián đoạn/,
    );
    assert.equal(
      await page.evaluate(() => window.challengeResets),
      0,
      "no re-verification between questions or retries",
    );
    assert.equal(await page.locator("[data-vq-turnstile]").isHidden(), true);
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("vq-chat-v1")),
    );
    assert.equal(stored.consent, undefined);
    assert.equal(
      stored.messages.length,
      4,
      "local history works with server history disabled",
    );
    // A long transcript must not silently lose everything except the last 20.
    await page.evaluate(() => {
      const value = JSON.parse(localStorage.getItem("vq-chat-v1"));
      for (let i = 0; i < 22; i++)
        value.messages.push({
          role: i % 2 ? "assistant" : "user",
          text: "Lịch sử " + i,
        });
      localStorage.setItem("vq-chat-v1", JSON.stringify(value));
    });
    await page.reload();
    await page.locator("[data-vq-open]").waitFor({ state: "visible" });
    await page.locator("[data-vq-open]").click();
    assert.equal(await page.locator(".vq-message").count(), 26);
    assert.equal(challenges, 1, "reload reuses the verified browser session");
    assert.equal(await page.locator("[data-vq-turnstile]").isHidden(), true);
    // Browser-session credential disappears, but persistent conversation remains.
    verification = null;
    await page.reload();
    await page.locator("[data-vq-open]").waitFor({ state: "visible" });
    await page.locator("[data-vq-open]").click();
    await page.locator("[data-vq-question]").fill("Tiếp tục phiên mới");
    await page.waitForFunction(
      () => !document.querySelector("[data-vq-send]").disabled,
    );
    assert.equal(await page.locator(".vq-message").count(), 26);
    assert.equal(
      challenges,
      2,
      "new browser session verifies again without clearing history",
    );
    await page.locator("[data-vq-send]").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".vq-message").length === 28,
    );
    await page.locator("[data-vq-new]").click();
    assert.equal(await page.locator(".vq-message").count(), 0);
    assert(await page.locator("[data-vq-welcome]").isVisible());
    const fresh = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("vq-chat-v1")),
    );
    assert.notEqual(fresh.conversationId, stored.conversationId);
    assert.equal(fresh.messages.length, 0);
    await page.locator("[data-vq-question]").fill("Câu hỏi trong chat mới");
    await page.waitForFunction(
      () => !document.querySelector("[data-vq-send]").disabled,
    );
    await page.locator("[data-vq-send]").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".vq-assistant").length === 1,
    );
    await page.keyboard.press("Escape");
    assert(await page.locator("#vq-chat-panel").isHidden());
    assert(
      await page
        .locator("[data-vq-open]")
        .evaluate((el) => el === document.activeElement),
    );
    assert.deepEqual(errors, []);
    await context.close();
    passed++;
    console.log(
      `PASS Chromium ${width}: stale preview, challenge, send, error/retry, outage, reset, keyboard, viewport, safe rendering`,
    );
  }
  console.log(
    `PASS ${passed} browser viewport flows. Local widget + mocked API/Turnstile; no live AI claim.`,
  );
} finally {
  await browser?.close();
  await new Promise((r) => server.close(r));
}
