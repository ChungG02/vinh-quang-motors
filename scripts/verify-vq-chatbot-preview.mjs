import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const root = new URL("../", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");
const load = (code) =>
  import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const strip = (path) => stripTypeScriptTypes(read(path), { mode: "strip" });
const runtime = await load(strip("src/queries/chatbot/runtime.ts"));
const verification = await load(
  strip("src/queries/chatbot/verification-session.ts"),
);
const { requireSyncAuth } = await load(strip("src/queries/chatbot/auth.ts"));
let calls = {};
const bump = (k) => (calls[k] = (calls[k] ?? 0) + 1);
let cycles = 3,
  chunks = true,
  rate = true,
  budget = true,
  turnstile = true;
let generationError = null,
  beginError = false,
  finishError = false;
const secret = "a".repeat(64),
  origin = "https://vq.test";
const env = {
  CHATBOT_PREVIEW_ENABLED: "true",
  CHATBOT_PREVIEW_TOKEN: secret,
  CHATBOT_ENABLED: "false",
  CHATBOT_SAVE_HISTORY: "true",
  GEMINI_API_KEY: "fixture",
  EMDASH_SITE_URL: origin,
  VECTORIZE: {},
  CHATBOT_RATE_LIMIT: { limit: async () => ({ success: rate }) },
  DB: {
    prepare(sql) {
      return {
        first: async () =>
          sql.includes("chatbot_sync_cursors")
            ? { n: cycles }
            : chunks
              ? { chunk_id: "fixture" }
              : null,
      };
    },
  },
};
const answer = {
  answer: "Fixture",
  sources: [],
  model: "fixture",
  mode: "service",
  degraded: false,
  incomplete: false,
};
globalThis.__fixture = {
  env,
  ...runtime,
  ...verification,
  readPopularQuestions: async () => [],
  requireSyncAuth,
  resolveModel: () => "fixture",
  parseConversationId: (x) => {
    if (typeof x !== "string") throw Error();
    return x;
  },
  redactText: (x) => x,
  verifyTurnstile: async () => {
    bump("turnstile");
    return turnstile;
  },
  reservePublicBudget: async () => {
    bump("budget");
    return budget;
  },
  cleanHistory: (x) => (Array.isArray(x) ? x : []),
  answerQuestion: async () => {
    bump("generate");
    if (generationError) throw generationError;
    return answer;
  },
  answerQuestionWithCache: async () => {
    bump("cache");
    if (generationError) throw generationError;
    return { ...answer, cacheStatus: "HIT" };
  },
  beginConversationTurn: async () => {
    bump("save");
    if (beginError) throw Error("storage unavailable");
    return {};
  },
  finishConversationTurn: async () => {
    bump("finish");
    if (finishError) throw Error("storage unavailable");
  },
};
let code = strip("src/pages/api/chatbot/ask.ts")
  .replace(
    /import \{ env \} from "cloudflare:workers";/,
    "const {env}=globalThis.__fixture;",
  )
  .replace(
    /import \{([\s\S]*?)\} from "@queries\/chatbot";/,
    "const {$1}=globalThis.__fixture;",
  );
const { GET, POST } = await load(code);
const get = async (token) =>
  GET({
    request: new Request(origin + "/api/chatbot/ask", {
      headers: token === undefined ? {} : { Authorization: `Bearer ${token}` },
    }),
  });
const post = async (token, opts = {}) =>
  POST({
    request: new Request(origin + "/api/chatbot/ask", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: opts.origin ?? origin,
        "CF-Connecting-IP": "192.0.2.1",
        ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({
        conversationId: "11111111-1111-4111-8111-111111111111",
        question: "Vinh Quang có những dịch vụ gì?",
        locale: "vi",
        history: [],
        turnstileToken: "fixture",
        ...opts.body,
      }),
    }),
  });
