/**
 * Deterministic evidence packing for small-model grounded answers.
 *
 * Retrieval may return many technically related chunks. This module keeps
 * the strongest, source-diverse evidence, restores document order within a
 * source, and trims only at readable boundaries before generation.
 */

import type { HybridChunk } from "./hybrid-search.ts";

export type ChatbotAnswerMode =
  | "calculation"
  | "comparison"
  | "list"
  | "explanation";

export interface SelectedEvidenceSource {
  id: number;
  title: string;
  heading: string | null;
  url: string;
  collection: string;
  score: number;
  excerpt: string;
}

export interface SelectedEvidenceContext {
  id: number;
  title: string;
  collection: string;
  evidence: string;
}

export interface EvidenceSelectionDiagnostics {
  answerMode: ChatbotAnswerMode;
  selectedSources: number;
  selectedChunks: number;
  contextCharacters: number;
  droppedLowRelevance: number;
  droppedInvalidSource: number;
  droppedDuplicate: number;
}

export interface EvidenceSelection {
  sources: SelectedEvidenceSource[];
  contexts: SelectedEvidenceContext[];
  answerPlan: string[];
  diagnostics: EvidenceSelectionDiagnostics;
}

export interface EvidenceSelectionOptions {
  origin: string;
  maxSources?: number;
  maxChunksPerSource?: number;
  maxChunkCharacters?: number;
  maxTotalCharacters?: number;
}

const DEFAULT_MAX_SOURCES = 4;
const DEFAULT_MAX_CHUNKS_PER_SOURCE = 2;
const DEFAULT_MAX_CHUNK_CHARACTERS = 1600;
const DEFAULT_MAX_TOTAL_CHARACTERS = 7800;

const ANSWER_PLANS: Record<ChatbotAnswerMode, string[]> = {
  calculation: [
    "Identify the required input values and their units.",
    "Present the formula, substitution, and calculated result in a logical sequence.",
    "Distinguish source-supported facts from derived calculations and engineering assumptions.",
    "State the final numerical result once unless repetition is necessary for interpretation.",
  ],

  comparison: [
    "Compare the requested items using consistent criteria.",
    "Use a table when it makes the comparison clearer.",
    "Highlight only meaningful similarities, differences, and trade-offs.",
    "Provide a recommendation only when supported by the evidence and requested criteria.",
    "Do not repeat the comparison in a separate conclusion.",
  ],

  list: [
    "Return a concise and complete list supported by the selected evidence.",
    "Group related items when appropriate.",
    "Avoid duplicate or semantically equivalent list items.",
    "Keep names, identifiers, frequencies, years, and units exactly as sourced.",
    "Do not repeat the list in a summary paragraph.",
  ],

  explanation: [
    "Answer the user's main question directly.",
    "Address each requested sub-question once.",
    "Add supporting details only when they provide new and relevant information.",
    "Group related limitations or missing information into a single section when needed.",
    "Provide practical next steps only when relevant.",
    "Do not restate the opening answer in a conclusion.",
  ],
};

function foldedQuestion(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}:+.-]+/gu, " ")
    .trim();
}

export function detectAnswerMode(question: string): ChatbotAnswerMode {
  const folded = foldedQuestion(question);

  if (
    /\b(?:calculate|calculation|compute|formula|insertion loss|power loss|dissipat|tinh|cong thuc|hao hao|calculer|calcul|berechnen|rechnung|calcular|calculo)\b/u.test(
      folded,
    )
  ) {
    return "calculation";
  }

  if (
    /\b(?:compare|comparison|difference|different|versus|vs|better|so sanh|khac nhau|comparer|difference|vergleich|unterschied|comparar|diferencia)\b/u.test(
      folded,
    )
  ) {
    return "comparison";
  }

  if (
    /\b(?:list|which|what products|what services|liet ke|danh sach|liste|auflisten|listar|lista)\b/u.test(
      folded,
    )
  ) {
    return "list";
  }

  return "explanation";
}

function boundedInteger(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined) return fallback;

  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(
      `Evidence limit must be an integer between ${min} and ${max}`,
    );
  }

  return value;
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function fingerprint(value: string): string {
  return normalizedText(value).toLocaleLowerCase("en").slice(0, 800);
}

function truncateAtBoundary(value: string, maxCharacters: number): string {
  const cleaned = value.trim();

  if (cleaned.length <= maxCharacters) {
    return cleaned;
  }

  const slice = cleaned.slice(0, maxCharacters);
  const minimumBoundary = Math.floor(maxCharacters * 0.62);
  const boundaryPattern = /[.!?。！？;]\s|\n/gu;
  let boundary = -1;

  for (const match of slice.matchAll(boundaryPattern)) {
    const end = (match.index ?? -1) + match[0].length;

    if (end >= minimumBoundary) {
      boundary = end;
    }
  }

  const result =
    boundary >= minimumBoundary
      ? slice.slice(0, boundary)
      : slice.replace(/\s+\S*$/u, "");

  return `${result.trimEnd()}…`;
}

