import { redactText } from "./privacy";

/**
 * Vinh Quang — EmDash to Gemini + Vectorize sync.
 *
 * Server-side only.
 *
 * IMPORTANT:
 * - Do not run parallel indexers for the same entry.
 * - Vectorize writes are asynchronous.
 * - Public search must verify D1 and live revision.
 */

import { extractScientificSections } from "./portable-text";

import { createTextChunks } from "./chunker";

import {
  createGeminiEmbedding,
  documentEmbeddingInput,
  GEMINI_EMBEDDING_MODEL,
} from "./gemini-embedding";

import { deleteChunkVectors, upsertChunkVector } from "./vectorize";

import { indexChatbotGraphChunk } from "./graph";

import {
  getNextPublishedDocument,
  isPublishedRevision,
  sourceTable,
  type ChatCollection,
} from "./extract-content";

export interface ChatbotBindings {
  DB: D1Database;
  VECTORIZE: VectorizeIndex;
  AI?: Ai;
  GEMINI_API_KEY?: string;
  CHATBOT_SYNC_TOKEN?: string;
}

export interface SyncOptions {
  collection: ChatCollection;
  locale: string;
  afterId: string;
  chunkOffset: number;
  chunkLimit: number;
  expectedRevisionId?: string;
  dryRun: boolean;
  origin: string;
  sourcePath: (collection: ChatCollection, slug: string) => string;
}

interface ExistingChunk {
  chunk_id: string;
  chunk_index: number;
  content_hash: string;
  source_revision_id: string | null;
}

const PREFIX: Record<ChatCollection, string> = {
  pages: "pg",
  posts: "po",
  products: "pr",
  services: "sv",
};

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function createChunkId(
  collection: ChatCollection,
  entryId: string,
  index: number,
  hash: string,
  locale: string,
): string {
  const localePrefix = locale === "en" ? "" : `${locale}-`;
  const id =
    localePrefix +
    `${PREFIX[collection]}-${entryId}-` +
    `${index.toString(36)}-${hash.slice(0, 16)}`;

  if (id.length > 64 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id)) {
    throw new Error("Invalid Vectorize chunk ID");
  }

  return id;
}

function makeSourceUrl(options: SyncOptions, slug: string): string {
  const pathname = options.sourcePath(options.collection, slug);

  if (!pathname.startsWith("/") || pathname.startsWith("//")) {
    throw new Error("sourcePath must return a local absolute pathname");
  }

  const origin = new URL(options.origin);

  if (!["http:", "https:"].includes(origin.protocol)) {
    throw new Error("Invalid site origin");
  }

  const url = new URL(pathname, origin);

  if (url.origin !== origin.origin) {
    throw new Error("Cross-origin citation URL rejected");
  }

  return url.toString();
}

function changedRevision(
  options: SyncOptions,
  entryId: string,
  message: string,
) {
  return {
    conflict: true as const,
    message,
    collection: options.collection,
    entryId,
    afterId: options.afterId,
    chunkOffset: 0,
  };
}

/**
 * Save chunk only when its source revision
 * remains published.
 *
 * Uses INSERT...SELECT...WHERE EXISTS so
 * revision validation and D1 write happen
 * within one SQL statement.
 */
async function saveLiveChunk(
  db: D1Database,
  collection: ChatCollection,
  doc: {
    id: string;
    slug: string;
    locale: string;
    title: string;
    revisionId: string;
  },
  part: {
    heading: string;
    body: string;
  },
  index: number,
  id: string,
  hash: string,
  sourceUrl: string,
): Promise<boolean> {
  const table = sourceTable(collection);

  const result = await db
    .prepare(
      `
    INSERT INTO chatbot_chunks (
      chunk_id,
      collection,
      entry_id,
      locale,
      slug,
      title,
      heading,
      body,
      source_url,
      chunk_index,
      content_hash,
      source_revision_id,
      indexed_at,
      updated_at
    )
    SELECT
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      datetime('now'),
      datetime('now')
    WHERE EXISTS (
      SELECT 1
      FROM ${table} e
      WHERE e.id = ?
        AND e.status = 'published'
        AND e.locale = ?
        AND e.deleted_at IS NULL
        AND e.live_revision_id = ?
    )
    ON CONFLICT (
      collection,
      entry_id,
      locale,
      chunk_index
    )
    DO UPDATE SET
      chunk_id = excluded.chunk_id,
      slug = excluded.slug,
      title = excluded.title,
      heading = excluded.heading,
      body = excluded.body,
      source_url = excluded.source_url,
      content_hash = excluded.content_hash,
      source_revision_id =
        excluded.source_revision_id,
      indexed_at = datetime('now'),
      updated_at = datetime('now')
  `,
    )
    .bind(
      id,
      collection,
      doc.id,
      doc.locale,
      doc.slug,
      doc.title,
      part.heading,
      part.body,
      sourceUrl,
      index,
      hash,
      doc.revisionId,
      doc.id,
      doc.locale,
      doc.revisionId,
    )
    .run();

  return result.meta.changes > 0;
}

