import { createGeminiEmbedding, queryEmbeddingInput } from "./gemini-embedding";
import { searchHybridChunks } from "./hybrid-search";
import {
  selectEvidenceContexts,
  type SelectedEvidenceContext,
  type SelectedEvidenceSource,
} from "./evidence";
import { classify } from "./instructions";
import { exactCount, officialEvidence } from "./structured";
import { generateAnswer, resolveModel } from "./gemini-answer";
import { originOf, type VQChatbotEnv } from "./runtime";
import { redactText } from "./privacy";
import { recordChatbotModelUsage } from "./usage";
export interface HistoryItem {
  role: "user" | "assistant";
  text: string;
}
export function cleanHistory(raw: unknown): HistoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-6)
    .flatMap((x) =>
      x &&
      typeof x === "object" &&
      (x.role === "user" || x.role === "assistant") &&
      typeof x.text === "string"
        ? [{ role: x.role, text: redactText(x.text.slice(0, 1200)) }]
        : [],
    );
}
export async function answerQuestion(
  env: VQChatbotEnv,
  question: string,
  history: HistoryItem[],
  includeDiagnostics = false,
) {
  const start = Date.now();
  const origin = originOf(env);
  const model = resolveModel(env.CHATBOT_MODEL);
  const safeQuestion = redactText(question);
  const mode = classify(safeQuestion);
  const direct = await exactCount(env.DB, safeQuestion);
  if (direct)
    return {
      answer: direct,
      sources: [],
      model: "structured-query",
      mode: "structured_query",
      degraded: false,
      incomplete: false,
    };
  const contextQuery = history
    .filter((h) => h.role === "user")
    .slice(-2)
    .map((h) => h.text)
    .join(" ")
    .slice(-900);
  const retrievalQuery =
    `${safeQuestion} ${safeQuestion.length < 100 ? contextQuery : ""}`.trim();
  let embedding: number[] | null = null;
  try {
    embedding = await createGeminiEmbedding(
      env.GEMINI_API_KEY ?? "",
      queryEmbeddingInput(retrievalQuery),
      { timeoutMs: 10000 },
    );
  } catch {
    /* FTS/Graph remain available */
  }
  const [hybrid, official] = await Promise.all([
    searchHybridChunks(env.DB, env.VECTORIZE, retrievalQuery, embedding, {
      locale: "vi",
      topK: 20,
      maxResults: 20,
    }),
    officialEvidence(env.DB, mode, origin, safeQuestion),
  ]);
  const ranked = hybrid.results;
  const evidence = selectEvidenceContexts(safeQuestion, ranked, {
    origin,
    maxSources: 5,
    maxChunksPerSource: 2,
    maxChunkCharacters: 2000,
    maxTotalCharacters: 9500,
  });
  const sources: SelectedEvidenceSource[] = [];
  const contexts: SelectedEvidenceContext[] = [];
  let total = 0;
  const add = (ss: SelectedEvidenceSource[], cc: SelectedEvidenceContext[]) => {
    for (const s of ss) {
      if (sources.some((v) => v.url === s.url) || sources.length >= 6) continue;
      const c = cc.find((v) => v.id === s.id);
      if (!c) continue;
      const remaining = 11000 - total;
      if (remaining < 200) break;
      const id = sources.length + 1,
        body = c.evidence.slice(0, remaining);
      sources.push({ ...s, id });
      contexts.push({ ...c, id, evidence: body });
      total += body.length;
    }
  };
  add(official.sources, official.contexts);
  add(evidence.sources, evidence.contexts);
  const degraded =
    !embedding ||
    hybrid.diagnostics.graphUnavailable ||
    hybrid.diagnostics.vectorMatches === 0;
  const evidenceHash = includeDiagnostics
    ? Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(JSON.stringify(contexts)),
          ),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("")
    : undefined;
  try {
    const generated = await generateAnswer({
      apiKey: env.GEMINI_API_KEY ?? "",
      model,
      thinking: env.CHATBOT_THINKING_LEVEL,
      question: safeQuestion,
      mode,
      history,
      contexts,
      sources,
    });
    const answer = redactText(generated.answer, true);
    // Only phone numbers already supplied by official sources may be displayed.
    const phoneSet = new Set(
      contexts.flatMap((c) =>
        [
          ...c.evidence.matchAll(
            /(?<!\d)(?:\+?84|0)(?:[ .()-]*\d){8,10}(?!\d)/g,
          ),
        ].map((m) => m[0].replace(/\D/g, "")),
      ),
    );
    const safeAnswer = answer.replace(
      /(?<!\d)(?:\+?84|0)(?:[ .()-]*\d){8,10}(?!\d)/g,
      (m) =>
        phoneSet.has(m.replace(/\D/g, ""))
          ? m
          : "[số điện thoại chưa xác minh]",
    );
    await recordChatbotModelUsage(env.DB, {
      question: safeQuestion,
      model: generated.model,
      provider: "gemini",
      locale: "vi",
      usage: generated.usage,
      usageComplete: !!generated.usage,
      durationMs: Date.now() - start,
      status: "success",
      finishReason: generated.finishReason,
      attemptCount: 1,
      timedOut: false,
      truncated: false,
      sourceCount: generated.sources.length,
    }).catch(() => {});
    return {
      answer: safeAnswer,
      sources: generated.sources.map(
        ({ id, title, url, collection, heading }) => ({
          id,
          title,
          url,
          collection,
          heading,
        }),
      ),
      model: generated.model,
      mode,
      degraded,
      incomplete: false,
      ...(includeDiagnostics
        ? {
            benchmark: {
              evidenceHash,
              usage: generated.usage,
              durationMs: Date.now() - start,
              retrieval: hybrid.diagnostics,
            },
          }
        : {}),
    };
  } catch (error) {
    const providerFailure =
      error instanceof Error
        ? /^Gemini generation HTTP (\d{3})(?: \(([A-Z_]+)\))?$/.exec(error.message)
        : null;
    const status = providerFailure?.[1];
    const reason = providerFailure?.[2];
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    await recordChatbotModelUsage(env.DB, {
      question: safeQuestion,
      model,
      provider: "gemini",
      locale: "vi",
      usage: null,
      usageComplete: false,
      durationMs: Date.now() - start,
      status: "fallback",
      finishReason: status
        ? `HTTP_${status}${reason ? `_${reason}` : ""}`
        : timedOut
          ? "TIMEOUT"
          : "INVALID_RESPONSE",
      attemptCount: 1,
      timedOut,
      truncated: false,
      sourceCount: 0,
    }).catch(() => {});
    // Keep navigation to verified public evidence available during a provider
    // outage. This is explicitly incomplete, never a generated/cached answer.
    if (timedOut || status === "429" || (status && Number(status) >= 500)) {
      const links = sources
        .slice(0, 3)
        .map(({ id, title, url, collection, heading }) => ({
          id,
          title,
          url,
          collection,
          heading,
        }));
      const safety =
        mode === "safety_critical"
          ? "Nếu xe có dấu hiệu mất an toàn, hãy dừng xe ở nơi an toàn và liên hệ cứu hộ; không tiếp tục chạy để thử lỗi.\n\n"
          : "";
      return {
        answer:
          safety +
          "Dịch vụ AI đang tạm gián đoạn nên tôi chưa thể phân tích câu hỏi. " +
          (links.length
            ? "Bạn có thể tham khảo các tài liệu liên quan trên website:\n" +
              links
                .map(
                  (s) => `- ${s.title.replace(/[\r\n\[\]]/g, " ")} [${s.id}]`,
                )
                .join("\n") +
              "\n\nVui lòng thử lại sau hoặc chọn Liên hệ xưởng bên dưới."
            : "Vui lòng thử lại sau hoặc chọn Liên hệ xưởng bên dưới."),
        sources: links,
        model: "source-links",
        mode,
        degraded: true,
        incomplete: true,
      };
    }
    throw error;
  }
}
