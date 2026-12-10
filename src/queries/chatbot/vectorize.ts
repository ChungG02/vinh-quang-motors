// Upsert embedding vào Vectorize

/**
 * Vinh Quang chatbot — Cloudflare Vectorize V2 adapter.
 *
 * - Vectorize stores embeddings and chunk IDs.
 * - D1 chatbot_chunks stores text and source URLs.
 * - Keyword retrieval is owned by hybrid-search.ts, not this adapter.
 * - This module is server-side only.
 */

import { EMBEDDING_DIMENSIONS } from "./gemini-embedding.ts";
import type { ChatCollection } from "./extract-content.ts";

const MAX_VECTOR_ID_BYTES = 64;
const DELETE_BATCH_SIZE = 20;
const MAX_TOP_K = 20;

/**
 * Verify the Vectorize binding is available.
 */
function requireIndex(index: VectorizeIndex | undefined): VectorizeIndex {
  if (!index) {
    throw new Error("VECTORIZE binding is missing from this Worker");
  }

  return index;
}

/**
 * Validate a stable chunk ID.
 *
 * Cloudflare Vectorize supports IDs up to 64 bytes.
 * The indexing pipeline uses safe ASCII IDs.
 */
function assertChunkId(value: string): void {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_VECTOR_ID_BYTES ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)
  ) {
    throw new Error(
      "Invalid chunk_id: expected a safe ID of at most 64 ASCII bytes",
    );
  }
}

/**
 * Verify embedding dimensions and numerical values.
 */
function assertEmbedding(values: readonly number[]): void {
  if (
    !Array.isArray(values) ||
    values.length !== EMBEDDING_DIMENSIONS ||
    !values.every(
      (value) =>
        typeof value === "number" &&
        Number.isFinite(value) &&
        Number.isFinite(Math.fround(value)),
    )
  ) {
    throw new Error(`Expected ${EMBEDDING_DIMENSIONS} finite embedding values`);
  }
}

/**
 * Insert or update one chunk vector.
 *
 * Using upsert means the same chunk ID can be
 * indexed again after its content changes.
 *
 * IMPORTANT:
 * Vectorize V2 processes mutations asynchronously.
 * A successful response means the mutation was
 * accepted, not necessarily searchable immediately.
 */
export async function upsertChunkVector(
  index: VectorizeIndex,
  chunkId: string,
  values: number[],
  collection: ChatCollection,
  locale: string,
): Promise<void> {
  const binding = requireIndex(index);

  assertChunkId(chunkId);
  assertEmbedding(values);

  if (!["pages", "posts", "products", "services"].includes(collection)) {
    throw new Error("Invalid collection for chatbot vector");
  }

  await binding.upsert([
    {
      id: chunkId,
      values,
      metadata: {
        collection,
        locale,
      },
    },
  ]);
}

/**
 * Queue deletion of obsolete vectors.
 *
 * Used when:
 * - An EmDash entry is unpublished.
 * - An entry is deleted.
 * - The number of chunks decreases after editing.
 *
 * Repeated IDs are removed before deletion.
 */
export async function deleteChunkVectors(
  index: VectorizeIndex,
  chunkIds: string[],
): Promise<void> {
  if (chunkIds.length === 0) {
    return;
  }

  const binding = requireIndex(index);

  const ids = Array.from(new Set(chunkIds));

  ids.forEach(assertChunkId);

  for (let offset = 0; offset < ids.length; offset += DELETE_BATCH_SIZE) {
    await binding.deleteByIds(ids.slice(offset, offset + DELETE_BATCH_SIZE));
  }
}

/**
 * Semantic search for the nearest chunk IDs.
 *
 * The matching IDs must be resolved against
 * D1 chatbot_chunks to obtain the actual text.
 *
 * Similarity thresholds are intentionally
 * handled by the later search layer.
 */
export async function searchChunkVectors(
  index: VectorizeIndex,
  queryEmbedding: number[],
  locale: string,
  topK = 8,
): Promise<VectorizeMatches> {
  const binding = requireIndex(index);

  assertEmbedding(queryEmbedding);

  if (!Number.isInteger(topK) || topK < 1 || topK > MAX_TOP_K) {
    throw new Error(`topK must be an integer between 1 and ${MAX_TOP_K}`);
  }

  return binding.query(queryEmbedding, {
    topK,
    returnValues: false,
    returnMetadata: "none",
    filter: { locale },
  });
}
