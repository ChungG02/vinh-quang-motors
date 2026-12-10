/**
 * Vinh Quang — Gemini Embedding 2 adapter.
 * Server only. Compatible with 768-dimensional Vectorize index.
 */

export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";
export const EMBEDDING_DIMENSIONS = 768;

export class GeminiEmbeddingError extends Error {
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;

  constructor(httpStatus: number, retryAfterSeconds: number | null = null) {
    super(`Gemini Embedding returned HTTP ${httpStatus}`);
    this.name = "GeminiEmbeddingError";
    this.httpStatus = httpStatus;
    this.retryable = httpStatus === 429 || httpStatus >= 500;
    this.retryAfterSeconds = retryAfterSeconds;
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

/**
 * Log Google's error without exposing API credentials.
 *
 * Never log request payload, API key or embeddings.
 */
async function logProviderError(
  response: Response,
  apiKey: string,
): Promise<void> {
  let providerStatus = "UNKNOWN";
  let providerMessage = "No upstream error message";

  try {
    const raw = await response.text();
    const parsed: unknown = JSON.parse(raw);

    if (parsed && typeof parsed === "object" && "error" in parsed) {
      const info = (parsed as { error?: unknown }).error;

      if (info && typeof info === "object") {
        const data = info as {
          status?: unknown;
          message?: unknown;
        };

        if (typeof data.status === "string") {
          providerStatus = data.status;
        }

        if (typeof data.message === "string") {
          providerMessage = data.message;
        }
      }
    }
  } catch {
    providerMessage = "Upstream error response is not JSON";
  }

  providerMessage = providerMessage
    .replaceAll(apiKey, "[REDACTED]")
    .replace(/AIza[\w-]{25,}/g, "[REDACTED]")
    .slice(0, 400);

  console.error("[Vinh Quang Gemini Embedding] Google API error", {
    model: GEMINI_EMBEDDING_MODEL,
    httpStatus: response.status,
    providerStatus,
    // Do not log upstream messages; they may echo user text.
  });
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
    await logProviderError(response, apiKey);

    throw new GeminiEmbeddingError(
      response.status,
      retryAfterSeconds(response.headers.get("retry-after")),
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
