import { answerQuestion, cleanHistory } from "./answer-service";
import { withAnswerCache, sha256, cachePolicy } from "./answer-cache";
import { readKnowledgeVersion } from "./answer-cache-knowledge";
import { classify, dynamicInstructions } from "./instructions";
import { resolveModel } from "./gemini-answer";
import { originOf, type VQChatbotEnv } from "./runtime";

export interface VQAnswerCacheEnv extends VQChatbotEnv {
  CHATBOT_CACHE?: KVNamespace;
  CHATBOT_ANSWER_CACHE_ENABLED?: string;
  CHATBOT_ANSWER_CACHE_GENERATION?: string;
}
/** Public API only. Benchmark keeps calling the original answerQuestion. */
export async function answerQuestionWithCache(
  env: VQAnswerCacheEnv,
  question: string,
  rawHistory: unknown,
) {
  const history = cleanHistory(rawHistory);
  const hasHistory =
    rawHistory !== undefined &&
    (!Array.isArray(rawHistory) || rawHistory.length > 0);
  const generate = () => answerQuestion(env, question, history);
  const enabled =
    env.CHATBOT_ANSWER_CACHE_ENABLED === "true" && !!env.CHATBOT_CACHE;
  if (!enabled || !cachePolicy(question, hasHistory)) {
    return {
      ...(await generate()),
      cacheStatus: "BYPASS" as const,
      cacheStored: false,
      cacheReason: enabled ? "question_not_eligible" : "disabled",
    };
  }
  const mode = classify(question);
  const instructionHash = await sha256(dynamicInstructions(mode));
  return withAnswerCache({
    enabled,
    kv: env.CHATBOT_CACHE,
    question,
    hasHistory,
    origin: originOf(env),
    model: resolveModel(env.CHATBOT_MODEL),
    thinking: env.CHATBOT_THINKING_LEVEL ?? "",
    instructionHash,
    generation: env.CHATBOT_ANSWER_CACHE_GENERATION ?? "1",
    mode,
    knowledge: () =>
      readKnowledgeVersion(env.DB, env.CHATBOT_ALLOW_PARTIAL_INDEX === "true"),
    generate,
  });
}
