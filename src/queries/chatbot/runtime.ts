import type { ScheduledChatbotBindings } from "./scheduled-sync";
export interface VQChatbotEnv extends ScheduledChatbotBindings {
  CHATBOT_ENABLED?: string;
  CHATBOT_ALLOW_PARTIAL_INDEX?: string;
  CHATBOT_PREVIEW_ENABLED?: string;
  CHATBOT_PREVIEW_TOKEN?: string;
  CHATBOT_MODEL?: string;
  CHATBOT_THINKING_LEVEL?: string;
  CHATBOT_TURNSTILE_SITE_KEY?: string;
  CHATBOT_TURNSTILE_SECRET?: string;
  CHATBOT_RATE_LIMIT?: {
    limit(input: { key: string }): Promise<{ success: boolean }>;
  };
  CHATBOT_SAVE_HISTORY?: string;
  CHATBOT_RETENTION_DAYS?: string;
  CHATBOT_DAILY_LIMIT?: string;
}
export function originOf(env: VQChatbotEnv): string {
  const origin = new URL(
    env.EMDASH_SITE_URL ?? "https://vinhquang.chungg02.workers.dev",
  );
  if (origin.protocol !== "https:" || origin.username || origin.password)
    throw new Error("Invalid site URL");
  return origin.origin;
}
export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
export async function readJSON(
  request: Request,
  max = 16000,
): Promise<Record<string, unknown>> {
  if (
    !/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") ?? "",
    )
  )
    throw new Error("JSON required");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  let size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new Error("Body too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("Invalid JSON");
  return parsed as Record<string, unknown>;
}
export async function verifyTurnstile(
  secret: string,
  token: string,
  origin: string,
): Promise<boolean> {
  if (!secret || !token || token.length > 2048) return false;
  const r = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(10000),
    },
  );
  const data = (await r.json()) as {
    success?: boolean;
    hostname?: string;
    action?: string;
  };
  return (
    r.ok &&
    data.success === true &&
    data.hostname === new URL(origin).hostname &&
    data.action === "vq_chat"
  );
}
export async function purgeHistory(env: VQChatbotEnv): Promise<void> {
  const n = Math.max(1, Math.min(90, Number(env.CHATBOT_RETENTION_DAYS) || 30));
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM chatbot_conversation_turns WHERE id IN (SELECT id FROM chatbot_conversation_turns WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now',?) LIMIT 200)`,
    ).bind(`-${n} days`),
    env.DB.prepare(
      `DELETE FROM chatbot_conversations WHERE NOT EXISTS (SELECT 1 FROM chatbot_conversation_turns t WHERE t.conversation_id=chatbot_conversations.id AND t.locale=chatbot_conversations.locale) AND updated_at < strftime('%Y-%m-%dT%H:%M:%fZ','now',?)`,
    ).bind(`-${n} days`),
    env.DB.prepare(
      `DELETE FROM chatbot_model_usage WHERE id IN (SELECT id FROM chatbot_model_usage WHERE created_at<datetime('now',?) LIMIT 200)`,
    ).bind(`-${n} days`),
  ]);
}

export async function reservePublicBudget(env: VQChatbotEnv): Promise<boolean> {
  const n = Number(env.CHATBOT_DAILY_LIMIT ?? "200");
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000)
    throw new Error("Invalid daily limit");
  const row = await env.DB.prepare(
    `INSERT INTO chatbot_daily_budget(day,used) VALUES(date('now'),1)
 ON CONFLICT(day) DO UPDATE SET used=used+1 WHERE used < ? RETURNING used`,
  )
    .bind(n)
    .first<{ used: number }>();
  return !!row;
}
export async function initialIndexReady(
  env: VQChatbotEnv,
  allowPartial = false,
): Promise<boolean> {
  // The route explicitly opts in for internal preview or an approved partial launch.
  if (allowPartial) {
    const chunk = await env.DB.prepare(
      `SELECT chunk_id FROM chatbot_chunks WHERE locale='vi' LIMIT 1`,
    ).first();
    return !!chunk;
  }
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM chatbot_sync_cursors WHERE locale='vi' AND cycle_count>0`,
  ).first<{ n: number }>();
  const chunk = await env.DB.prepare(
    `SELECT chunk_id FROM chatbot_chunks WHERE locale='vi' LIMIT 1`,
  ).first();
  return row?.n === 4 && !!chunk;
}
