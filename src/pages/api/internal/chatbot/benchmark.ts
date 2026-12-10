import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  answerQuestion,
  json,
  readJSON,
  requireSyncAuth,
  resolveModel,
  type VQChatbotEnv,
} from "@queries/chatbot";
export const prerender = false;
// Authenticated evaluation only. Public customers cannot choose the model or bypass Turnstile.
export const POST: APIRoute = async ({ request }) => {
  const e = env as unknown as VQChatbotEnv;
  const deny = requireSyncAuth(request, e.CHATBOT_SYNC_TOKEN);
  if (deny) return deny;
  if (!e.GEMINI_API_KEY || !e.VECTORIZE)
    return json({ error: "Missing bindings" }, 503);
  try {
    const input = await readJSON(request, 4096);
    if (
      typeof input.question !== "string" ||
      input.question.length < 2 ||
      input.question.length > 1500
    )
      return json({ error: "Invalid benchmark question" }, 400);
    const model = resolveModel(input.model ?? e.CHATBOT_MODEL);
    const result = await answerQuestion(
      { ...e, CHATBOT_MODEL: model },
      input.question,
      [],
      true,
    );
    return json(result);
  } catch {
    return json(
      {
        error: "Benchmark request failed; check model access, quota and index",
      },
      503,
    );
  }
};
