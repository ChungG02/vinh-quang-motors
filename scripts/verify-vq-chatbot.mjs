import { registerHooks } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.startsWith(".") &&
      context.parentURL?.endsWith(".ts") &&
      !/\.[cm]?[jt]s$/.test(specifier)
    ) {
      const url = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
    return next(specifier, context);
  },
});
const q = "../src/queries/chatbot/";
const { classify, dynamicInstructions, ANSWER_MODES } = await import(
  q + "instructions.ts"
);
const { extractGraphEntities, indexChatbotGraphChunk } = await import(
  q + "graph.ts"
);
const { syncNextPublishedDocument } = await import(q + "sync.ts");
const { searchHybridChunks, buildKeywordMatchQuery } = await import(
  q + "hybrid-search.ts"
);
const { selectEvidenceContexts } = await import(q + "evidence.ts");
const { validateAnswer, resolveModel } = await import(q + "gemini-answer.ts");
const { answerQuestion } = await import(q + "answer-service.ts");
const { getNextPublishedDocument, publicSourcePath } = await import(
  q + "extract-content.ts"
);
const { exactCount, officialEvidence } = await import(q + "structured.ts");
const { redactText } = await import(q + "privacy.ts");
const { extractScientificSections } = await import(q + "portable-text.ts");
const { reservePublicBudget, initialIndexReady, readJSON, verifyTurnstile } =
  await import(q + "runtime.ts");
const { beginConversationTurn, finishConversationTurn } = await import(
  q + "conversations.ts"
);
const { validSyncToken } = await import(q + "auth.ts");
const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys=ON;");
const dir = new URL("../migrations/vinh-quang/chatbot/", import.meta.url);
for (let i = 0; i < 2; i++)
  for (const file of readdirSync(dir).sort())
    if (file.endsWith(".sql"))
      sqlite.exec(readFileSync(new URL(file, dir), "utf8"));
