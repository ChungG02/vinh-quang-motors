/**
 * Vinh Quang chatbot hybrid retrieval.
 *
 * Locale-aware retrieval:
 * - Cloudflare Vectorize supplies semantic candidates.
 * - D1 FTS5 supplies BM25 keyword candidates.
 * - D1 graph traversal supplies entity/relation candidates.
 * - Weighted Reciprocal Rank Fusion combines ranks without mixing raw scales.
 * - D1/EmDash live revision checks reject stale or unpublished chunks.
 */

import {
  isChatCollection,
  sourceTable,
  type ChatCollection,
} from "./extract-content.ts";

import { searchChunkVectors } from "./vectorize.ts";
import { searchGraphChunks, type GraphSearchResult } from "./graph.ts";

const MAX_BRANCH_RESULTS = 20;
const MAX_FUSED_RESULTS = MAX_BRANCH_RESULTS * 2;
const MAX_KEYWORD_TERMS = 24;
const MAX_STRICT_KEYWORD_TERMS = 8;
const MAX_KEYWORD_TERM_LENGTH = 64;

const QUERY_STOP_WORDS = new Set([
  "a",
  "about",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "could",
  "describe",
  "did",
  "do",
  "does",
  "explain",
  "find",
  "for",
  "from",
  "give",
  "had",
  "has",
  "have",
  "how",
  "i",
  "in",
  "into",
  "is",
  "it",
  "may",
  "me",
  "number",
  "of",
  "on",
  "or",
  "our",
  "please",
  "should",
  "that",
  "the",
  "their",
  "there",
  "these",
  "they",
  "this",
  "to",
  "total",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  // Vietnamese (folded without diacritics).
  "ban",
  "bao",
  "cai",
  "cho",
  "co",
  "cua",
  "duoc",
  "giai",
  "gi",
  "khong",
  "la",
  "mot",
  "nay",
  "nhung",
  "the",
  "thich",
  "toi",
  "ve",
  // French, German and Spanish question words.
  "avec",
  "comment",
  "dans",
  "de",
  "des",
  "du",
  "est",
  "la",
  "le",
  "les",
  "pour",
  "quel",
  "quelle",
  "une",
  "un",
  "der",
  "die",
  "das",
  "ein",
  "eine",
  "fur",
  "ist",
  "mit",
  "sind",
  "und",
  "was",
  "wie",
  "welche",
  "como",
  "del",
  "el",
  "en",
  "es",
  "las",
  "los",
  "para",
  "que",
  "una",
]);

export const HYBRID_RRF_K = 60;

export interface RankedSearchMatch {
  id: string;
  score: number;
}

export interface HybridRankedCandidate {
  chunkId: string;
  score: number;
  rerankScore: number | null;
  lexicalCoverage: number | null;
  vectorRank: number | null;
  keywordRank: number | null;
  graphRank: number | null;
  vectorScore: number | null;
  keywordScore: number | null;
  graphScore: number | null;
}

export interface HybridChunk {
  chunkId: string;
  collection: ChatCollection;
  entryId: string;
  title: string;
  heading: string | null;
  text: string;
  url: string;
  sourceRevisionId: string;
  chunkIndex: number;
  score: number;
  rrfScore: number;
  lexicalCoverage: number | null;
  vectorRank: number | null;
  keywordRank: number | null;
  graphRank: number | null;
  vectorScore: number | null;
  keywordScore: number | null;
  graphScore: number | null;
}

export interface HybridSearchDiagnostics {
  mode:
    | "hybrid-graph"
    | "hybrid"
    | "graph-vector"
    | "graph-keyword"
    | "graph-only"
    | "vector-only"
    | "keyword-only"
    | "none";
  vectorMatches: number;
  keywordMatches: number;
  graphMatches: number;
  graphMatchedEntities: number;
  graphDirectMatches: number;
  graphExpandedMatches: number;
  graphUnavailable: boolean;
  strictKeywordMatches: number;
  fusedCandidates: number;
  verifiedCandidates: number;
  skippedCandidates: number;
  rerankedCandidates: number;
  rrfK: number;
}

export interface HybridSearchResult {
  results: HybridChunk[];
  diagnostics: HybridSearchDiagnostics;
}

interface ChunkRow {
  chunk_id: string;
  collection: string;
  entry_id: string;
  title: string;
  heading: string | null;
  body: string;
  source_url: string;
  source_revision_id: string | null;
  chunk_index: number;
}

interface KeywordRow {
  id: string;
  score: number;
}

interface KeywordSearchResult {
  matches: RankedSearchMatch[];
  strictMatches: number;
}

