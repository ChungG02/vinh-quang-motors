import {
  PUBLIC_FAQ_QUESTIONS,
  normalizeCacheQuestion,
} from "./answer-cache.ts";

/** Only approved public wording can leave this query, never a visitor's raw text.
 * Rank saved, answered conversations in the last 30 days, one vote per
 * conversation and exact question. No synthetic counts or preview traffic.
 */
export async function readPopularQuestions(db: D1Database): Promise<string[]> {
  const approved = new Map(
    PUBLIC_FAQ_QUESTIONS.map((q) => [normalizeCacheQuestion(q), `${q}?`]),
  );
  const rows = await db
    .prepare(
      `SELECT question, conversation_id FROM chatbot_conversation_turns
    WHERE locale='vi' AND status='answered' AND incomplete=0
      AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')
    ORDER BY created_at DESC LIMIT 10000`,
    )
    .all<{ question: string; conversation_id: string }>();
  const votes = new Map<string, Set<string>>();
  for (const row of rows.results) {
    const key = normalizeCacheQuestion(row.question);
    if (!approved.has(key)) continue;
    const sessions = votes.get(key) ?? new Set<string>();
    sessions.add(row.conversation_id);
    votes.set(key, sessions);
  }
  return [...votes]
    .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0], "vi"))
    .slice(0, 4)
    .map(([key]) => approved.get(key)!);
}
