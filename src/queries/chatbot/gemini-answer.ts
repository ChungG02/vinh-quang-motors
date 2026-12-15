import { dynamicInstructions, type AutomotiveMode } from "./instructions";
import type {
  SelectedEvidenceContext,
  SelectedEvidenceSource,
} from "./evidence";
import type { ChatbotTokenUsage } from "./usage";
import { providerErrorReason } from "./provider-error";
export const MODELS = [
  "gemini-3.5-flash",
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
] as const;
export function resolveModel(model: unknown): string {
  const v = typeof model === "string" ? model : "gemini-3.5-flash";
  if (!(MODELS as readonly string[]).includes(v))
    throw new Error("CHATBOT_MODEL không hợp lệ");
  return v;
}
export interface GeneratedAnswer {
  answer: string;
  sources: SelectedEvidenceSource[];
  usage: ChatbotTokenUsage | null;
  finishReason: string;
  model: string;
}
export function validateAnswer(
  raw: string,
  sources: SelectedEvidenceSource[],
): { answer: string; sources: SelectedEvidenceSource[] } {
  const parsed: unknown = JSON.parse(
    raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""),
  );
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid answer");
  const obj = parsed as { answer?: unknown; usedSourceIds?: unknown };
  if (
    typeof obj.answer !== "string" ||
    !obj.answer.trim() ||
    obj.answer.length > 18000 ||
    !Array.isArray(obj.usedSourceIds)
  )
    throw new Error("Invalid answer schema");
  const ids = obj.usedSourceIds as unknown[];
  const allowed = new Set(sources.map((s) => s.id));
  const refs = [...obj.answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  if (
    refs.some((id) => !allowed.has(id)) ||
    ids.some((id) => typeof id !== "number" || !allowed.has(id)) ||
    refs.some((id) => !ids.includes(id)) ||
    ids.some((id) => !refs.includes(id as number))
  )
    throw new Error("Invalid citation IDs");
  // URLs are supplied only by server; no model-generated links.
  const answer = obj.answer
    .replace(/https?:\/\/[^\s<>]+/giu, "[xem nguồn bên dưới]")
    .trim();
  return { answer, sources: sources.filter((s) => refs.includes(s.id)) };
}
export async function generateAnswer(input: {
  apiKey: string;
  model: string;
  thinking?: string;
  mode: AutomotiveMode;
  question: string;
  history: unknown;
  contexts: SelectedEvidenceContext[];
  sources: SelectedEvidenceSource[];
}): Promise<GeneratedAnswer> {
  const model = resolveModel(input.model);
  const level = input.thinking?.toUpperCase();
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": input.apiKey,
      },
      signal: AbortSignal.timeout(65000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: dynamicInstructions(input.mode) }],
        },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: JSON.stringify({
                  question: input.question,
                  history: input.history,
                  evidence: input.contexts,
                }),
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
          ...(level && ["LOW", "MEDIUM", "HIGH", "MINIMAL"].includes(level)
            ? { thinkingConfig: { thinkingLevel: level } }
            : {}),
        },
      }),
    },
  );
  if (!response.ok) {
    const reason = await providerErrorReason(response);
    throw new Error(
      `Gemini generation HTTP ${response.status}${reason ? ` (${reason})` : ""}`,
    );
  }
  const data = (await response.json()) as {
    modelVersion?: string;
    candidates?: {
      finishReason?: string;
      content?: { parts?: { text?: string; thought?: boolean }[] };
    }[];
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      thoughtsTokenCount?: number;
      totalTokenCount?: number;
    };
  };
  const c = data.candidates?.[0];
  if (c?.finishReason !== "STOP")
    throw new Error(`Gemini incomplete: ${c?.finishReason ?? "unknown"}`);
  const raw =
    c.content?.parts
      ?.filter((p) => !p.thought)
      .map((p) => p.text ?? "")
      .join("") ?? "";
  const checked = validateAnswer(raw, input.sources);
  const u = data.usageMetadata;
  const usage =
    typeof u?.promptTokenCount === "number" &&
    typeof u?.totalTokenCount === "number"
      ? {
          promptTokens: u.promptTokenCount,
          completionTokens:
            (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
          totalTokens: u.totalTokenCount,
        }
      : null;
  return {
    ...checked,
    usage,
    finishReason: "STOP",
    model: data.modelVersion || model,
  };
}