interface PublishedChunkRow {
  chunk_id: string;
}

export interface HybridRerankDocument {
  title: string;
  heading: string | null;
  body: string;
}

function foldedStopWord(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("en");
}

function assertLimit(value: number, name: string, max: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
}

/**
 * Convert untrusted question text into literal FTS terms.
 *
 * Only Unicode letters and numbers reach MATCH. Quoting every term prevents
 * user input from becoming FTS5 operators or column filters.
 */
export function extractKeywordTerms(question: string): string[] {
  const terms = question
    .normalize("NFKC")
    .replace(/[đĐ]/g, "d")
    .match(/[\p{L}\p{N}]+/gu);

  if (!terms) {
    return [];
  }

  const unique: string[] = [];
  const seen = new Set<string>();

  for (const raw of terms) {
    const term = raw.slice(0, MAX_KEYWORD_TERM_LENGTH);

    const key = term.toLocaleLowerCase("en");

    if (
      seen.has(key) ||
      QUERY_STOP_WORDS.has(foldedStopWord(key)) ||
      (/^\p{L}$/u.test(key) && key !== "x")
    ) {
      continue;
    }

    seen.add(key);
    unique.push(term);

    if (unique.length >= MAX_KEYWORD_TERMS) {
      break;
    }
  }

  return unique;
}

export function buildKeywordMatchQuery(question: string): string | null {
  const terms = extractKeywordTerms(question);

  if (terms.length === 0) {
    return null;
  }

  return terms.map((term) => `"${term}"`).join(" OR ");
}

/**
 * Prefer documents containing all meaningful terms when the query is short
 * enough. The loose OR query remains available as recall-oriented fallback.
 */
export function buildStrictKeywordMatchQuery(question: string): string | null {
  const terms = extractKeywordTerms(question).slice(
    0,
    MAX_STRICT_KEYWORD_TERMS,
  );

  if (terms.length < 2) {
    return null;
  }

  return terms.map((term) => `"${term}"`).join(" AND ");
}

function uniqueFiniteMatches(
  matches: readonly RankedSearchMatch[],
): RankedSearchMatch[] {
  const seen = new Set<string>();
  const result: RankedSearchMatch[] = [];

  for (const match of matches) {
    if (!match.id || !Number.isFinite(match.score) || seen.has(match.id)) {
      continue;
    }

    seen.add(match.id);
    result.push(match);
  }

  return result;
}

/**
 * Fuse semantic and keyword result ranks with deterministic tie-breaking.
 */
export function fuseHybridRanks(
  vectorMatches: readonly RankedSearchMatch[],
  keywordMatches: readonly RankedSearchMatch[],
  graphMatches: readonly RankedSearchMatch[] = [],
  rrfK = HYBRID_RRF_K,
): HybridRankedCandidate[] {
  if (!Number.isSafeInteger(rrfK) || rrfK < 1 || rrfK > 1000) {
    throw new Error("rrfK must be an integer between 1 and 1000");
  }

  const fused = new Map<string, HybridRankedCandidate>();

  const add = (
    branch: "vector" | "keyword" | "graph",
    matches: readonly RankedSearchMatch[],
  ) => {
    uniqueFiniteMatches(matches).forEach((match, index) => {
      const rank = index + 1;

      const current = fused.get(match.id) ?? {
        chunkId: match.id,
        score: 0,
        rerankScore: null,
        lexicalCoverage: null,
        vectorRank: null,
        keywordRank: null,
        graphRank: null,
        vectorScore: null,
        keywordScore: null,
        graphScore: null,
      };

      const branchWeight = branch === "graph" ? 0.9 : 1;
      current.score += branchWeight / (rrfK + rank);

      if (branch === "vector") {
        current.vectorRank = rank;
        current.vectorScore = match.score;
      } else if (branch === "keyword") {
        current.keywordRank = rank;
        current.keywordScore = match.score;
      } else {
        current.graphRank = rank;
        current.graphScore = match.score;
      }

      fused.set(match.id, current);
    });
  };

  add("vector", vectorMatches);
  add("keyword", keywordMatches);
  add("graph", graphMatches);

  return [...fused.values()].sort((a, b) => {
    const score = b.score - a.score;

    if (score !== 0) {
      return score;
    }

    const branchesA =
      Number(a.vectorRank !== null) +
      Number(a.keywordRank !== null) +
      Number(a.graphRank !== null);

    const branchesB =
      Number(b.vectorRank !== null) +
      Number(b.keywordRank !== null) +
      Number(b.graphRank !== null);

    if (branchesA !== branchesB) {
      return branchesB - branchesA;
    }

    const bestA = Math.min(
      a.vectorRank ?? Number.POSITIVE_INFINITY,
      a.keywordRank ?? Number.POSITIVE_INFINITY,
      a.graphRank ?? Number.POSITIVE_INFINITY,
    );

    const bestB = Math.min(
      b.vectorRank ?? Number.POSITIVE_INFINITY,
      b.keywordRank ?? Number.POSITIVE_INFINITY,
      b.graphRank ?? Number.POSITIVE_INFINITY,
    );

    return bestA - bestB || a.chunkId.localeCompare(b.chunkId);
  });
}

