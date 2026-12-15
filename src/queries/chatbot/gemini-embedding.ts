/**
 * Vinh Quang — Gemini Embedding 2 adapter.
 * Server only. Compatible with 768-dimensional Vectorize index.
 */

import { providerErrorReason } from "./provider-error";

export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 768;

export class GeminiEmbeddingError extends Error {
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;
  readonly providerReason: string | null;

  constructor(
    httpStatus: number,
    retryAfterSeconds: number | null = null,
    providerReason: string | null = null,
  ) {
    super(`Gemini Embedding returned HTTP ${httpStatus}`);
    this.name = "GeminiEmbeddingError";
    this.httpStatus = httpStatus;
    this.retryable = httpStatus === 429 || httpStatus >= 500;
    this.retryAfterSeconds = retryAfterSeconds;
    this.providerReason = providerReason;
  }
}

export function documentEmbeddingInput(
  title: string,
  heading: string,
  body: string,
): string {
  return `task: document retrieval | title: ${title} | section: ${heading} | text: ${body}`;
}

export function queryEmbeddingInput(question: string): string {
  return `task: question answering | query: ${question}`;
}

function retryAfterSeconds(value: string | null): number | null {
  if (!value) return null;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }

  const until = Date.parse(value);

  if (Number.isFinite(until)) {
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  }

  return null;
}

export async function createGeminiEmbedding(
  apiKey: string,
  input: string,
  options: {
    timeoutMs?: number;
  } = {},
): Promise<number[]> {
  if (!apiKey?.trim()) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  if (!input?.trim()) {
    throw new Error("Embedding input must not be empty");
  }

  const timeoutMs = options.timeoutMs ?? 25_000;

  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1_000 ||
    timeoutMs > 25_000
  ) {
    throw new Error("Embedding timeout must be between 1000 and 25000 ms");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBEDDING_MODEL}:embedContent`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },

      body: JSON.stringify({
        content: {
          parts: [
            {
              text: input,
            },
          ],
        },

        output_dimensionality: EMBEDDING_DIMENSIONS,
      }),

      signal: AbortSignal.timeout(timeoutMs),
    },
  );

  if (!response.ok) {
    const reason = await providerErrorReason(response);
    console.warn("[VQ chatbot] embedding unavailable", {
      status: response.status,
      reason,
    });

    throw new GeminiEmbeddingError(
      response.status,
      retryAfterSeconds(response.headers.get("retry-after")),
      reason,
    );
  }

  const data: unknown = await response.json();

  const values = (
    data as {
      embedding?: {
        values?: unknown;
      };
    }
  )?.embedding?.values;

  if (
    !Array.isArray(values) ||
    values.length !== EMBEDDING_DIMENSIONS ||
    !values.every((n: unknown) => typeof n === "number" && Number.isFinite(n))
  ) {
    throw new Error("Gemini did not return a finite 768-dimensional vector");
  }

  return values as number[];
}