function isRelevantCandidate(
  candidate: HybridChunk,
  index: number,
  topScore: number,
): boolean {
  if (index < 2) return true;

  const matchingBranches = [
    candidate.vectorRank,
    candidate.keywordRank,
    candidate.graphRank,
  ].filter((rank) => rank !== null).length;

  if (matchingBranches >= 2) {
    return true;
  }

  if (
    (candidate.vectorRank ?? Number.POSITIVE_INFINITY) <= 4 ||
    (candidate.keywordRank ?? Number.POSITIVE_INFINITY) <= 4 ||
    (candidate.graphRank ?? Number.POSITIVE_INFINITY) <= 4
  ) {
    return true;
  }

  return topScore > 0 && candidate.score >= topScore * 0.72;
}

/**
 * Select compact evidence that a smaller generator can follow reliably.
 */
export function selectEvidenceContexts(
  question: string,
  candidates: readonly HybridChunk[],
  options: EvidenceSelectionOptions,
): EvidenceSelection {
  const maxSources = boundedInteger(
    options.maxSources,
    DEFAULT_MAX_SOURCES,
    1,
    8,
  );
  const maxChunksPerSource = boundedInteger(
    options.maxChunksPerSource,
    DEFAULT_MAX_CHUNKS_PER_SOURCE,
    1,
    4,
  );
  const maxChunkCharacters = boundedInteger(
    options.maxChunkCharacters,
    DEFAULT_MAX_CHUNK_CHARACTERS,
    400,
    2400,
  );
  const maxTotalCharacters = boundedInteger(
    options.maxTotalCharacters,
    DEFAULT_MAX_TOTAL_CHARACTERS,
    1200,
    12000,
  );

  const allowedOrigin = new URL(options.origin);

  if (allowedOrigin.protocol !== "https:") {
    throw new Error("Evidence origin must use HTTPS");
  }

  const topScore =
    candidates.find(
      (candidate) => Number.isFinite(candidate.score) && candidate.score > 0,
    )?.score ?? 0;

  interface SourceGroup {
    url: string;
    best: HybridChunk;
    chunks: HybridChunk[];
  }

  const groups = new Map<string, SourceGroup>();
  const orderedGroups: SourceGroup[] = [];
  const seenText = new Set<string>();
  let droppedLowRelevance = 0;
  let droppedInvalidSource = 0;
  let droppedDuplicate = 0;

  candidates.forEach((candidate, index) => {
    if (!isRelevantCandidate(candidate, index, topScore)) {
      droppedLowRelevance++;
      return;
    }

    let sourceUrl: URL;

    try {
      sourceUrl = new URL(candidate.url);
    } catch {
      droppedInvalidSource++;
      return;
    }

    if (
      sourceUrl.protocol !== "https:" ||
      sourceUrl.origin !== allowedOrigin.origin
    ) {
      droppedInvalidSource++;
      return;
    }

    const textKey = fingerprint(candidate.text);

    if (!textKey || seenText.has(textKey)) {
      droppedDuplicate++;
      return;
    }

    let group = groups.get(sourceUrl.href);

    if (!group) {
      if (orderedGroups.length >= maxSources) return;

      group = {
        url: sourceUrl.href,
        best: candidate,
        chunks: [],
      };

      groups.set(sourceUrl.href, group);
      orderedGroups.push(group);
    }

    if (group.chunks.length >= maxChunksPerSource) return;

    group.chunks.push(candidate);
    seenText.add(textKey);
  });

  const sources: SelectedEvidenceSource[] = [];
  const contexts: SelectedEvidenceContext[] = [];
  let contextCharacters = 0;
  let selectedChunks = 0;

  for (const group of orderedGroups) {
    const blocks: string[] = [];

    const orderedChunks = [...group.chunks].sort(
      (left, right) =>
        left.chunkIndex - right.chunkIndex || right.score - left.score,
    );

    for (const candidate of orderedChunks) {
      const remaining = maxTotalCharacters - contextCharacters;

      if (remaining < 240) break;

      const text = truncateAtBoundary(
        candidate.text,
        Math.min(maxChunkCharacters, remaining),
      );

      if (!text) continue;

      const block = candidate.heading
        ? `[Section: ${candidate.heading}]\n${text}`
        : text;

      blocks.push(block);
      contextCharacters += block.length;
      selectedChunks++;
    }

    if (blocks.length === 0) continue;

    const id = sources.length + 1;
    const best = group.best;

    sources.push({
      id,
      title: best.title,
      heading: best.heading,
      url: group.url,
      collection: best.collection,
      score: best.score,
      excerpt: truncateAtBoundary(best.text, 260),
    });

    contexts.push({
      id,
      title: best.title,
      collection: best.collection,
      evidence: blocks.join("\n\n"),
    });

    if (contextCharacters >= maxTotalCharacters) break;
  }

  const answerMode = detectAnswerMode(question);

  return {
    sources,
    contexts,
    answerPlan: ANSWER_PLANS[answerMode],
    diagnostics: {
      answerMode,
      selectedSources: sources.length,
      selectedChunks,
      contextCharacters,
      droppedLowRelevance,
      droppedInvalidSource,
      droppedDuplicate,
    },
  };
}