function searchableTokens(value: string): string[] {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .replace(/[đĐ]/g, "d")
      .toLocaleLowerCase("vi")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function termCoverage(terms: string[], haystack: Set<string>): number {
  if (terms.length === 0) {
    return 0;
  }

  let matches = 0;

  for (const term of terms) {
    if (haystack.has(term)) {
      matches++;
    }
  }

  return matches / terms.length;
}

/**
 * Rerank fused candidates using exact phrase and term coverage signals.
 *
 * This is intentionally deterministic and bounded. It strengthens title and
 * heading matches without replacing semantic candidates that have no lexical
 * overlap with the question.
 */
export function rerankHybridCandidates(
  question: string,
  candidates: readonly HybridRankedCandidate[],
  documents: ReadonlyMap<string, HybridRerankDocument>,
): HybridRankedCandidate[] {
  const rawTerms = extractKeywordTerms(question);
  const terms = rawTerms.map((term) => foldedStopWord(term));

  const importantTerms = rawTerms
    .filter(
      (term) =>
        /\d/u.test(term) ||
        (term.length >= 2 &&
          term.length <= 10 &&
          /\p{Lu}/u.test(term) &&
          term === term.toLocaleUpperCase("en")),
    )
    .map((term) => foldedStopWord(term));

  const phrase = terms.join(" ");

  return candidates
    .map((candidate) => {
      const document = documents.get(candidate.chunkId);
      const branchCount =
        Number(candidate.vectorRank !== null) +
        Number(candidate.keywordRank !== null) +
        Number(candidate.graphRank !== null);
      const consensusBoost =
        branchCount === 3 ? 0.012 : branchCount === 2 ? 0.006 : 0;

      if (!document || terms.length === 0) {
        return {
          ...candidate,
          lexicalCoverage: 0,
          rerankScore: candidate.score + consensusBoost,
        };
      }

      const titleTokens = searchableTokens(document.title);
      const headingTokens = searchableTokens(document.heading ?? "");
      const bodyTokens = searchableTokens(document.body);

      const titleText = titleTokens.join(" ");
      const headingText = headingTokens.join(" ");
      const bodyText = bodyTokens.join(" ");

      const titleCoverage = termCoverage(terms, new Set(titleTokens));
      const headingCoverage = termCoverage(terms, new Set(headingTokens));
      const bodyCoverage = termCoverage(terms, new Set(bodyTokens));

      const allTokens = new Set([
        ...titleTokens,
        ...headingTokens,
        ...bodyTokens,
      ]);

      const importantCoverage = termCoverage(importantTerms, allTokens);

      const lexicalCoverage = Math.min(
        1,
        titleCoverage * 0.45 +
          headingCoverage * 0.25 +
          bodyCoverage * 0.2 +
          importantCoverage * 0.1,
      );

      let boost = lexicalCoverage * 0.04 + consensusBoost;

      if (titleCoverage === 1) boost += 0.012;
      if (headingCoverage === 1) boost += 0.006;
      if (importantTerms.length > 0 && importantCoverage === 1) {
        boost += 0.006;
      }

      if (phrase.length > 1) {
        if (titleText.includes(phrase)) boost += 0.012;
        if (headingText.includes(phrase)) boost += 0.006;
        if (bodyText.includes(phrase)) boost += 0.002;
      }

      return {
        ...candidate,
        lexicalCoverage,
        rerankScore: candidate.score + boost,
      };
    })
    .sort((a, b) => {
      return (
        (b.rerankScore ?? b.score) - (a.rerankScore ?? a.score) ||
        b.score - a.score ||
        a.chunkId.localeCompare(b.chunkId)
      );
    });
}

async function runKeywordQuery(
  db: D1Database,
  matchQuery: string,
  locale: string,
  topK: number,
): Promise<RankedSearchMatch[]> {
  const result = await db
    .prepare(
      `
    SELECT
      c.chunk_id AS id,
      bm25(
        chatbot_chunks_fts,
        6.0,
        3.0,
        1.0
      ) AS score
    FROM chatbot_chunks_fts

    INNER JOIN chatbot_chunks c
      ON c.rowid = chatbot_chunks_fts.rowid

    WHERE chatbot_chunks_fts MATCH ?
      AND c.locale = ?

    ORDER BY score ASC, c.chunk_id ASC
    LIMIT ?
  `,
    )
    .bind(matchQuery, locale, topK)
    .all<KeywordRow>();

  return (result.results ?? [])
    .filter(
      (row) =>
        typeof row.id === "string" &&
        row.id.length > 0 &&
        Number.isFinite(row.score),
    )
    .map((row) => ({
      id: row.id,
      score: row.score,
    }));
}

async function searchChunkKeywords(
  db: D1Database,
  question: string,
  locale: string,
  topK: number,
): Promise<KeywordSearchResult> {
  assertLimit(topK, "keywordTopK", MAX_BRANCH_RESULTS);

  const looseQuery = buildKeywordMatchQuery(question);

  if (!looseQuery) {
    return {
      matches: [],
      strictMatches: 0,
    };
  }

  const strictQuery = buildStrictKeywordMatchQuery(question);

  const [strict, loose] = await Promise.all([
    strictQuery
      ? runKeywordQuery(db, strictQuery, locale, topK)
      : Promise.resolve<RankedSearchMatch[]>([]),
    runKeywordQuery(db, looseQuery, locale, topK),
  ]);

  const matches: RankedSearchMatch[] = [];
  const seen = new Set<string>();

  for (const match of [...strict, ...loose]) {
    if (seen.has(match.id)) continue;

    seen.add(match.id);
    matches.push(match);

    if (matches.length >= topK) break;
  }

  return {
    matches,
    strictMatches: strict.length,
  };
}

async function loadChunkRows(
  db: D1Database,
  ids: string[],
  locale: string,
): Promise<Map<string, ChunkRow>> {
  if (ids.length === 0) {
    return new Map();
  }

  const placeholders = ids.map(() => "?").join(", ");

  const result = await db
    .prepare(
      `
    SELECT
      chunk_id,
      collection,
      entry_id,
      title,
      heading,
      body,
      source_url,
      source_revision_id,
      chunk_index
    FROM chatbot_chunks
    WHERE locale = ?
      AND chunk_id IN (${placeholders})
  `,
    )
    .bind(locale, ...ids)
    .all<ChunkRow>();

  return new Map((result.results ?? []).map((row) => [row.chunk_id, row]));
}

async function publishedChunkIds(
  db: D1Database,
  rows: Iterable<ChunkRow>,
  locale: string,
): Promise<Set<string>> {
  const groups = new Map<ChatCollection, string[]>();

  for (const row of rows) {
    if (!isChatCollection(row.collection) || !row.source_revision_id) {
      continue;
    }

    const ids = groups.get(row.collection) ?? [];
    ids.push(row.chunk_id);
    groups.set(row.collection, ids);
  }

  const checks = [...groups].map(async ([collection, ids]) => {
    const table = sourceTable(collection);
    const placeholders = ids.map(() => "?").join(", ");

    const result = await db
      .prepare(
        `
        SELECT c.chunk_id
        FROM chatbot_chunks c

        INNER JOIN ${table} e
          ON e.id = c.entry_id
          AND e.locale = ?

        INNER JOIN revisions r
          ON r.id = e.live_revision_id
          AND r.entry_id = e.id
          AND r.collection = ?

        WHERE c.collection = ?
          AND c.locale = ?
          AND c.chunk_id IN (${placeholders})
          AND c.source_revision_id IS NOT NULL
          AND e.status = 'published'
          AND e.deleted_at IS NULL
          ${collection === "pages" ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'" : ""}
          ${collection === "services" ? "AND COALESCE(json_extract(r.data, '$.enabled'), 0) IN (1, 'true')" : ""}
          AND e.live_revision_id =
            c.source_revision_id
      `,
      )
      .bind(locale, collection, collection, locale, ...ids)
      .all<PublishedChunkRow>();

    return (result.results ?? []).map((row) => row.chunk_id);
  });

  const published = await Promise.all(checks);

  return new Set(published.flat());
}

type SafeGraphSearchResult = GraphSearchResult & {
  unavailable: boolean;
};

async function safeGraphSearch(
  db: D1Database,
  question: string,
  locale: string,
  topK: number,
): Promise<SafeGraphSearchResult> {
  try {
    return {
      ...(await searchGraphChunks(db, question, locale, topK)),
      unavailable: false,
    };
  } catch (error) {
    // Graph is an optional retrieval enhancement. FTS5 and Vectorize remain
    // available during migrations or a transient D1 graph failure.
    console.warn("[chatbot graph] Retrieval unavailable", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return {
      matches: [],
      matchedEntities: 0,
      directMatches: 0,
      expandedMatches: 0,
      unavailable: true,
    };
  }
}

function retrievalMode(
  vectorCount: number,
  keywordCount: number,
  graphCount: number,
): HybridSearchDiagnostics["mode"] {
  const vector = vectorCount > 0;
  const keyword = keywordCount > 0;
  const graph = graphCount > 0;

  if (vector && keyword && graph) return "hybrid-graph";
  if (vector && keyword) return "hybrid";
  if (vector && graph) return "graph-vector";
  if (keyword && graph) return "graph-keyword";
  if (graph) return "graph-only";
  if (keyword) return "keyword-only";
  if (vector) return "vector-only";
  return "none";
}

/**
 * Search Vectorize, FTS5 and the D1 graph, then return only current published
 * chunks in the requested locale.
 */
export async function searchHybridChunks(
  db: D1Database,
  index: VectorizeIndex,
  question: string,
  queryEmbedding: number[] | null,
  options: {
    locale: string;
    topK?: number;
    maxResults?: number;
  },
): Promise<HybridSearchResult> {
  const topK = options.topK ?? 20;
  const maxResults = options.maxResults ?? 20;
  const { locale } = options;

  assertLimit(topK, "topK", MAX_BRANCH_RESULTS);

  assertLimit(maxResults, "maxResults", MAX_FUSED_RESULTS);

  const [vectorMatches, keywordSearch, graphSearch] = await Promise.all([
    queryEmbedding
      ? searchChunkVectors(index, queryEmbedding, locale, topK)
          .then((response) =>
            response.matches.map((match) => ({
              id: match.id,
              score: match.score,
            })),
          )
          .catch(() => [])
      : Promise.resolve<RankedSearchMatch[]>([]),

    searchChunkKeywords(db, question, locale, topK),

    safeGraphSearch(db, question, locale, topK),
  ]);

  const keywordMatches = keywordSearch.matches;
  const graphMatches = graphSearch.matches;

  const fused = fuseHybridRanks(vectorMatches, keywordMatches, graphMatches);

  const candidates = fused.slice(0, MAX_FUSED_RESULTS);

  const rows = await loadChunkRows(
    db,
    candidates.map((candidate) => candidate.chunkId),
    locale,
  );

  const reranked = rerankHybridCandidates(question, candidates, rows);

  const published = await publishedChunkIds(db, rows.values(), locale);

  const results: HybridChunk[] = [];
  let skippedCandidates = 0;

  for (const candidate of reranked) {
    if (results.length >= maxResults) {
      break;
    }

    const row = rows.get(candidate.chunkId);

    if (
      !row ||
      !isChatCollection(row.collection) ||
      !row.source_revision_id ||
      !row.body.trim() ||
      !published.has(row.chunk_id)
    ) {
      skippedCandidates++;
      continue;
    }

    results.push({
      chunkId: row.chunk_id,
      collection: row.collection,
      entryId: row.entry_id,
      title: row.title,
      heading: row.heading,
      text: row.body,
      url: row.source_url,
      sourceRevisionId: row.source_revision_id,
      chunkIndex: row.chunk_index,
      score: candidate.rerankScore ?? candidate.score,
      rrfScore: candidate.score,
      lexicalCoverage: candidate.lexicalCoverage,
      vectorRank: candidate.vectorRank,
      keywordRank: candidate.keywordRank,
      graphRank: candidate.graphRank,
      vectorScore: candidate.vectorScore,
      keywordScore: candidate.keywordScore,
      graphScore: candidate.graphScore,
    });
  }

  return {
    results,

    diagnostics: {
      mode: retrievalMode(
        vectorMatches.length,
        keywordMatches.length,
        graphMatches.length,
      ),

      vectorMatches: vectorMatches.length,
      keywordMatches: keywordMatches.length,
      graphMatches: graphMatches.length,
      graphMatchedEntities: graphSearch.matchedEntities,
      graphDirectMatches: graphSearch.directMatches,
      graphExpandedMatches: graphSearch.expandedMatches,
      graphUnavailable: graphSearch.unavailable,
      strictKeywordMatches: keywordSearch.strictMatches,
      fusedCandidates: fused.length,
      verifiedCandidates: results.length,
      skippedCandidates,
      rerankedCandidates: reranked.length,
      rrfK: HYBRID_RRF_K,
    },
  };
}
