// Chia các bài viết dài thành chunks

import type { ScientificSection } from "./portable-text.ts";

export interface TextChunk {
  heading: string;
  body: string;
  chunkIndex: number;
}

export interface ChunkOptions {
  maxCharacters?: number;
}

const DEFAULT_MAX_CHARACTERS = 1800;

function resolveMaxCharacters(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_MAX_CHARACTERS;
  }

  return Math.max(600, Math.min(3000, Math.floor(value)));
}

/**
 * Split long prose at word boundaries.
 * Do not truncate long technical tokens.
 */
function splitProse(text: string, limit: number): string[] {
  if (text.length <= limit) return [text];

  const result: string[] = [];
  let current = "";

  for (const word of text.trim().split(/\s+/)) {
    if (!word) continue;

    const next = current ? `${current} ${word}` : word;

    if (current && next.length > limit) {
      result.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) result.push(current);

  return result;
}

/**
 * Keep table rows intact.
 * Repeat table marker when a table spans chunks.
 */
function splitTable(text: string, limit: number): string[] {
  const rows = text
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean);

  const result: string[] = [];
  let current = "[Table]";

  for (const row of rows.slice(1)) {
    const next = `${current}\n${row}`;

    if (current !== "[Table]" && next.length > limit) {
      result.push(current);
      current = `[Table continued]\n${row}`;
    } else {
      current = next;
    }
  }

  if (current !== "[Table]") {
    result.push(current);
  }

  return result.length ? result : [text];
}

/**
 * Preserve formulas and table rows.
 * Split ordinary text when necessary.
 */
function splitSectionText(text: string, limit: number): string[] {
  const cleaned = text.trim();

  if (!cleaned) return [];

  if (cleaned.length <= limit) {
    return [cleaned];
  }

  if (cleaned.startsWith("[Table]\n")) {
    return splitTable(cleaned, limit);
  }

  const units: string[] = [];

  for (const line of cleaned.split("\n")) {
    const value = line.trim();

    if (!value) continue;

    if (value.includes("[Formula:") || value.startsWith("[Table]")) {
      // Keep mathematical expressions intact.
      units.push(value);
    } else {
      units.push(...splitProse(value, limit));
    }
  }

  const pieces: string[] = [];
  let current = "";

  for (const unit of units) {
    const candidate = current ? `${current}\n${unit}` : unit;

    if (current && candidate.length > limit) {
      pieces.push(current);
      current = unit;
    } else {
      current = candidate;
    }
  }

  if (current) {
    pieces.push(current);
  }

  return pieces;
}

/**
 * Create embedding-sized text chunks.
 *
 * - Preserve scientific headings.
 * - Keep formulas and table rows intact.
 * - Group nearby sections under the same heading.
 * - Generate sequential chunk indices starting at 0.
 */
export function createTextChunks(
  sections: readonly ScientificSection[],
  options: ChunkOptions = {},
): TextChunk[] {
  const limit = resolveMaxCharacters(options.maxCharacters);

  const chunks: TextChunk[] = [];

  let heading = "Overview";
  let pending = "";

  const flush = () => {
    if (!pending.trim()) return;

    chunks.push({
      heading,
      body: pending.trim(),
      chunkIndex: chunks.length,
    });

    pending = "";
  };

  for (const section of sections) {
    const nextHeading = section.heading.trim() || "Overview";

    const pieces = splitSectionText(section.text, limit);

    for (const piece of pieces) {
      const candidate = pending ? `${pending}\n\n${piece}` : piece;

      if (pending && (nextHeading !== heading || candidate.length > limit)) {
        flush();
      }

      heading = nextHeading;

      pending = pending ? `${pending}\n\n${piece}` : piece;

      // Keep oversized atomic formulas or rows intact.
      if (pending.length > limit) {
        flush();
      }
    }
  }

  flush();

  return chunks;
}