/**
 * Synchronize one resumable batch.
 * Processes at most 4 chunks per request.
 */
export async function syncNextPublishedDocument(
  env: ChatbotBindings,
  options: SyncOptions,
) {
  const { collection, locale, afterId, chunkOffset, chunkLimit, dryRun } =
    options;

  if (
    !Number.isSafeInteger(chunkOffset) ||
    chunkOffset < 0 ||
    !Number.isSafeInteger(chunkLimit) ||
    chunkLimit < 1 ||
    chunkLimit > 4
  ) {
    throw new Error("chunkOffset must be >= 0 and chunkLimit must be 1-4");
  }

  if (chunkOffset > 0 && !options.expectedRevisionId) {
    return changedRevision(
      options,
      "",
      "expectedRevisionId required on resume",
    );
  }

  const document = await getNextPublishedDocument(
    env.DB,
    collection,
    locale,
    afterId,
  );

  if (!document) {
    return {
      done: true as const,
      collection,
      afterId,
      chunkOffset: 0,
      updated: 0,
      reused: 0,
      removed: 0,
      dryRun,
    };
  }

  if (chunkOffset > 0 && options.expectedRevisionId !== document.revisionId) {
    return changedRevision(
      options,
      document.id,
      "Published revision changed; restart from chunk 0",
    );
  }

  // Convert published Portable Text.
  const sections = extractScientificSections(document.content);

  if (
    document.excerpt &&
    !sections.some((section) => section.text.includes(document.excerpt))
  ) {
    sections.unshift({
      heading: "Tóm tắt",
      text: document.excerpt,
    });
  }

  if (document.structuredText)
    sections.unshift({
      heading: "Thông tin chính thức",
      text: document.structuredText,
    });
  if (!sections.length)
    sections.push({ heading: "Thông tin", text: document.title });
  const publicBusiness =
    collection === "products" ||
    collection === "services" ||
    (collection === "pages" &&
      ["lien-he", "cuu-ho-giao-thong"].includes(document.slug));
  document.title = redactText(document.title, publicBusiness);
  for (const section of sections) {
    section.text = redactText(section.text, publicBusiness);
    section.heading = redactText(section.heading, publicBusiness);
  }
  const chunks = createTextChunks(sections);

  if (!chunks.length) {
    return {
      collection,
      entryId: document.id,
      validationError: "No text extracted from published revision",
    };
  }

  if (chunkOffset >= chunks.length && chunkOffset !== 0) {
    return changedRevision(
      options,
      document.id,
      "Invalid chunkOffset; restart entry",
    );
  }

  const sourceUrl = makeSourceUrl(
    { ...options, sourcePath: () => document.publicPath },
    document.slug,
  );

  // Load existing indexed chunks.
  const old = await env.DB.prepare(
    `
    SELECT
      chunk_id,
      chunk_index,
      content_hash,
      source_revision_id
    FROM chatbot_chunks
    WHERE collection = ?
      AND entry_id = ?
      AND locale = ?
  `,
  )
    .bind(collection, document.id, locale)
    .all<ExistingChunk>();

  const existing = new Map(
    (old.results ?? []).map((row) => [row.chunk_index, row]),
  );

  const end = Math.min(chunks.length, chunkOffset + chunkLimit);

  let updated = 0;
  let reused = 0;
  let removed = 0;

  const cleanupWarnings: string[] = [];

  const preview: Array<{
    heading: string;
    characters: number;
    excerpt: string;
  }> = [];

  const live = () =>
    isPublishedRevision(
      env.DB,
      collection,
      document.id,
      document.revisionId,
      locale,
    );

  // Process current batch.
  for (let i = chunkOffset; i < end; i++) {
    const part = chunks[i];

    const input = documentEmbeddingInput(
      document.title,
      part.heading,
      part.body,
    );

    const hash = await sha256(
      JSON.stringify({
        model: GEMINI_EMBEDDING_MODEL,
        input,
        sourceUrl,
      }),
    );

    const id = createChunkId(collection, document.id, i, hash, locale);

    const previous = existing.get(i);

    const unchanged =
      previous?.chunk_id === id && previous.content_hash === hash;

    // Preview without external writes.
    if (dryRun) {
      if (unchanged) {
        reused++;
      } else {
        updated++;
      }

      preview.push({
        heading: part.heading,
        characters: part.body.length,
        excerpt: part.body.slice(0, 160),
      });

      continue;
    }

    if (!(await live())) {
      return changedRevision(
        options,
        document.id,
        "Entry unpublished or revision changed",
      );
    }

    // Reuse unchanged vectors.
    if (unchanged) {
      const saved = await saveLiveChunk(
        env.DB,
        collection,
        document,
        part,
        i,
        id,
        hash,
        sourceUrl,
      );

      if (!saved) {
        return changedRevision(
          options,
          document.id,
          "Revision changed before D1 update",
        );
      }

      await indexChatbotGraphChunk(env.DB, {
        chunkId: id,
        collection,
        entryId: document.id,
        locale,
        title: document.title,
        heading: part.heading,
        body: part.body,
        sourceRevisionId: document.revisionId,
      });

      reused++;
      continue;
    }

    // Generate new Gemini embedding.
    const vector = await createGeminiEmbedding(env.GEMINI_API_KEY ?? "", input);

    if (!(await live())) {
      return changedRevision(
        options,
        document.id,
        "Revision changed while Gemini was running",
      );
    }

    /**
     * Safe ordering:
     * 1. Queue new vector.
     * 2. Commit D1 chunk.
     * 3. Queue deletion of previous vector.
     */
    await upsertChunkVector(env.VECTORIZE, id, vector, collection, locale);

    const saved = await saveLiveChunk(
      env.DB,
      collection,
      document,
      part,
      i,
      id,
      hash,
      sourceUrl,
    );

    if (!saved) {
      return changedRevision(
        options,
        document.id,
        "Revision changed before D1 commit; retry this cursor",
      );
    }

    await indexChatbotGraphChunk(env.DB, {
      chunkId: id,
      collection,
      entryId: document.id,
      locale,
      title: document.title,
      heading: part.heading,
      body: part.body,
      sourceRevisionId: document.revisionId,
    });

    updated++;

    // Delete previous vector only AFTER D1 commit.
    if (previous && previous.chunk_id !== id) {
      try {
        await deleteChunkVectors(env.VECTORIZE, [previous.chunk_id]);
      } catch {
        cleanupWarnings.push(
          `Vector deletion should be reconciled: ${previous.chunk_id}`,
        );
      }
    }
  }

  const finishedEntry = end === chunks.length;

  // Remove obsolete trailing chunks.
  if (finishedEntry && !dryRun) {
    if (!(await live())) {
      return changedRevision(
        options,
        document.id,
        "Revision changed before trailing-chunk cleanup",
      );
    }

    for (const row of old.results ?? []) {
      if (row.chunk_index < chunks.length) {
        continue;
      }

      // Delete D1 first to prevent stale text retrieval.
      const result = await env.DB.prepare(
        `
        DELETE FROM chatbot_chunks
        WHERE chunk_id = ?
          AND collection = ?
          AND entry_id = ?
          AND locale = ?
      `,
      )
        .bind(row.chunk_id, collection, document.id, locale)
        .run();

      if (result.meta.changes > 0) {
        removed++;
      }

      try {
        await deleteChunkVectors(env.VECTORIZE, [row.chunk_id]);
      } catch {
        cleanupWarnings.push(
          `Vector deletion should be reconciled: ${row.chunk_id}`,
        );
      }
    }
  }

  return {
    done: false as const,
    collection,
    locale,
    entryId: document.id,
    title: document.title,
    sourceUrl,
    revisionId: document.revisionId,
    totalChunks: chunks.length,
    finishedEntry,
    afterId: finishedEntry ? document.id : afterId,
    chunkOffset: finishedEntry ? 0 : end,
    updated,
    reused,
    removed,
    dryRun,

    ...(dryRun ? { preview } : {}),

    ...(cleanupWarnings.length ? { cleanupWarnings } : {}),
  };
}

