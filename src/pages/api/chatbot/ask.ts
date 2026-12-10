import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  answerQuestionWithCache,
  beginConversationTurn,
  finishConversationTurn,
  json,
  originOf,
  parseConversationId,
  readJSON,
  redactText,
  verifyTurnstile,
  reservePublicBudget,
  initialIndexReady,
  resolveModel,
  type VQAnswerCacheEnv,
  type ConversationTurnHandle,
} from "@queries/chatbot";
export const prerender = false;
export const GET: APIRoute = async () => {
  const e = env as unknown as VQAnswerCacheEnv;
  const configured =
    e.CHATBOT_ENABLED === "true" &&
    !!e.GEMINI_API_KEY &&
    !!e.CHATBOT_TURNSTILE_SECRET &&
    !!e.CHATBOT_TURNSTILE_SITE_KEY &&
    !!e.CHATBOT_RATE_LIMIT &&
    !!e.VECTORIZE;
  let enabled = false;
  if (configured)
    try {
      enabled = await initialIndexReady(e);
    } catch {}
  return json({
    enabled,
    siteKey: enabled ? e.CHATBOT_TURNSTILE_SITE_KEY : "",
    saveHistory: e.CHATBOT_SAVE_HISTORY === "true",
  });
};
export const POST: APIRoute = async ({ request }) => {
  const e = env as unknown as VQAnswerCacheEnv;
  if (
    e.CHATBOT_ENABLED !== "true" ||
    !e.GEMINI_API_KEY ||
    !e.CHATBOT_TURNSTILE_SECRET ||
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
    data = await readJSON(request);
    id = parseConversationId(data.conversationId);
  } catch {
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  }
  if (data.locale !== undefined && data.locale !== "vi")
    return json({ error: "Hiện chỉ hỗ trợ tiếng Việt." }, 400);
  const q = typeof data.question === "string" ? data.question.trim() : "";
  if (q.length < 2 || q.length > 1500)
    return json({ error: "Vui lòng nhập câu hỏi từ 2 đến 1500 ký tự." }, 400);
  if (typeof data.turnstileToken !== "string")
    return json({ error: "Vui lòng xác minh bảo mật." }, 403);
  try {
    if (
      !(await verifyTurnstile(
        e.CHATBOT_TURNSTILE_SECRET,
        data.turnstileToken,
        originOf(e),
      ))
    )
      return json({ error: "Xác minh hết hạn. Vui lòng thử lại." }, 403);
    resolveModel(e.CHATBOT_MODEL);
  } catch {
    return json(
      { error: "Không thể xác minh hoặc cấu hình AI chưa sẵn sàng." },
      503,
    );
  }
  try {
    if (!(await initialIndexReady(e)))
      return json({ error: "Dữ liệu trợ lý chưa sẵn sàng." }, 503);
    if (!(await reservePublicBudget(e)))
      return json(
        {
          error:
            "Trợ lý đã đạt giới hạn câu hỏi trong ngày. Vui lòng liên hệ xưởng.",
        },
        429,
      );
  } catch {
    return json({ error: "Hệ thống tiếp nhận chưa sẵn sàng." }, 503);
  }
  let turn: ConversationTurnHandle | undefined;
  const save = e.CHATBOT_SAVE_HISTORY === "true" && data.consent === true;
  try {
    if (save)
      turn = await beginConversationTurn(e.DB, {
        conversationId: id,
        locale: "vi",
        question: redactText(q),
      });
    const result = await answerQuestionWithCache(e, q, data.history);
    if (turn)
      await finishConversationTurn(e.DB, turn, {
        status: "answered",
        answer: redactText(result.answer),
        sources: result.sources,
        model: result.model,
        degraded: result.degraded,
        incomplete: result.incomplete,
      });
    const response = json({ ...result, conversationId: id, saved: !!turn });
    response.headers.set("X-Chatbot-Cache", result.cacheStatus);
    return response;
  } catch (error) {
    if (turn)
      await finishConversationTurn(e.DB, turn, {
        status: "error",
        httpStatus: 503,
      }).catch(() => {});
    console.warn("[VQ chatbot] request failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return json(
      {
        error:
          "Hiện chưa thể tạo câu trả lời đáng tin cậy. Vui lòng thử lại hoặc sử dụng trang Liên hệ.",
      },
      503,
    );
  }
};
