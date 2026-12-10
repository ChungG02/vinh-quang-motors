/** Public chat transcript storage; independent of RAG and model usage metrics.
 * IDs group anonymous conversations only; they are NOT authorization credentials.
 * No historical messages supplied by a browser are trusted or imported.
 */
export const CONVERSATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseConversationId(value: unknown): string {
  // Older clients without an ID remain functional, with one conversation per request.
  if (value === undefined) return crypto.randomUUID();
  if (typeof value !== "string" || !CONVERSATION_ID_PATTERN.test(value)) {
    throw new Error("conversationId must be a UUID v4");
  }
  return value.toLowerCase();
}

export interface ConversationTurnInput {
  conversationId: string;
  locale: string;
  question: string;
}

export interface ConversationTurnHandle {
  id: string;
  conversationId: string;
  locale: string;
}

export type ConversationOutcome =
  | {
      status: "answered";
      answer: string;
      sources: unknown;
      model: unknown;
      degraded: boolean;
      incomplete: boolean;
    }
  | { status: "error"; httpStatus: number };

/** Persist only citation metadata, not retrieved excerpts or internal diagnostics. */
export function serializeConversationSources(value: unknown): string {
  if (!Array.isArray(value)) return "[]";
  return JSON.stringify(
    value.slice(0, 32).flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const source = item as Record<string, unknown>;
      if (typeof source.url !== "string" || source.url.length > 2000) return [];
      try {
        const url = new URL(source.url);
        if (
          !["https:", "http:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          return [];
      } catch {
        return [];
      }
      return [
        {
          id: typeof source.id === "number" ? source.id : null,
          title:
            typeof source.title === "string"
              ? source.title.slice(0, 1000)
              : null,
          heading:
            typeof source.heading === "string"
              ? source.heading.slice(0, 500)
              : null,
          url: source.url,
          collection:
            typeof source.collection === "string"
              ? source.collection.slice(0, 100)
              : null,
        },
      ];
    }),
  );
}

/** D1 batch is atomic: the conversation and question are created together. */
export async function beginConversationTurn(
  database: D1Database,
  input: ConversationTurnInput,
): Promise<ConversationTurnHandle> {
  const id = crypto.randomUUID();
  await database.batch([
    database
      .prepare(
        `INSERT INTO chatbot_conversations (id, locale) VALUES (?, ?)
      ON CONFLICT(id, locale) DO UPDATE SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(input.conversationId, input.locale),
    database
      .prepare(
        `INSERT INTO chatbot_conversation_turns (id, conversation_id, locale, question)
      VALUES (?, ?, ?, ?)`,
      )
      .bind(id, input.conversationId, input.locale, input.question),
  ]);
  return { id, conversationId: input.conversationId, locale: input.locale };
}

/** Only server-created turns can be completed. A repeated completion cannot overwrite an answer. */
export async function finishConversationTurn(
  database: D1Database,
  turn: ConversationTurnHandle,
  outcome: ConversationOutcome,
): Promise<void> {
  const answered = outcome.status === "answered";
  await database.batch([
    database
      .prepare(
        `UPDATE chatbot_conversation_turns SET status = ?, answer = ?, sources_json = ?, model = ?,
      degraded = ?, incomplete = ?, http_status = ?, completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND conversation_id = ? AND locale = ? AND status = 'pending'`,
      )
      .bind(
        outcome.status,
        answered ? outcome.answer : null,
        answered ? serializeConversationSources(outcome.sources) : "[]",
        answered && typeof outcome.model === "string"
          ? outcome.model.slice(0, 200)
          : null,
        answered && outcome.degraded ? 1 : 0,
        answered && outcome.incomplete ? 1 : 0,
        answered ? 200 : outcome.httpStatus,
        turn.id,
        turn.conversationId,
        turn.locale,
      ),
    database
      .prepare(
        `UPDATE chatbot_conversations SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND locale = ?`,
      )
      .bind(turn.conversationId, turn.locale),
  ]);
}