/**
 * Remove chunks whose source entry
 * is no longer published.
 *
 * Maximum 20 chunks per request.
 */
export async function pruneUnpublishedChunks(
  env: ChatbotBindings,
  collection: ChatCollection,
  locale: string,
  dryRun: boolean,
) {
  const table = sourceTable(collection);

  const scan = await env.DB.prepare(
    `
    SELECT c.chunk_id
    FROM chatbot_chunks c

    LEFT JOIN ${table} e
      ON e.id = c.entry_id
      AND e.locale = ?

    LEFT JOIN revisions r
      ON r.id = e.live_revision_id
      AND r.entry_id = e.id
      AND r.collection = ?

    WHERE c.collection = ?
      AND c.locale = ?
      AND (
        e.id IS NULL
        OR e.status <> 'published'
        OR e.deleted_at IS NOT NULL
        OR e.live_revision_id IS NULL
        OR r.id IS NULL
      )

    ORDER BY c.chunk_id
    LIMIT 20
  `,
  )
    .bind(locale, collection, collection, locale)
    .all<{ chunk_id: string }>();

  const ids = (scan.results ?? []).map((row) => row.chunk_id);

  let removed = 0;
  const cleanupWarnings: string[] = [];

  if (!dryRun) {
    for (const id of ids) {
      // Remove D1 record first.
      const result = await env.DB.prepare(
        `
        DELETE FROM chatbot_chunks
        WHERE chunk_id = ?
          AND collection = ?
          AND locale = ?
      `,
      )
        .bind(id, collection, locale)
        .run();

      if (result.meta.changes > 0) {
        removed++;
      }

      try {
        await deleteChunkVectors(env.VECTORIZE, [id]);
      } catch {
        cleanupWarnings.push(`Vector deletion should be reconciled: ${id}`);
      }
    }
  }

  return {
    collection,
    locale,
    dryRun,
    candidates: ids.length,
    removed,

    ...(cleanupWarnings.length ? { cleanupWarnings } : {}),
  };
}
