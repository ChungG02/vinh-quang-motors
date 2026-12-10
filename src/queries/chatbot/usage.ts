/**
 * Privacy-preserving chatbot model usage measurements.
 *
 * Only provider token counters and a SHA-256 question hash are stored. Raw
 * questions, answers, source excerpts, IP addresses and API keys never enter
 * the measurement table.
 */

export interface ChatbotTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatbotModelUsageInput {
  question: string;
  model: string;
  provider: string;
  locale: string;
  usage: ChatbotTokenUsage | null;
  usageComplete: boolean;
  durationMs: number;
  status: "success" | "fallback";
  finishReason: string | null;
  attemptCount: number;
  timedOut: boolean;
  truncated: boolean;
  sourceCount: number;
}

export interface ChatbotUsageSample {
  id: number;
  questionId: string;
  model: string;
  provider: string;
  locale: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  usageComplete: boolean;
  durationMs: number;
  status: "success" | "fallback";
  finishReason: string | null;
  attemptCount: number;
  timedOut: boolean;
  truncated: boolean;
  sourceCount: number;
  createdAt: string;
}

export interface ChatbotUsageSummary {
  model: string;
  provider: string | null;
  samples: number;
  successfulSamples: number;
  fallbackSamples: number;
  timeoutSamples: number;
  truncatedSamples: number;
  completeUsageSamples: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  averagePromptTokens: number | null;
  averageCompletionTokens: number | null;
  averageTotalTokens: number | null;
  averageDurationMs: number | null;
  samplesDetail: ChatbotUsageSample[];
}

function nonNegativeInteger(value: number, fallback = 0): number {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function normalizedQuestion(question: string): string {
  return question
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("und");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function recordChatbotModelUsage(
  database: D1Database,
  input: ChatbotModelUsageInput,
): Promise<void> {
  const questionHash = await sha256Hex(normalizedQuestion(input.question));
  const usage = input.usage;
  const usageComplete = Boolean(input.usageComplete && usage);

  await database
    .prepare(
      `
    INSERT INTO chatbot_model_usage (
      request_id,
      question_hash,
      model,
      provider,
      locale,
      prompt_tokens,
      completion_tokens,
      total_tokens,
      usage_complete,
      duration_ms,
      status,
      finish_reason,
      attempt_count,
      timed_out,
      truncated,
      source_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .bind(
      crypto.randomUUID(),
      questionHash,
      input.model,
      input.provider,
      input.locale,
      usage?.promptTokens ?? null,
      usage?.completionTokens ?? null,
      usage?.totalTokens ?? null,
      usageComplete ? 1 : 0,
      nonNegativeInteger(input.durationMs),
      input.status,
      input.finishReason,
      Math.max(1, nonNegativeInteger(input.attemptCount, 1)),
      input.timedOut ? 1 : 0,
      input.truncated ? 1 : 0,
      nonNegativeInteger(input.sourceCount),
    )
    .run();
}

function average(total: number, count: number): number | null {
  return count > 0 ? Math.round((total / count) * 100) / 100 : null;
}

export function summarizeChatbotUsage(
  model: string,
  samples: readonly ChatbotUsageSample[],
): ChatbotUsageSummary {
  const tokenSamples = samples.filter(
    (sample) =>
      sample.promptTokens !== null &&
      sample.completionTokens !== null &&
      sample.totalTokens !== null,
  );
  const promptTokens = tokenSamples.reduce(
    (total, sample) => total + (sample.promptTokens ?? 0),
    0,
  );
  const completionTokens = tokenSamples.reduce(
    (total, sample) => total + (sample.completionTokens ?? 0),
    0,
  );
  const totalTokens = tokenSamples.reduce(
    (total, sample) => total + (sample.totalTokens ?? 0),
    0,
  );
  const durationMs = samples.reduce(
    (total, sample) => total + sample.durationMs,
    0,
  );

  return {
    model,
    provider: samples[0]?.provider ?? null,
    samples: samples.length,
    successfulSamples: samples.filter((sample) => sample.status === "success")
      .length,
    fallbackSamples: samples.filter((sample) => sample.status === "fallback")
      .length,
    timeoutSamples: samples.filter((sample) => sample.timedOut).length,
    truncatedSamples: samples.filter((sample) => sample.truncated).length,
    completeUsageSamples: samples.filter((sample) => sample.usageComplete)
      .length,
    promptTokens,
    completionTokens,
    totalTokens,
    averagePromptTokens: average(promptTokens, tokenSamples.length),
    averageCompletionTokens: average(completionTokens, tokenSamples.length),
    averageTotalTokens: average(totalTokens, tokenSamples.length),
    averageDurationMs: average(durationMs, samples.length),
    samplesDetail: [...samples],
  };
}

export function sharedQuestionCount(
  first: readonly ChatbotUsageSample[],
  second: readonly ChatbotUsageSample[],
): number {
  const firstQuestions = new Set(first.map((sample) => sample.questionId));

  return new Set(
    second
      .map((sample) => sample.questionId)
      .filter((questionId) => firstQuestions.has(questionId)),
  ).size;
}