// D1-compatible fixture adapter. No real Cloudflare or Gemini request.
let maxBoundParameters = 0;
let injectGraphFailure = false;
class Statement {
  constructor(sql, args = []) {
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    maxBoundParameters = Math.max(maxBoundParameters, args.length);
    if (args.length > 100)
      throw new Error(
        `D1_ERROR: too many SQL variables (${args.length} > 100)`,
      );
    return new Statement(this.sql, args);
  }
  async first() {
    return sqlite.prepare(this.sql).get(...this.args) ?? null;
  }
  async all() {
    return {
      results: sqlite.prepare(this.sql).all(...this.args),
      success: true,
    };
  }
  async run() {
    const r = sqlite.prepare(this.sql).run(...this.args);
    return { success: true, meta: { changes: Number(r.changes) } };
  }
}
const DB = {
  prepare: (s) => new Statement(s),
  batch: async (statements) => {
    if (
      injectGraphFailure &&
      statements.some((s) => s.sql.includes("INSERT INTO chatbot_graph_nodes"))
    ) {
      injectGraphFailure = false;
      throw new Error("fixture graph failure");
    }
    sqlite.exec("BEGIN");
    try {
      const result = [];
      for (const s of statements) result.push(await s.run());
      sqlite.exec("COMMIT");
      return result;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
for (const c of ["pages", "posts", "products", "services"])
  sqlite.exec(
    `CREATE TABLE ec_${c}(id TEXT PRIMARY KEY,slug TEXT,locale TEXT,status TEXT,deleted_at TEXT,live_revision_id TEXT,draft_revision_id TEXT)`,
  );
sqlite.exec(
  "CREATE TABLE revisions(id TEXT PRIMARY KEY,entry_id TEXT,collection TEXT,data TEXT)",
);
const block = (text, style = "normal") => ({
  _type: "block",
  style,
  children: [{ _type: "span", text }],
});
const insert = (c, id, slug, data, status = "published", locale = "vi") => {
  sqlite
    .prepare(`INSERT INTO ec_${c} VALUES(?,?,?,?,NULL,?,?)`)
    .run(id, slug, locale, status, id + "-live", id + "-draft");
  sqlite
    .prepare("INSERT INTO revisions VALUES(?,?,?,?)")
    .run(id + "-live", id, c, JSON.stringify(data));
  sqlite.prepare("INSERT INTO revisions VALUES(?,?,?,?)").run(
    id + "-draft",
    id,
    c,
    JSON.stringify({
      title: "Bí mật draft",
      content: [block("PRIVATE_DRAFT")],
    }),
  );
};
insert("pages", "pg1", "bao-hanh-sua-chua", {
  title: "Bảo hành",
  content: [
    block(
      "Bảo hành chung 6 tháng hoặc 10.000 km, tùy điều kiện nào đến trước.",
    ),
  ],
});
insert("pages", "pg2", "da-gui-cau-hoi-thanh-cong", {
  title: "Trang cảm ơn",
  content: [block("CONFIRMATION_SECRET")],
});
insert("posts", "po1", "chan-doan-rung", {
  title: "Mitsubishi Xpander mã P0300",
  content: [
    block(
      "P0300 và rung giật. Kỹ thuật viên kiểm tra hệ thống đánh lửa, bugi.",
    ),
    block("Khách hàng: Nguyễn Văn Ví Dụ Số điện thoại: 0912345678"),
  ],
});
insert(
  "posts",
  "po2",
  "private-draft",
  { title: "Draft", content: [block("PRIVATE_DRAFT")] },
  "draft",
);
insert(
  "posts",
  "po3",
  "english",
  { title: "English", content: [block("English only")] },
  "published",
  "en",
);
insert("products", "pr1", "loc-dau", {
  title: "Lọc dầu",
  brand: "Mitsubishi",
  origin: "Nhật Bản",
  compatible_models: ["Mirage"],
  part_number: "ABC12345",
  quote_text: "Vui lòng liên hệ",
  description: [block("Lọc dầu động cơ.")],
});
insert("services", "sv1", "dich-vu-bao-duong", {
  title: "Bảo dưỡng định kỳ",
  summary: "Bảo dưỡng và kiểm tra",
  enabled: true,
  show_in_archive: true,
  cta_url: "/pages/dat-lich-bao-duong-sua-chua",
  content: [block("Kiểm tra động cơ.")],
});
insert("services", "sv2", "disabled", {
  title: "Disabled",
  enabled: false,
  content: [block("HIDDEN_SERVICE")],
});
const vectors = new Map();
const VECTORIZE = {
  upsert: async (list) => {
    for (const v of list) vectors.set(v.id, v);
  },
  deleteByIds: async (ids) => {
    for (const id of ids) vectors.delete(id);
  },
  query: async (_v, opts) => ({
    matches: [...vectors.values()]
      .filter((v) => v.metadata.locale === opts.filter.locale)
      .slice(0, opts.topK)
      .map((v) => ({ id: v.id, score: 0.9 })),
  }),
};
const env = {
  DB,
  VECTORIZE,
  GEMINI_API_KEY: "fixture-key",
  CHATBOT_DAILY_LIMIT: "2",
  CHATBOT_MODEL: "gemini-4-hydrogen",
  EMDASH_SITE_URL: "https://fixture.example",
};
const origFetch = globalThis.fetch;
let generatedPayload;
let providerCalls = 0;
let embeddingCalls = 0;
let embeddingStatus = 200;
let generationStatus = 200;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.endsWith(":embedContent")) {
    embeddingCalls++;
    if (embeddingStatus !== 200)
      return Response.json(
        { error: { status: "RESOURCE_EXHAUSTED" } },
        { status: embeddingStatus, headers: { "retry-after": "1200" } },
      );
    return Response.json({ embedding: { values: Array(768).fill(0.1) } });
  }
  if (u.endsWith(":generateContent")) {
    providerCalls++;
    if (generationStatus !== 200)
      return Response.json(
        { error: { status: "UNAVAILABLE" } },
        { status: generationStatus },
      );
    generatedPayload = JSON.parse(opts.body);
    return Response.json({
      modelVersion: "gemini-4-hydrogen",
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "private reasoning" },
              {
                text: JSON.stringify({
                  answer: "Bảo hành chung 6 tháng hoặc 10.000 km [1].",
                  usedSourceIds: [1],
                }),
              },
            ],
          },
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 20,
        thoughtsTokenCount: 30,
        totalTokenCount: 150,
      },
    });
  }
  if (u.includes("siteverify"))
    return Response.json({
      success: true,
      hostname: "fixture.example",
      action: "vq_chat",
    });
  throw new Error("Unexpected external call");
};
let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed++;
  console.log("PASS", name);
};
try {
  await check("6 migrations reapply safely, only vi cursors", () =>
    assert.equal(
      sqlite
        .prepare(
          "SELECT COUNT(*) n FROM chatbot_sync_cursors WHERE locale='vi'",
        )
        .get().n,
      4,
    ),
  );
  await check("15 modes and core instructions", () => {
    assert.equal(ANSWER_MODES.length, 15);
    assert.match(dynamicInstructions("fault_code"), /mã DTC/);
    assert.match(dynamicInstructions("warranty"), /bảo hành/);
  });
  await check("intent safety, DTC, products, maintenance", () => {
    assert.equal(classify("xe mất phanh"), "safety_critical");
    assert.equal(classify("P0300"), "fault_code");
    assert.equal(classify("loc dau Mirage"), "product_lookup");
    assert.equal(classify("bao duong dinh ky"), "maintenance");
  });
  await check("automotive graph and exact code", () => {
    const a = extractGraphEntities("Mitsubishi Xpander P0300 rung giật bugi");
    assert(
      a.some((e) => e.kind === "fault_code" && e.canonicalName === "P0300"),
    );
    assert(a.some((e) => e.kind === "model" && e.canonicalName === "Xpander"));
    assert(a.some((e) => e.kind === "component" && e.canonicalName === "bugi"));
  });
  await check("Vietnamese graph alias", () =>
    assert(
      extractGraphEntities("loc nhot").some(
        (e) => e.canonicalName === "lọc dầu",
      ),
    ),
  );
  await check("PII redaction", () => {
    const s = redactText(
      "Khách hàng: Nguyễn Văn Ví Dụ Số điện thoại: 0912345678 test@example.com",
    );
    assert(!s.includes("0912345678"));
    assert(!s.includes("test@example.com"));
    assert(!s.includes("Nguyễn Văn Ví Dụ"));
  });
  await check("only live revision and locale", async () => {
    const d = await getNextPublishedDocument(DB, "posts", "vi");
    assert.equal(d.id, "po1");
    assert(!JSON.stringify(d).includes("PRIVATE_DRAFT"));
    assert.equal(
      await getNextPublishedDocument(DB, "posts", "vi", "po1"),
      null,
    );
  });
  await check("confirmation and disabled service skipped", async () => {
    assert.equal(
      await getNextPublishedDocument(DB, "pages", "vi", "pg1"),
      null,
    );
    assert.equal(
      await getNextPublishedDocument(DB, "services", "vi", "sv1"),
      null,
    );
  });
  await check("structured product data and correct service URL", async () => {
    const p = await getNextPublishedDocument(DB, "products", "vi");
    assert.match(p.structuredText, /Mirage/);
    assert.match(p.structuredText, /ABC12345/);
    assert.equal(
      publicSourcePath("services", "dich-vu-bao-duong", {
        cta_url: "/pages/dat-lich-bao-duong-sua-chua",
      }),
      "/pages/dich-vu-bao-duong",
    );
    assert.throws(() => publicSourcePath("posts", "../admin"));
  });
  await check("table DTC row retained", () => {
    const s = extractScientificSections([
      {
        _type: "table",
        rows: [
          {
            cells: [
              { content: [block("P0300")] },
              { content: [block("Bỏ máy")] },
            ],
          },
          {
            cells: [
              { content: [block("P0301")] },
              { content: [block("Xi-lanh 1")] },
            ],
          },
        ],
      },
    ]);
    assert.match(s[0].text, /P0300 \| Bỏ máy\nP0301 \| Xi-lanh 1/);
  });
  await check("real indexing pipeline on fixture", async () => {
    for (const collection of ["pages", "posts", "products", "services"]) {
      let afterId = "",
        chunkOffset = 0,
        expectedRevisionId;
      for (let i = 0; i < 50; i++) {
        const r = await syncNextPublishedDocument(env, {
          collection,
          locale: "vi",
          afterId,
          chunkOffset,
          expectedRevisionId,
          chunkLimit: 1,
          dryRun: false,
          origin: env.EMDASH_SITE_URL,
          sourcePath: publicSourcePath,
        });
        assert(!r.conflict && !r.validationError, JSON.stringify(r));
        if (r.done) break;
        afterId = r.afterId;
        chunkOffset = r.chunkOffset;
        expectedRevisionId = r.finishedEntry ? undefined : r.revisionId;
      }
    }
    assert(vectors.size >= 4);
    assert(
      sqlite.prepare("SELECT COUNT(*) n FROM chatbot_graph_edges").get().n > 0,
    );
    const contents = sqlite
      .prepare("SELECT body FROM chatbot_chunks")
      .all()
      .map((x) => x.body)
      .join(" ");
    assert(
      !/PRIVATE_DRAFT|CONFIRMATION_SECRET|HIDDEN_SERVICE|0912345678/.test(
        contents,
      ),
    );
  });
  await check("FTS5 diacritics and đ folding", () => {
    for (const term of ["lọc dầu", "loc dau", "dong co", "động cơ"]) {
      const s = term
        .replace(/[đĐ]/g, "d")
        .split(" ")
        .map((t) => `"${t}"`)
        .join(" AND ");
      assert(
        sqlite
          .prepare(
            "SELECT COUNT(*) n FROM chatbot_chunks_fts WHERE chatbot_chunks_fts MATCH ?",
          )
          .get(s).n > 0,
        term,
      );
    }
  });
  await check("FTS input literal not query operators", () =>
    assert.equal(buildKeywordMatchQuery('P0300 OR "*"'), '"P0300"'),
  );
  await check("hybrid retrieval 3 branches and current source", async () => {
    const h = await searchHybridChunks(
      DB,
      VECTORIZE,
      "Mitsubishi Xpander P0300",
      Array(768).fill(0.1),
      { locale: "vi" },
    );
    assert(h.diagnostics.vectorMatches > 0);
    assert(h.diagnostics.keywordMatches > 0);
    assert(h.diagnostics.graphMatches > 0);
    assert(h.results.some((r) => r.entryId === "po1"));
    const e = selectEvidenceContexts("P0300", h.results, {
      origin: env.EMDASH_SITE_URL,
    });
    assert(e.sources.length > 0);
    assert(e.sources.every((s) => s.url.startsWith(env.EMDASH_SITE_URL)));
  });
  await check("revision guard rejects stale indexed rows", async () => {
    sqlite
      .prepare(
        "UPDATE ec_posts SET live_revision_id='po1-draft' WHERE id='po1'",
      )
      .run();
    const h = await searchHybridChunks(
      DB,
      VECTORIZE,
      "P0300",
      Array(768).fill(0.1),
      { locale: "vi" },
    );
    assert(!h.results.some((r) => r.entryId === "po1"));
    sqlite
      .prepare("UPDATE ec_posts SET live_revision_id='po1-live' WHERE id='po1'")
      .run();
  });
  await check(
    "exact counts exclude non-public and qualified count",
    async () => {
      assert.match(
        await exactCount(DB, "Website có bao nhiêu sản phẩm?"),
        /1 sản phẩm/,
      );
      assert.match(
        await exactCount(DB, "Website có bao nhiêu bài viết?"),
        /1 bài viết/,
      );
      assert.equal(
        await exactCount(DB, "Website có bao nhiêu phụ tùng cho Mirage?"),
        null,
      );
    },
  );
  await check("authoritative warranty evidence", async () => {
    const v = await officialEvidence(
      DB,
      "warranty",
      env.EMDASH_SITE_URL,
      "Bảo hành",
    );
    assert.match(v.contexts[0].evidence, /6 tháng/);
    assert.equal(
      v.sources[0].url,
      "https://fixture.example/pages/bao-hanh-sua-chua",
    );
  });
  await check(
    "Gemini end-to-end with mocked response, no chain of thought",
    async () => {
      const v = await answerQuestion(
        env,
        "Bảo hành sửa chữa bao lâu?",
        [],
        true,
      );
      assert.equal(v.model, "gemini-4-hydrogen");
      assert.equal(
        v.sources[0].url,
        "https://fixture.example/pages/bao-hanh-sua-chua",
      );
      assert(!v.answer.includes("private reasoning"));
      assert(
        generatedPayload.systemInstruction.parts[0].text.includes(
          "QUY TẮC NGHIỆP VỤ",
        ),
      );
      assert.equal(v.benchmark.usage.totalTokens, 150);
      assert.equal(providerCalls, 1);
    },
  );
  await check(
    "embedding quota exhausted still answers with FTS and official evidence",
    async () => {
      embeddingStatus = 429;
      try {
        const result = await answerQuestion(
          env,
          "Bảo hành sửa chữa bao lâu?",
          [],
          true,
        );
        assert.equal(result.degraded, true);
        assert.match(result.answer, /6 tháng/);
        assert(result.sources.length > 0);
        assert.equal(result.benchmark.retrieval.vectorMatches, 0);
        assert(result.benchmark.retrieval.keywordMatches > 0);
      } finally {
        embeddingStatus = 200;
      }
    },
  );
  await check(
    "provider diagnostics only expose allowlisted reasons",
    async () => {
      const { providerErrorReason } = await import(q + "provider-error.ts");
      assert.equal(
        await providerErrorReason(
          Response.json({
            error: {
              details: [{ reason: "API_KEY_INVALID" }],
              message: "secret input",
            },
          }),
        ),
        "API_KEY_INVALID",
      );
      assert.equal(
        await providerErrorReason(
          Response.json({ error: { details: [{ reason: "secret input" }] } }),
        ),
        null,
      );
      assert.equal(
        await providerErrorReason(new Response("upstream html")),
        null,
      );
      assert.equal(
        await providerErrorReason(
          Response.json({
            error: {
              status: "FAILED_PRECONDITION",
              message:
                "User location is not supported for the API use. secret input",
            },
          }),
        ),
        "LOCATION_NOT_SUPPORTED",
      );
      assert.equal(
        await providerErrorReason(
          Response.json({
            error: {
              status: "INVALID_ARGUMENT",
              message: "secret input",
            },
          }),
        ),
        "INVALID_ARGUMENT",
      );
    },
  );
  await check(
    "provider outage returns explicitly incomplete source links, not an AI answer",
    async () => {
      for (const status of [429, 503]) {
        generationStatus = status;
        try {
          const result = await answerQuestion(
            env,
            "Bảo hành sửa chữa bao lâu?",
            [],
          );
          assert.equal(result.incomplete, true);
          assert.equal(result.degraded, true);
          assert.equal(result.model, "source-links");
          assert.match(result.answer, /tạm gián đoạn/);
          assert(result.sources.length > 0);
          assert(!result.answer.includes("6 tháng"));
          assert(
            result.sources.every((s) => s.url.startsWith(env.EMDASH_SITE_URL)),
          );
        } finally {
          generationStatus = 200;
        }
      }
    },
  );
  await check("invalid credentials still fail explicitly", async () => {
    generationStatus = 400;
    try {
      await assert.rejects(
        () => answerQuestion(env, "Bảo hành?", []),
        /Gemini generation HTTP 400/,
      );
    } finally {
      generationStatus = 200;
    }
  });
  await check("unknown citation rejected, no arbitrary URL", () => {
    const source = {
      id: 1,
      url: "https://fixture.example/pages/a",
      title: "a",
      heading: null,
      collection: "pages",
      score: 1,
      excerpt: "",
    };
    assert.throws(() =>
      validateAnswer('{"answer":"fake [2]","usedSourceIds":[2]}', [source]),
    );
    assert.throws(() =>
      validateAnswer('{"answer":"no cite","usedSourceIds":[1]}', [source]),
    );
    assert(
      !validateAnswer(
        '{"answer":"https://evil.invalid [1]","usedSourceIds":[1]}',
        [source],
      ).answer.includes("evil.invalid"),
    );
  });
  await check("model allowlist", () => {
    assert.equal(resolveModel(undefined), "gemini-3.5-flash");
    assert.equal(resolveModel("gemini-3.5-flash"), "gemini-3.5-flash");
    assert.equal(resolveModel("gemini-3.8-flash"), "gemini-3.8-flash");
    assert.equal(
      resolveModel("gemini-3.5-flash-lite"),
      "gemini-3.5-flash-lite",
    );
    assert.throws(() => resolveModel("other-model"));
  });
  await check("global daily budget atomic limit", async () => {
    assert(await reservePublicBudget(env));
    assert(await reservePublicBudget(env));
    assert.equal(await reservePublicBudget(env), false);
  });
  await check("initial index activation gate", async () => {
    assert.equal(await initialIndexReady(env), false);
    sqlite.prepare("UPDATE chatbot_sync_cursors SET cycle_count=1").run();
    assert(await initialIndexReady(env));
  });
  await check("conversation D1 persistence and no overwrite", async () => {
    const id = crypto.randomUUID();
    const t = await beginConversationTurn(DB, {
      conversationId: id,
      locale: "vi",
      question: "Bảo hành?",
    });
    await finishConversationTurn(DB, t, {
      status: "answered",
      answer: "Câu trả lời",
      sources: [],
      model: "fixture",
      degraded: false,
      incomplete: false,
    });
    await finishConversationTurn(DB, t, { status: "error", httpStatus: 503 });
    assert.equal(
      sqlite
        .prepare("SELECT status FROM chatbot_conversation_turns WHERE id=?")
        .get(t.id).status,
      "answered",
    );
  });
  await check("internal bearer authentication", () => {
    const token = "x".repeat(32);
    assert(
      validSyncToken(
        new Request("https://fixture.example", {
          headers: { authorization: `Bearer ${token}` },
        }),
        token,
      ),
    );
    assert(!validSyncToken(new Request("https://fixture.example"), token));
  });
  await check("Turnstile hostname and action enforcement", async () => {
    assert(
      await verifyTurnstile("fixture", "token", "https://fixture.example"),
    );
    assert.equal(
      await verifyTurnstile("fixture", "token", "https://different.example"),
      false,
    );
  });
  await check("bounded JSON rejects oversized input", async () => {
    assert.deepEqual(
      await readJSON(
        new Request("https://fixture.example", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: '{"a":1}',
        }),
      ),
      { a: 1 },
    );
    await assert.rejects(() =>
      readJSON(
        new Request("https://fixture.example", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: '{"a":"long"}',
        }),
        4,
      ),
    );
  });
  await check("100 unique benchmark questions", () => {
    const rows = JSON.parse(
      readFileSync(
        new URL("../docs/vq-chatbot-benchmark-100.json", import.meta.url),
        "utf8",
      ),
    );
    assert.equal(rows.length, 100);
    assert.equal(new Set(rows.map((r) => r.question)).size, 100);
    assert(rows.every((r) => r.expected));
  });
  // Regression: simulate the real D1 100-parameter cap (SQLite normally accepts more).
  const denseText =
    "lọc dầu lọc nhớt oil filter lọc nhiên liệu lọc diesel lọc xăng lọc gió air filter bugi spark plug cuộn đánh lửa bô bin bobin ignition coil kim phun injector bơm ABS cụm ABS ắc quy bình điện battery má phanh bố thắng dây đai dây curoa dây cu-roa hộp số transmission CVT ATF cảm biến oxy lambda oxygen sensor";
  await check(
    "D1 limit: dense graph preserves 12 entities, all aliases and 33 relations",
    async () => {
      const entities = extractGraphEntities(denseText);
      assert.equal(entities.length, 12);
      const aliases = entities.reduce((n, e) => n + e.aliases.length, 0);
      assert(aliases > 25, `alias fixture too small: ${aliases}`);
      const input = {
        chunkId: "dense-fixture",
        collection: "products",
        entryId: "dense-fixture",
        locale: "vi",
        title: "Fixture",
        heading: null,
        body: denseText,
        sourceRevisionId: "dense-live",
      };
      const expected = { entities: 12, relations: 33 };
      assert.deepEqual(await indexChatbotGraphChunk(DB, input), expected);
      assert.deepEqual(await indexChatbotGraphChunk(DB, input), expected);
      const count = (kind) =>
        sqlite
          .prepare(
            "SELECT COUNT(*) n FROM chatbot_graph_edges WHERE source_chunk_id=? AND relation_type=?",
          )
          .get(input.chunkId, kind).n;
      assert.equal(count("mentions"), 12);
      assert.equal(count("co_occurs"), 21);
      const linked = sqlite
        .prepare(
          `SELECT COUNT(*) n FROM chatbot_graph_aliases a WHERE a.node_id IN (SELECT target_node_id FROM chatbot_graph_edges WHERE source_chunk_id=? AND relation_type='mentions')`,
        )
        .get(input.chunkId).n;
      assert(linked >= aliases);
      console.log(
        `  dense fixture: ${entities.length} entities, ${aliases} aliases, ${count("mentions")} mentions, ${count("co_occurs")} co-occurrences; max bind ${maxBoundParameters}`,
      );
    },
  );
  await check(
    "resume partially indexed product after graph failure without another embedding",
    async () => {
      insert("products", "pr2", "fixture-dense", {
        title: denseText,
        brand: "Mitsubishi",
        description: [block(denseText)],
      });
      const options = {
        collection: "products",
        locale: "vi",
        afterId: "pr1",
        chunkOffset: 0,
        chunkLimit: 1,
        dryRun: false,
        origin: env.EMDASH_SITE_URL,
        sourcePath: publicSourcePath,
      };
      injectGraphFailure = true;
      const before = embeddingCalls;
      await assert.rejects(
        () => syncNextPublishedDocument(env, options),
        /fixture graph failure/,
      );
      assert.equal(embeddingCalls, before + 1);
      const row = sqlite
        .prepare("SELECT chunk_id FROM chatbot_chunks WHERE entry_id='pr2'")
        .get();
      assert(row && vectors.has(row.chunk_id));
      assert.equal(
        sqlite
          .prepare(
            "SELECT COUNT(*) n FROM chatbot_graph_edges WHERE source_chunk_id=?",
          )
          .get(row.chunk_id).n,
        0,
      );
      const resumed = await syncNextPublishedDocument(env, options);
      assert.equal(resumed.reused, 1);
      assert.equal(embeddingCalls, before + 1);
      assert.equal(
        sqlite
          .prepare(
            "SELECT COUNT(*) n FROM chatbot_graph_edges WHERE source_chunk_id=?",
          )
          .get(row.chunk_id).n,
        33,
      );
      assert(maxBoundParameters <= 100);
    },
  );
  await check(
    "scheduled quota failure preserves cursor and honors Retry-After",
    async () => {
      const { runScheduledChatbotSync } = await import(q + "scheduled-sync.ts");
      insert("posts", "po4", "quota-fixture", {
        title: "Quota fixture",
        content: [block("New index text")],
      });
      sqlite.exec(
        "UPDATE chatbot_sync_cursors SET next_run_at=datetime('now','+1 day'),lease_until=NULL",
      );
      sqlite.exec(
        "UPDATE chatbot_sync_cursors SET after_id='po3',chunk_offset=0,next_run_at=datetime('now','-1 minute') WHERE collection='posts'",
      );
      embeddingStatus = 429;
      try {
        await runScheduledChatbotSync(env, {
          origin: env.EMDASH_SITE_URL,
          batches: 1,
          sourcePath: (_locale, collection, slug) =>
            publicSourcePath(collection, slug),
        });
        const row = sqlite
          .prepare(
            "SELECT after_id,chunk_offset,last_error,lease_until,unixepoch(next_run_at)-unixepoch('now') AS delay FROM chatbot_sync_cursors WHERE collection='posts'",
          )
          .get();
        assert.equal(row.after_id, "po3");
        assert.equal(row.chunk_offset, 0);
        assert.equal(row.lease_until, null);
        assert.match(row.last_error, /429/);
        assert(row.delay >= 1190 && row.delay <= 1200);
      } finally {
        embeddingStatus = 200;
      }
    },
  );
  console.log(
    `PASS ${passed}/${passed} fixture test groups. No live API calls.`,
  );
} finally {
  globalThis.fetch = origFetch;
  sqlite.close();
}
