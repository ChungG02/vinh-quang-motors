import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  answerQuestionWithCache,
  readPopularQuestions,
  answerQuestion,
  cleanHistory,
  requireSyncAuth,
  beginConversationTurn,
  finishConversationTurn,
  json,
  originOf,
  parseConversationId,
  readJSON,
  redactText,
  verifyTurnstile,
  readChatVerification,
  issueChatVerification,
  reservePublicBudget,
  initialIndexReady,
  resolveModel,
  type VQAnswerCacheEnv,
  type ConversationTurnHandle,
} from "@queries/chatbot";
export const prerender = false;
// A separate secret protects internal review. Never accept sync tokens or URL tokens.
function authorizedPreview(request: Request, e: VQAnswerCacheEnv): boolean {
  return (
    e.CHATBOT_PREVIEW_ENABLED === "true" &&
    request.headers.has("authorization") &&
    requireSyncAuth(request, e.CHATBOT_PREVIEW_TOKEN) === null
  );
}
// Only return allowlisted diagnostic codes, never raw provider errors, prompts or secrets.
function previewFailureCode(error: unknown): string {
  if (!(error instanceof Error)) return "UNKNOWN";
  const message = error.message;
  const provider = /^Gemini generation HTTP (\d{3})(?: \(([A-Z_]+)\))?$/.exec(
    message,
  );
  if (provider)
    return `GEMINI_GENERATION_HTTP_${provider[1]}${provider[2] ? `_${provider[2]}` : ""}`;
  if (error.name === "TimeoutError" || error.name === "AbortError")
    return "REQUEST_TIMEOUT";
  if (message.startsWith("Gemini incomplete:")) return "GEMINI_INCOMPLETE";
  if (message === "Invalid citation IDs") return "INVALID_CITATIONS";
  if (message === "Invalid answer" || message === "Invalid answer schema")
    return "INVALID_ANSWER_FORMAT";
  if (error instanceof SyntaxError) return "INVALID_JSON";
  if (
    /D1_ERROR|SQLITE_|too many SQL variables|no such (?:table|column)/i.test(
      message,
    )
  )
    return "D1_QUERY_ERROR";
  if (
    error instanceof TypeError &&
    /fetch failed|network|failed to fetch/i.test(message)
  )
    return "NETWORK_ERROR";
  return "ANSWER_PIPELINE_ERROR";
}
export const GET: APIRoute = async ({ request }) => {
  const e = env as unknown as VQAnswerCacheEnv;
  const preview = authorizedPreview(request, e);
  if (request.headers.has("authorization") && !preview)
    return json({ error: "Phiên review không hợp lệ hoặc đã tắt." }, 401);
  if (preview) {
    let enabled = false;
    if (e.GEMINI_API_KEY && e.CHATBOT_RATE_LIMIT && e.VECTORIZE)
      try {
        resolveModel(e.CHATBOT_MODEL);
        enabled = await initialIndexReady(e, true);
      } catch {}
    return json({ enabled, siteKey: "", saveHistory: false, preview: true });
  }
  const configured =
    e.CHATBOT_ENABLED === "true" &&
    !!e.GEMINI_API_KEY &&
    !!e.CHATBOT_TURNSTILE_SECRET &&
    !!e.CHATBOT_TURNSTILE_SITE_KEY &&
    !!e.CHATBOT_RATE_LIMIT &&
    !!e.VECTORIZE;
  let enabled = false;
  let knowledgeUpdating = false;
  if (configured)
    try {
      resolveModel(e.CHATBOT_MODEL);
      const complete = await initialIndexReady(e);
      enabled =
        complete ||
        (e.CHATBOT_ALLOW_PARTIAL_INDEX === "true" &&
          (await initialIndexReady(e, true)));
      knowledgeUpdating = enabled && !complete;
    } catch {}
  return json({
    enabled,
    siteKey: enabled ? e.CHATBOT_TURNSTILE_SITE_KEY : "",
    saveHistory: e.CHATBOT_SAVE_HISTORY === "true",
    knowledgeUpdating,
    popularQuestions: enabled
      ? await readPopularQuestions(e.DB).catch(() => [])
      : [],
    verification: enabled
      ? await readChatVerification(
          request,
          e.CHATBOT_TURNSTILE_SECRET,
          originOf(e),
        )
      : null,
  });
};
export const POST: APIRoute = async ({ request }) => {
  const e = env as unknown as VQAnswerCacheEnv;
  const preview = authorizedPreview(request, e);
  if (request.headers.has("authorization") && !preview)
    return json({ error: "Phiên review không hợp lệ hoặc đã tắt." }, 401);
  if (
    (!preview && e.CHATBOT_ENABLED !== "true") ||
    !e.GEMINI_API_KEY ||
    (!preview && !e.CHATBOT_TURNSTILE_SECRET) ||
    (!preview && !e.CHATBOT_TURNSTILE_SITE_KEY) ||
    !e.CHATBOT_RATE_LIMIT ||
    !e.VECTORIZE
  )
    return json({ error: "Trợ lý AI chưa sẵn sàng." }, 503);
  if (request.headers.get("origin") !== originOf(e))
    return json({ error: "Nguồn yêu cầu không hợp lệ." }, 403);
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return json({ error: "Không xác minh được kết nối." }, 403);
  try {
    if (!(await e.CHATBOT_RATE_LIMIT.limit({ key: ip })).success)
      return json(
        { error: "Bạn đã gửi quá nhiều câu hỏi. Vui lòng thử lại sau." },
        429,
      );
  } catch {
    return json({ error: "Hệ thống bảo vệ chưa sẵn sàng." }, 503);
  }
  let data: Record<string, unknown>;
  let id: string;
  try {
    // Six 1,200-character history items plus a 1,500-character question can
    // exceed 16 KB in UTF-8 (Vietnamese/emoji). Keep a bounded byte limit.
    data = await readJSON(request, 40000);
    id = parseConversationId(data.conversationId);
  } catch {
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  }
  if (data.locale !== undefined && data.locale !== "vi")
    return json({ error: "Hiện chỉ hỗ trợ tiếng Việt." }, 400);
  const q = typeof data.question === "string" ? data.question.trim() : "";
  if (q.length < 2 || q.length > 1500)
    return json({ error: "Vui lòng nhập câu hỏi từ 2 đến 1500 ký tự." }, 400);
  let verification = preview
    ? null
    : await readChatVerification(
        request,
        e.CHATBOT_TURNSTILE_SECRET,
        originOf(e),
      );
  if (verification?.conversationId !== id) verification = null;
  let sessionCookie: string | undefined;
  const reply = (body: Record<string, unknown>, status = 200) => {
    const response = json(
      { ...body, ...(!preview ? { verification } : {}) },
      status,
    );
    if (sessionCookie) response.headers.set("Set-Cookie", sessionCookie);
    return response;
  };
  try {
    if (!preview && !verification) {
      if (
        !(await verifyTurnstile(
          e.CHATBOT_TURNSTILE_SECRET ?? "",
          typeof data.turnstileToken === "string" ? data.turnstileToken : "",
          originOf(e),
        ))
      )
        return reply(
          {
            error: "Xác minh hết hạn. Vui lòng thử lại.",
            verificationRequired: true,
          },
          403,
        );
      const issued = await issueChatVerification(
        e.CHATBOT_TURNSTILE_SECRET!,
        originOf(e),
        id,
      );
      verification = issued.verification;
      sessionCookie = issued.cookie;
    }
    resolveModel(e.CHATBOT_MODEL);
  } catch {
    return reply(
      { error: "Không thể xác minh hoặc cấu hình AI chưa sẵn sàng." },
      503,
    );
  }
  try {
    if (
      !(await initialIndexReady(
        e,
        preview || e.CHATBOT_ALLOW_PARTIAL_INDEX === "true",
      ))
    )
      return reply({ error: "Dữ liệu trợ lý chưa sẵn sàng." }, 503);
    if (!(await reservePublicBudget(e)))
      return reply(
        {
          error:
            "Trợ lý đã đạt giới hạn câu hỏi trong ngày. Vui lòng liên hệ xưởng.",
        },
        429,
      );
  } catch {
    return reply({ error: "Hệ thống tiếp nhận chưa sẵn sàng." }, 503);
  }
  let turn: ConversationTurnHandle | undefined;
  const save =
    !preview && e.CHATBOT_SAVE_HISTORY === "true";
  try {
    // History is an optional enhancement; a storage outage must not discard
    // a useful answer or cause another paid generation when the user retries.
    if (save) {
      try {
        turn = await beginConversationTurn(e.DB, {
          conversationId: id,
          locale: "vi",
          question: redactText(q),
        });
      } catch {
        console.warn("[VQ chatbot] history unavailable");
      }
    }
    const result = preview
      ? {
          ...(await answerQuestion(e, q, cleanHistory(data.history))),
          cacheStatus: "BYPASS" as const,
          cacheStored: false,
          cacheReason: "internal_preview",
        }
      : await answerQuestionWithCache(e, q, data.history);
    let saved = false;
    if (turn) {
      try {
        await finishConversationTurn(e.DB, turn, {
          status: "answered",
          answer: redactText(result.answer),
          sources: result.sources,
          model: result.model,
          degraded: result.degraded,
          incomplete: result.incomplete,
        });
        saved = true;
      } catch {
        console.warn("[VQ chatbot] history completion unavailable");
      }
    }
    const response = reply({
      ...result,
      conversationId: id,
      saved,
      ...(preview ? { preview: true } : {}),
    });
    response.headers.set("X-Chatbot-Cache", result.cacheStatus);
    return response;
  } catch (error) {
    if (turn)
      await finishConversationTurn(e.DB, turn, {
        status: "error",
        httpStatus: 503,
      }).catch(() => {});
    const failureCode = previewFailureCode(error);
    const diagnostic = preview ? failureCode : undefined;
    console.warn("[VQ chatbot] request failed", {
      name: error instanceof Error ? error.name : "unknown",
      diagnostic: failureCode,
    });
    const message =
      "Hiện chưa thể tạo câu trả lời đáng tin cậy. Vui lòng thử lại hoặc sử dụng trang Liên hệ.";
    return reply(
      {
        error: diagnostic ? `${message} [Review: ${diagnostic}]` : message,
        ...(diagnostic ? { diagnostic } : {}),
      },
      503,
    );
  }
};
