import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  requireSyncAuth,
  json,
  originOf,
  publicSourcePath,
  runScheduledChatbotSync,
  CONTENT_COLLECTIONS,
  sourceTable,
  type VQChatbotEnv,
} from "@queries/chatbot";
export const prerender = false;
async function status(e: VQChatbotEnv) {
  const cursors = await e.DB.prepare(
    "SELECT locale,collection,after_id,chunk_offset,cycle_count,next_run_at,last_error FROM chatbot_sync_cursors ORDER BY collection",
  ).all();
  const coverage = [];
  for (const collection of CONTENT_COLLECTIONS) {
    const filter =
      collection === "pages"
        ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'"
        : collection === "services"
          ? "AND COALESCE(json_extract(r.data,'$.enabled'),0) IN (1,'true')"
          : "";
    const row = await e.DB.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN EXISTS (SELECT 1 FROM chatbot_chunks c WHERE c.entry_id=e.id AND c.collection=? AND c.locale='vi' AND c.source_revision_id=e.live_revision_id) THEN 1 ELSE 0 END) AS indexed FROM ${sourceTable(collection)} e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection=? WHERE e.status='published' AND e.deleted_at IS NULL AND e.locale='vi' ${filter}`,
    )
      .bind(collection, collection)
      .first<{ total: number; indexed: number }>();
    coverage.push({
      collection,
      total: row?.total ?? 0,
      indexed: row?.indexed ?? 0,
    });
  }
  const chunks = await e.DB.prepare(
    "SELECT COUNT(*) AS n FROM chatbot_chunks WHERE locale='vi'",
  ).first<{ n: number }>();
  return {
    cursors: cursors.results,
    coverage,
    chunks: chunks?.n ?? 0,
    note: "indexed means at least one current chunk; confirm cursor cycle and errors before launch",
  };
}
export const GET: APIRoute = async ({ request }) => {
  const e = env as unknown as VQChatbotEnv;
  const deny = requireSyncAuth(request, e.CHATBOT_SYNC_TOKEN);
  if (deny) return deny;
  try {
    return json(await status(e));
  } catch {
    return json({ error: "Index status unavailable" }, 503);
  }
};
export const POST: APIRoute = async ({ request }) => {
  const e = env as unknown as VQChatbotEnv;
  const deny = requireSyncAuth(request, e.CHATBOT_SYNC_TOKEN);
  if (deny) return deny;
  if (!e.VECTORIZE || !e.GEMINI_API_KEY)
    return json({ error: "Missing bindings" }, 503);
  try {
    await runScheduledChatbotSync(e, {
      origin: originOf(e),
      sourcePath: (_locale, collection, slug) =>
        publicSourcePath(collection, slug),
      batches: 1,
    });
    return json(await status(e));
  } catch {
    return json({ error: "Sync failed" }, 503);
  }
};