let n = 0;
async function test(name, fn) {
  calls = {};
  await fn();
  console.log("PASS", name);
  n++;
}
await test("public hidden while disabled", async () => {
  assert.equal((await (await get()).json()).enabled, false);
  assert.equal((await post()).status, 503);
  assert.equal(calls.generate, undefined);
});
await test("invalid review token denied on GET and POST", async () => {
  assert.equal((await get("b".repeat(64))).status, 401);
  assert.equal((await post("b".repeat(64))).status, 401);
  assert.equal(calls.generate, undefined);
});
await test("partial GET with valid review secret", async () => {
  const r = await get(secret);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), {
    enabled: true,
    siteKey: "",
    saveHistory: false,
    preview: true,
  });
});
await test("partial POST real route bypasses cache/history/Turnstile and uses budget", async () => {
  const r = await post(secret);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-chatbot-cache"), "BYPASS");
  const a = await r.json();
  assert.equal(a.preview, true);
  assert.equal(a.saved, false);
  assert.equal(a.cacheStored, false);
  assert.deepEqual(calls, { budget: 1, generate: 1 });
});
await test("no chunks denies preview", async () => {
  chunks = false;
  assert.equal((await (await get(secret)).json()).enabled, false);
  assert.equal((await post(secret)).status, 503);
  assert.equal(calls.generate, undefined);
  chunks = true;
});
await test("cross origin denied", async () => {
  assert.equal(
    (await post(secret, { origin: "https://other.test" })).status,
    403,
  );
  assert.equal(calls.generate, undefined);
});
await test("rate limit retained", async () => {
  rate = false;
  assert.equal((await post(secret)).status, 429);
  assert.equal(calls.generate, undefined);
  rate = true;
});
await test("daily budget retained", async () => {
  budget = false;
  assert.equal((await post(secret)).status, 429);
  assert.equal(calls.generate, undefined);
  budget = true;
});
await test("invalid question rejected", async () => {
  assert.equal((await post(secret, { body: { question: "x" } })).status, 400);
  assert.equal(calls.generate, undefined);
});
await test("preview flag off denies token", async () => {
  env.CHATBOT_PREVIEW_ENABLED = "false";
  assert.equal((await get(secret)).status, 401);
  assert.equal((await post(secret)).status, 401);
  env.CHATBOT_PREVIEW_ENABLED = "true";
});
await test("public readiness requires all four collections unless partial launch is enabled", async () => {
  env.CHATBOT_ENABLED = "true";
  env.CHATBOT_TURNSTILE_SITE_KEY = "fixture";
  env.CHATBOT_TURNSTILE_SECRET = "fixture";
  assert.equal((await (await get()).json()).enabled, false);
  assert.equal((await post()).status, 503);
  assert.equal(calls.turnstile, 1);
  assert.equal(calls.cache, undefined);
});
await test("partial public launch keeps Turnstile and budget and rejects empty data", async () => {
  env.CHATBOT_ALLOW_PARTIAL_INDEX = "true";
  try {
    const config = await (await get()).json();
    assert.equal(config.enabled, true);
    assert.equal(config.knowledgeUpdating, true);
    assert.equal(config.preview, undefined);
    assert.equal(config.siteKey, "fixture");
    turnstile = false;
    assert.equal((await post()).status, 403);
    assert.equal(calls.cache, undefined);
    turnstile = true;
    budget = false;
    assert.equal((await post()).status, 429);
    assert.equal(calls.cache, undefined);
    budget = true;
    assert.equal((await post()).status, 200);
    assert.equal(calls.cache, 1);
    assert.equal(calls.generate, undefined);
    chunks = false;
    assert.equal((await (await get()).json()).enabled, false);
    assert.equal((await post()).status, 503);
    assert.equal(calls.cache, 1);
    chunks = true;
    cycles = 4;
    assert.equal((await (await get()).json()).knowledgeUpdating, false);
  } finally {
    delete env.CHATBOT_ALLOW_PARTIAL_INDEX;
    turnstile = budget = chunks = true;
    cycles = 3;
  }
});
await test("production remains on cache and Turnstile path", async () => {
  cycles = 4;
  assert.equal((await (await get()).json()).enabled, true);
  const r = await post();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-chatbot-cache"), "HIT");
  assert.deepEqual(calls, {
    turnstile: 1,
    budget: 1,
    save: 1,
    cache: 1,
    finish: 1,
  });
});
await test("public turns save automatically even from old clients with consent false", async () => {
  const result = await (await post(undefined, {body: {consent: false}})).json();
  assert.equal(result.saved, true);
  assert.equal(calls.save, 1);
  assert.equal(calls.finish, 1);
});
await test("Vietnamese history fits UTF-8 request budget", async () => {
  const history = Array.from({ length: 6 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    text: "ế".repeat(1200),
  }));
  assert.equal(
    (await post(undefined, { body: { question: "ế".repeat(1500), history } }))
      .status,
    200,
  );
});
await test("oversized request remains bounded", async () => {
  assert.equal(
    (await post(undefined, { body: { history: ["x".repeat(40001)] } })).status,
    400,
  );
  assert.equal(calls.generate, undefined);
  assert.equal(calls.cache, undefined);
});
await test("history start outage preserves answer without claiming saved", async () => {
  beginError = true;
  try {
    const r = await post();
    assert.equal(r.status, 200);
    assert.equal((await r.json()).saved, false);
    assert.equal(calls.cache, 1);
  } finally {
    beginError = false;
  }
});
await test("history completion outage preserves answer without regeneration", async () => {
  finishError = true;
  try {
    const r = await post();
    assert.equal(r.status, 200);
    assert.equal((await r.json()).saved, false);
    assert.equal(calls.cache, 1);
  } finally {
    finishError = false;
  }
});
await test("missing public site key denies direct POST", async () => {
  const key = env.CHATBOT_TURNSTILE_SITE_KEY;
  delete env.CHATBOT_TURNSTILE_SITE_KEY;
  try {
    assert.equal((await post()).status, 503);
    assert.equal(calls.cache, undefined);
  } finally {
    env.CHATBOT_TURNSTILE_SITE_KEY = key;
  }
});
await test("public invalid Turnstile cannot bypass", async () => {
  turnstile = false;
  assert.equal((await post()).status, 403);
  assert.equal(calls.cache, undefined);
  turnstile = true;
});
await test("review provider errors show safe status only", async () => {
  for (const status of [400, 401, 403, 404, 429, 503]) {
    generationError = new Error(`Gemini generation HTTP ${status}`);
    const r = await post(secret);
    assert.equal(r.status, 503);
    const result = await r.json();
    assert.equal(result.diagnostic, `GEMINI_GENERATION_HTTP_${status}`);
    assert.match(result.error, new RegExp(`GEMINI_GENERATION_HTTP_${status}`));
  }
  generationError = null;
});
await test("review diagnostics do not expose internal message", async () => {
  generationError = new Error("D1_ERROR: private-token fixture-secret");
  const result = await (await post(secret)).json();
  assert.equal(result.diagnostic, "D1_QUERY_ERROR");
  assert.ok(!JSON.stringify(result).includes("fixture-secret"));
  generationError = new Error("Invalid citation IDs");
  assert.equal(
    (await (await post(secret)).json()).diagnostic,
    "INVALID_CITATIONS",
  );
  generationError = new Error("unknown internal fixture-secret");
  const unknown = await (await post(secret)).json();
  assert.equal(unknown.diagnostic, "ANSWER_PIPELINE_ERROR");
  assert.ok(!JSON.stringify(unknown).includes("fixture-secret"));
  generationError = null;
});
await test("public errors remain generic, no review diagnostics", async () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    generationError = new Error(
      "Gemini generation HTTP 400 (LOCATION_NOT_SUPPORTED)",
    );
    const r = await post();
    assert.equal(r.status, 503);
    const result = await r.json();
    assert.equal(result.diagnostic, undefined);
    assert.ok(!JSON.stringify(result).includes("LOCATION_NOT_SUPPORTED"));
    assert.ok(!result.error.includes("400"));
    assert.equal(
      warnings.at(-1)[1].diagnostic,
      "GEMINI_GENERATION_HTTP_400_LOCATION_NOT_SUPPORTED",
    );
    generationError = new Error("private input fixture-secret");
    await post();
    assert.equal(warnings.at(-1)[1].diagnostic, "ANSWER_PIPELINE_ERROR");
    assert.ok(!JSON.stringify(warnings).includes("fixture-secret"));
  } finally {
    generationError = null;
    console.warn = warn;
  }
});
await test("verified chat reuses signed session and retains budget and rate gates", async () => {
  const first = await post();
  assert.equal(first.status, 200);
  const cookie = first.headers.get("set-cookie");
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  assert.ok(!/Max-Age|Expires=/.test(cookie));
  const meta = (await first.json()).verification;
  assert.equal(meta.conversationId, "11111111-1111-4111-8111-111111111111");
  calls = {};
  turnstile = false;
  try {
    const second = await post(undefined, {
      cookie,
      body: { turnstileToken: "" },
    });
    assert.equal(second.status, 200);
    assert.equal(calls.turnstile, undefined);
    assert.equal(calls.budget, 1);
    assert.equal(calls.cache, 1);
    const config = await GET({
      request: new Request(origin + "/api/chatbot/ask", {
        headers: { Cookie: cookie },
      }),
    });
    assert.deepEqual((await config.json()).verification, meta);
    budget = false;
    assert.equal((await post(undefined, { cookie })).status, 429);
    budget = true;
    rate = false;
    assert.equal((await post(undefined, { cookie })).status, 429);
  } finally {
    turnstile = true;
    budget = true;
    rate = true;
  }
});
await test("new chat, forged, expired and wrong-origin sessions require Turnstile", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const issued = await verification.issueChatVerification(
    "fixture",
    origin,
    id,
  );
  const cookie = issued.cookie.split(";")[0];
  const expired = await verification.issueChatVerification(
    "fixture",
    origin,
    id,
    Date.now() - 9 * 3600000,
  );
  const otherOrigin = await verification.issueChatVerification(
    "fixture",
    "https://other.test",
    id,
  );
  turnstile = false;
  try {
    for (const candidate of [
      cookie.slice(0, -1) + (cookie.endsWith("0") ? "1" : "0"),
      expired.cookie,
      otherOrigin.cookie,
      "__Host-vq-chat-session=true",
    ]) {
      const response = await post(undefined, { cookie: candidate });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).verificationRequired, true);
      assert.equal(response.headers.get("set-cookie"), null);
    }
    assert.equal(
      (
        await post(undefined, {
          cookie,
          body: { conversationId: "22222222-2222-4222-8222-222222222222" },
        })
      ).status,
      403,
    );
  } finally {
    turnstile = true;
  }
});
await test("AI failure retains successful verification for retry", async () => {
  generationError = new Error("Gemini generation HTTP 400");
  try {
    const response = await post();
    assert.equal(response.status, 503);
    assert.ok(response.headers.get("set-cookie"));
    assert.ok((await response.json()).verification.expiresAt > Date.now());
  } finally {
    generationError = null;
  }
});
console.log(
  `${n}/${n} API fixture cases passed (mock generation; no live Gemini or Cloudflare).`,
);
