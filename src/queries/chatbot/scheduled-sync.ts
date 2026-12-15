/**
 * Incremental multilingual chatbot indexing for Cloudflare Cron Triggers.
 *
 * One bounded chunk batch is processed per selected locale/collection cursor.
 * Cursor rotation prevents any large collection from starving other locales.
 */

import { GeminiEmbeddingError } from "./gemini-embedding";
import { syncNextPublishedDocument, type ChatbotBindings } from "./sync";
import { runGraphBackfillBatch } from "./graph";
import type { ChatCollection } from "./extract-content";

// At the configured 5-minute cadence, cap cron at 576 embedding requests/day.
// Provider quotas vary by project; manual sync also consumes the same quota.
const MAX_BATCHES_PER_TICK = 2;
const MAX_GRAPH_BACKFILL_BATCHES_PER_TICK = 3;
const RESCAN_DELAY_HOURS = 24;

export interface ScheduledChatbotBindings extends ChatbotBindings {
  EMDASH_SITE_URL?: string;
  CHATBOT_SYNC_ENABLED?: string;
}

export interface ScheduledChatbotSyncOptions {
  origin: string;
  batches?: number;
  graphBackfill?: boolean;
  sourcePath: (
    locale: string,
    collection: ChatCollection,
    slug: string,
  ) => string;
}

interface SyncCursor {
  locale: string;
  collection: ChatCollection;
  after_id: string;
  chunk_offset: number;
  expected_revision_id: string | null;
}

async function nextCursor(db: D1Database): Promise<SyncCursor | null> {
  return db
    .prepare(
      `
    UPDATE chatbot_sync_cursors
    SET lease_until = datetime('now', '+5 minutes')
    WHERE (locale, collection) = (
      SELECT locale, collection
      FROM chatbot_sync_cursors
      WHERE next_run_at <= datetime('now')
        AND (lease_until IS NULL OR lease_until <= datetime('now'))
      ORDER BY updated_at ASC, locale ASC, collection ASC
      LIMIT 1
    )
    RETURNING
      locale,
      collection,
      after_id,
      chunk_offset,
      expected_revision_id
  `,
    )
    .first<SyncCursor>();
}

async function saveProgress(
  db: D1Database,
  cursor: SyncCursor,
  progress: {
    afterId: string;
    chunkOffset: number;
    expectedRevisionId?: string | null;
    lastError?: string | null;
  },
): Promise<void> {
  await db
    .prepare(
      `
    UPDATE chatbot_sync_cursors
    SET after_id = ?,
        chunk_offset = ?,
        expected_revision_id = ?,
        lease_until = NULL,
        last_error = ?,
        updated_at = datetime('now')
    WHERE locale = ? AND collection = ?
  `,
    )
    .bind(
      progress.afterId,
      progress.chunkOffset,
      progress.expectedRevisionId ?? null,
      progress.lastError ?? null,
      cursor.locale,
      cursor.collection,
    )
    .run();
}

async function completeCycle(
  db: D1Database,
  cursor: SyncCursor,
): Promise<void> {
  await db
    .prepare(
      `
    UPDATE chatbot_sync_cursors
    SET after_id = '',
        chunk_offset = 0,
        expected_revision_id = NULL,
        next_run_at = datetime('now', ?),
        lease_until = NULL,
        cycle_count = cycle_count + 1,
        last_error = NULL,
        updated_at = datetime('now')
    WHERE locale = ? AND collection = ?
  `,
    )
    .bind(`+${RESCAN_DELAY_HOURS} hours`, cursor.locale, cursor.collection)
    .run();
}

async function deferFailure(
  db: D1Database,
  cursor: SyncCursor,
  message: string,
  delaySeconds = 600,
): Promise<void> {
  await db
    .prepare(
      `
    UPDATE chatbot_sync_cursors
    SET next_run_at = datetime('now', ?),
        lease_until = NULL,
        last_error = ?,
        updated_at = datetime('now')
    WHERE locale = ? AND collection = ?
  `,
    )
    .bind(
      `+${delaySeconds} seconds`,
      message.slice(0, 200),
      cursor.locale,
      cursor.collection,
    )
    .run();
}

/** Run a bounded multilingual indexing tick. */
export async function runScheduledChatbotSync(
  bindings: ScheduledChatbotBindings,
  options: ScheduledChatbotSyncOptions,
): Promise<void> {
  if (!bindings.DB) {
    console.warn("[chatbot cron] D1 binding is unavailable");
    return;
  }

  if (options.graphBackfill)
    try {
      for (
        let batch = 0;
        batch < MAX_GRAPH_BACKFILL_BATCHES_PER_TICK;
        batch++
      ) {
        const graph = await runGraphBackfillBatch(bindings.DB);
        if (graph.processed > 0 || graph.completedCycle) {
          console.log("[chatbot cron] Graph backfill progress", graph);
        }
        if (graph.processed === 0 || graph.completedCycle) break;
      }
    } catch (error) {
      console.warn("[chatbot cron] Graph backfill deferred", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
    }

  if (!bindings.VECTORIZE || !bindings.GEMINI_API_KEY) {
    console.warn("[chatbot cron] Required bindings are unavailable");
    return;
  }

  const origin = new URL(options.origin).origin;

  for (
    let batch = 0;
    batch < Math.max(1, Math.min(4, options.batches ?? MAX_BATCHES_PER_TICK));
    batch++
  ) {
    const cursor = await nextCursor(bindings.DB);
    if (!cursor) return;

    try {
      const result = await syncNextPublishedDocument(bindings, {
        collection: cursor.collection,
        locale: cursor.locale,
        afterId: cursor.after_id,
        chunkOffset: cursor.chunk_offset,
        chunkLimit: 1,
        expectedRevisionId: cursor.expected_revision_id ?? undefined,
        dryRun: false,
        origin,
        sourcePath: (collection, slug) =>
          options.sourcePath(cursor.locale, collection, slug),
      });

      if ("conflict" in result) {
        await saveProgress(bindings.DB, cursor, {
          afterId: result.afterId,
          chunkOffset: 0,
          lastError: result.message,
        });
        continue;
      }

      if ("validationError" in result) {
        await saveProgress(bindings.DB, cursor, {
          afterId: result.entryId ?? cursor.after_id,
          chunkOffset: 0,
          lastError: result.validationError,
        });
        continue;
      }

      if (result.done) {
        await completeCycle(bindings.DB, cursor);
        console.log("[chatbot cron] Locale collection cycle complete", {
          locale: cursor.locale,
          collection: cursor.collection,
        });
        continue;
      }

      await saveProgress(bindings.DB, cursor, {
        afterId: result.afterId,
        chunkOffset: result.chunkOffset,
        expectedRevisionId: result.finishedEntry ? null : result.revisionId,
      });
    } catch (error) {
      const message =
        error instanceof GeminiEmbeddingError
          ? `Gemini HTTP ${error.httpStatus}${error.providerReason ? ` (${error.providerReason})` : ""}`
          : error instanceof Error
            ? error.message
            : "Unknown sync failure";

      const delay =
        error instanceof GeminiEmbeddingError
          ? Math.min(
              86400,
              Math.max(600, Math.ceil(error.retryAfterSeconds ?? 0)),
            )
          : 600;
      await deferFailure(bindings.DB, cursor, message, delay);
      console.warn("[chatbot cron] Batch deferred", {
        locale: cursor.locale,
        collection: cursor.collection,
        message,
      });

      // Quota or provider failures usually affect every cursor in this tick.
      break;
    }
  }
}
