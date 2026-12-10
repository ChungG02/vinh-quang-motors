/**
 * Deterministic, evidence-backed graph indexing and retrieval.
 *
 * The graph deliberately avoids model-generated relations. It extracts a
 * bounded technical ontology plus frequencies from published chunks, stores
 * document -> concept mentions and same-chunk concept co-occurrence, and
 * always returns the supporting chunk IDs to the hybrid retrieval pipeline.
 */

import type { ChatCollection } from "./extract-content";

const MAX_GRAPH_ENTITIES = 12;
const MAX_COOCCUR_ENTITIES = 7;
const MAX_GRAPH_BRANCH_RESULTS = 20;
const MAX_NEIGHBOR_NODES = 16;
const GRAPH_BACKFILL_LIMIT = 50;

export type GraphEntityKind =
  | "brand"
  | "model"
  | "fault_code"
  | "symptom"
  | "component"
  | "service"
  | "system";

export interface GraphEntity {
  kind: GraphEntityKind;
  canonicalName: string;
  aliases: string[];
  confidence: number;
}

export interface GraphRankedMatch {
  id: string;
  score: number;
}

export interface GraphSearchResult {
  matches: GraphRankedMatch[];
  matchedEntities: number;
  directMatches: number;
  expandedMatches: number;
}

export interface GraphChunkInput {
  chunkId: string;
  collection: ChatCollection;
  entryId: string;
  locale: string;
  title: string;
  heading: string | null;
  body: string;
  sourceRevisionId: string;
}

interface GraphConceptDefinition {
  kind: Exclude<GraphEntityKind, "fault_code">;
  canonicalName: string;
  aliases: readonly string[];
  confidence?: number;
}

interface GraphRow {
  id: string;
  score: number;
}

interface GraphBackfillCursor {
  after_chunk_id: string;
}

interface GraphBackfillRow {
  chunk_id: string;
  collection: ChatCollection;
  entry_id: string;
  locale: string;
  title: string;
  heading: string | null;
  body: string;
  source_revision_id: string;
}

const GRAPH_CONCEPTS: readonly GraphConceptDefinition[] = [
  {
    kind: "brand",
    canonicalName: "Toyota",
    aliases: ["Toyota"],
  },
  {
    kind: "brand",
    canonicalName: "Mitsubishi",
    aliases: ["Mitsubishi"],
  },
  {
    kind: "brand",
    canonicalName: "Honda",
    aliases: ["Honda"],
  },
  {
    kind: "brand",
    canonicalName: "Ford",
    aliases: ["Ford"],
  },
  {
    kind: "brand",
    canonicalName: "Nissan",
    aliases: ["Nissan"],
  },
  {
    kind: "brand",
    canonicalName: "Kia",
    aliases: ["Kia"],
  },
  {
    kind: "brand",
    canonicalName: "Suzuki",
    aliases: ["Suzuki"],
  },
  {
    kind: "brand",
    canonicalName: "Isuzu",
    aliases: ["Isuzu"],
  },
  {
    kind: "brand",
    canonicalName: "Hyundai",
    aliases: ["Hyundai"],
  },
  {
    kind: "brand",
    canonicalName: "Mazda",
    aliases: ["Mazda"],
  },
  {
    kind: "brand",
    canonicalName: "Mercedes-Benz",
    aliases: ["Mercedes-Benz", "Mercedes"],
  },
  {
    kind: "brand",
    canonicalName: "BMW",
    aliases: ["BMW"],
  },
  {
    kind: "model",
    canonicalName: "Xpander",
    aliases: ["Xpander"],
  },
  {
    kind: "model",
    canonicalName: "Mirage",
    aliases: ["Mirage"],
  },
  {
    kind: "model",
    canonicalName: "Attrage",
    aliases: ["Attrage"],
  },
  {
    kind: "model",
    canonicalName: "Outlander",
    aliases: ["Outlander"],
  },
  {
    kind: "model",
    canonicalName: "Pajero",
    aliases: ["Pajero"],
  },
  {
    kind: "model",
    canonicalName: "Triton",
    aliases: ["Triton"],
  },
  {
    kind: "model",
    canonicalName: "Camry",
    aliases: ["Camry"],
  },
  {
    kind: "model",
    canonicalName: "Vios",
    aliases: ["Vios"],
  },
  {
    kind: "model",
    canonicalName: "Innova",
    aliases: ["Innova"],
  },
  {
    kind: "model",
    canonicalName: "Fortuner",
    aliases: ["Fortuner"],
  },
  {
    kind: "model",
    canonicalName: "Corolla",
    aliases: ["Corolla"],
  },
  {
    kind: "model",
    canonicalName: "Altis",
    aliases: ["Altis"],
  },
  {
    kind: "model",
    canonicalName: "Civic",
    aliases: ["Civic"],
  },
  {
    kind: "model",
    canonicalName: "CR-V",
    aliases: ["CR-V"],
  },
  {
    kind: "model",
    canonicalName: "City",
    aliases: ["City"],
  },
  {
    kind: "model",
    canonicalName: "Ranger",
    aliases: ["Ranger"],
  },
  {
    kind: "model",
    canonicalName: "Everest",
    aliases: ["Everest"],
  },
  {
    kind: "model",
    canonicalName: "Morning",
    aliases: ["Morning"],
  },
  {
    kind: "model",
    canonicalName: "Cerato",
    aliases: ["Cerato"],
  },
  {
    kind: "model",
    canonicalName: "Accent",
    aliases: ["Accent"],
  },
  {
    kind: "model",
    canonicalName: "Santa Fe",
    aliases: ["Santa Fe"],
  },
  {
    kind: "model",
    canonicalName: "CX-5",
    aliases: ["CX-5"],
  },
  {
    kind: "model",
    canonicalName: "Navara",
    aliases: ["Navara"],
  },
  {
    kind: "model",
    canonicalName: "D-Max",
    aliases: ["D-Max"],
  },
  {
    kind: "component",
    canonicalName: "lọc dầu",
    aliases: ["lọc dầu", "lọc nhớt", "oil filter"],
  },
  {
    kind: "component",
    canonicalName: "lọc nhiên liệu",
    aliases: ["lọc nhiên liệu", "lọc diesel", "lọc xăng"],
  },
  {
    kind: "component",
    canonicalName: "lọc gió",
    aliases: ["lọc gió", "air filter"],
  },
  {
    kind: "component",
    canonicalName: "bugi",
    aliases: ["bugi", "spark plug"],
  },
  {
    kind: "component",
    canonicalName: "cuộn đánh lửa",
    aliases: ["cuộn đánh lửa", "bô bin", "bobin", "ignition coil"],
  },
  {
    kind: "component",
    canonicalName: "kim phun",
    aliases: ["kim phun", "injector"],
  },
  {
    kind: "component",
    canonicalName: "bơm ABS",
    aliases: ["bơm ABS", "cụm ABS"],
  },
  {
    kind: "component",
    canonicalName: "ắc quy",
    aliases: ["ắc quy", "bình điện", "battery"],
  },
  {
    kind: "component",
    canonicalName: "má phanh",
    aliases: ["má phanh", "bố thắng"],
  },
  {
    kind: "component",
    canonicalName: "dây đai",
    aliases: ["dây đai", "dây curoa", "dây cu-roa"],
  },
  {
    kind: "component",
    canonicalName: "hộp số",
    aliases: ["hộp số", "transmission", "CVT", "ATF"],
  },
  {
    kind: "component",
    canonicalName: "cảm biến oxy",
    aliases: ["cảm biến oxy", "lambda", "oxygen sensor"],
  },
  {
    kind: "component",
    canonicalName: "bơm nước",
    aliases: ["bơm nước"],
  },
  {
    kind: "component",
    canonicalName: "két nước",
    aliases: ["két nước"],
  },
  {
    kind: "component",
    canonicalName: "máy nén điều hòa",
    aliases: ["máy nén điều hòa", "lốc lạnh"],
  },
  {
    kind: "component",
    canonicalName: "cảm biến tốc độ bánh xe",
    aliases: ["cảm biến tốc độ bánh xe"],
  },
  {
    kind: "component",
    canonicalName: "bơm dầu",
    aliases: ["bơm dầu"],
  },
  {
    kind: "component",
    canonicalName: "van SCV",
    aliases: ["van SCV", "SCV"],
  },
  {
    kind: "component",
    canonicalName: "dầu động cơ",
    aliases: ["dầu động cơ", "dầu nhớt"],
  },
  {
    kind: "component",
    canonicalName: "dầu hộp số",
    aliases: ["dầu hộp số"],
  },
  {
    kind: "component",
    canonicalName: "chân máy",
    aliases: ["chân máy"],
  },
  {
    kind: "symptom",
    canonicalName: "rung giật",
    aliases: ["rung giật", "rung khi tăng tốc", "giật cục"],
  },
  {
    kind: "symptom",
    canonicalName: "khó khởi động",
    aliases: [
      "khó khởi động",
      "đề không nổ",
      "không đề được",
      "không khởi động",
    ],
  },
  {
    kind: "symptom",
    canonicalName: "quá nhiệt",
    aliases: ["quá nhiệt", "nóng máy", "sôi nước"],
  },
  {
    kind: "symptom",
    canonicalName: "mất công suất",
    aliases: ["mất công suất", "hụt ga", "yếu máy"],
  },
  {
    kind: "symptom",
    canonicalName: "bỏ máy",
    aliases: ["bỏ máy", "misfire"],
  },
  {
    kind: "symptom",
    canonicalName: "hao nhiên liệu",
    aliases: ["hao nhiên liệu", "tốn xăng"],
  },
  {
    kind: "symptom",
    canonicalName: "tiếng kêu",
    aliases: ["tiếng kêu", "kêu lạ"],
  },
  {
    kind: "symptom",
    canonicalName: "rò rỉ",
    aliases: ["rò rỉ", "chảy dầu", "rỉ dầu"],
  },
  {
    kind: "symptom",
    canonicalName: "đèn check engine",
    aliases: ["đèn check engine", "đèn cá vàng", "check engine"],
  },
  {
    kind: "symptom",
    canonicalName: "điều hòa không lạnh",
    aliases: ["điều hòa không lạnh", "máy lạnh không mát"],
  },
  {
    kind: "symptom",
    canonicalName: "mất phanh",
    aliases: ["mất phanh", "mất thắng"],
  },
  {
    kind: "service",
    canonicalName: "bảo dưỡng",
    aliases: ["bảo dưỡng", "bảo trì", "thay dầu"],
  },
  {
    kind: "service",
    canonicalName: "chẩn đoán",
    aliases: ["chẩn đoán", "kiểm tra kỹ thuật", "đọc lỗi"],
  },
  {
    kind: "service",
    canonicalName: "đại tu",
    aliases: ["đại tu", "sửa chữa động cơ"],
  },
  {
    kind: "service",
    canonicalName: "thân vỏ",
    aliases: ["thân vỏ", "sơn xe", "đồng sơn"],
  },
  {
    kind: "service",
    canonicalName: "cứu hộ",
    aliases: ["cứu hộ", "cứu hộ giao thông"],
  },
  {
    kind: "service",
    canonicalName: "bảo hành",
    aliases: ["bảo hành"],
  },
  {
    kind: "system",
    canonicalName: "động cơ",
    aliases: ["động cơ", "engine"],
  },
  {
    kind: "system",
    canonicalName: "phanh",
    aliases: ["phanh", "ABS", "ESC", "thắng"],
  },
  {
    kind: "system",
    canonicalName: "điều hòa",
    aliases: ["điều hòa", "máy lạnh", "air conditioning"],
  },
  {
    kind: "system",
    canonicalName: "hệ thống điện",
    aliases: ["hệ thống điện", "điện ô tô"],
  },
  {
    kind: "system",
    canonicalName: "truyền động",
    aliases: ["truyền động"],
  },
  {
    kind: "system",
    canonicalName: "làm mát",
    aliases: ["làm mát"],
  },
  {
    kind: "system",
    canonicalName: "đánh lửa",
    aliases: ["đánh lửa"],
  },
  {
    kind: "system",
    canonicalName: "nhiên liệu",
    aliases: ["nhiên liệu"],
  },
  {
    kind: "system",
    canonicalName: "túi khí",
    aliases: ["túi khí", "airbag", "SRS"],
  },
  {
    kind: "system",
    canonicalName: "lái",
    aliases: ["lái", "trợ lực lái", "EPS"],
  },
];

function stripMarks(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "");
}

export function normalizeGraphTerm(value: string): string {
  return stripMarks(value)
    .toLocaleLowerCase("vi")
    .replace(/đ/g, "d")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsCjk(value: string): boolean {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
    value,
  );
}

function containsAlias(text: string, alias: string): boolean {
  if (!alias) return false;
  if (containsCjk(alias)) return text.includes(alias);
  return ` ${text} `.includes(` ${alias} `);
}

function uniqueAliases(values: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const normalized = normalizeGraphTerm(value);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(value.trim());
  }

  return result;
}

/** Extract only bounded, domain-relevant entities from untrusted text. */
export function extractGraphEntities(value: string): GraphEntity[] {
  const normalizedText = normalizeGraphTerm(value);
  const entities: GraphEntity[] = [];
  const seen = new Set<string>();

  for (const definition of GRAPH_CONCEPTS) {
    const matchedAliases = definition.aliases.filter((alias) =>
      containsAlias(normalizedText, normalizeGraphTerm(alias)),
    );

    if (matchedAliases.length === 0) continue;

    const key = `${definition.kind}:${definition.canonicalName}`;
    if (seen.has(key)) continue;
    seen.add(key);

    entities.push({
      kind: definition.kind,
      canonicalName: definition.canonicalName,
      aliases: uniqueAliases([definition.canonicalName, ...matchedAliases]),
      confidence: definition.confidence ?? 1,
    });

    if (entities.length >= MAX_GRAPH_ENTITIES) {
      break;
    }
  }

  // DTCs are exact identifiers, never inferred from a prefix alone.
  for (const match of value.matchAll(/\b[PCBU][0-9A-F]{4}\b/giu)) {
    const canonicalName = match[0].toUpperCase();
    const key = `fault_code:${canonicalName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (entities.length >= MAX_GRAPH_ENTITIES) entities.pop();
    entities.unshift({
      kind: "fault_code",
      canonicalName,
      aliases: [canonicalName],
      confidence: 1,
    });
  }

  return entities;
}

async function hashNodeId(prefix: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}-${hex.slice(0, 32)}`;
}

async function conceptNodeId(
  locale: string,
  entity: GraphEntity,
): Promise<string> {
  return hashNodeId(
    entity.kind.slice(0, 4),
    `${locale}|${entity.kind}|${normalizeGraphTerm(entity.canonicalName)}`,
  );
}

async function documentNodeId(input: GraphChunkInput): Promise<string> {
  return hashNodeId(
    "doc",
    `${input.locale}|${input.collection}|${input.entryId}`,
  );
}

// Cloudflare D1 permits at most 100 bound parameters per statement.
const MAX_D1_BOUND_PARAMETERS = 100;

function boundedRows<T>(rows: readonly T[], width: number): T[][] {
  const size = Math.floor(MAX_D1_BOUND_PARAMETERS / width);
  if (!Number.isSafeInteger(width) || width < 1 || size < 1) {
    throw new Error("Invalid D1 graph row width");
  }
  const groups: T[][] = [];
  for (let offset = 0; offset < rows.length; offset += size) {
    groups.push(rows.slice(offset, offset + size));
  }
  return groups;
}

function timestampedPlaceholders(rows: number, width: number): string {
  if (rows < 1 || rows * width > MAX_D1_BOUND_PARAMETERS) {
    throw new Error("Graph statement exceeds D1 parameter limit");
  }
  const boundValues = Array.from({ length: width }, () => "?").join(", ");
  return Array.from(
    { length: rows },
    () => `(${boundValues}, datetime('now'))`,
  ).join(", ");
}

/** Replace the graph facts supported by one published chunk. */
export async function indexChatbotGraphChunk(
  db: D1Database,
  input: GraphChunkInput,
): Promise<{ entities: number; relations: number }> {
  const entities = extractGraphEntities(
    [input.title, input.heading ?? "", input.body].join("\n"),
  );

  const docNodeId = await documentNodeId(input);
  const conceptIds = await Promise.all(
    entities.map((entity) => conceptNodeId(input.locale, entity)),
  );

  const nodeRows = [
    {
      nodeId: docNodeId,
      kind: "document",
      canonicalName: input.title,
      normalizedName: `${input.collection}:${input.entryId}`,
      collection: input.collection,
      entryId: input.entryId,
      sourceRevisionId: input.sourceRevisionId,
    },
    ...entities.map((entity, index) => ({
      nodeId: conceptIds[index],
      kind: entity.kind,
      canonicalName: entity.canonicalName,
      normalizedName: normalizeGraphTerm(entity.canonicalName),
      collection: null,
      entryId: null,
      sourceRevisionId: null,
    })),
  ];

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `
      DELETE FROM chatbot_graph_edges
      WHERE source_chunk_id = ?
    `,
      )
      .bind(input.chunkId),
  ];
  for (const group of boundedRows(nodeRows, 8)) {
    statements.push(
      db
        .prepare(
          `
      INSERT INTO chatbot_graph_nodes (
        node_id,
        locale,
        kind,
        canonical_name,
        normalized_name,
        collection,
        entry_id,
        source_revision_id,
        updated_at
      ) VALUES ${timestampedPlaceholders(group.length, 8)}
      ON CONFLICT (node_id) DO UPDATE SET
        canonical_name = excluded.canonical_name,
        collection = excluded.collection,
        entry_id = excluded.entry_id,
        source_revision_id = excluded.source_revision_id,
        updated_at = datetime('now')
    `,
        )
        .bind(
          ...group.flatMap((row) => [
            row.nodeId,
            input.locale,
            row.kind,
            row.canonicalName,
            row.normalizedName,
            row.collection,
            row.entryId,
            row.sourceRevisionId,
          ]),
        ),
    );
  }

  const aliasRows = entities
    .flatMap((entity, index) =>
      entity.aliases.map((alias) => ({
        normalizedAlias: normalizeGraphTerm(alias),
        nodeId: conceptIds[index],
        displayAlias: alias,
      })),
    )
    .filter((row) => row.normalizedAlias.length > 0);

  for (const group of boundedRows(aliasRows, 4)) {
    statements.push(
      db
        .prepare(
          `
        INSERT INTO chatbot_graph_aliases (
          locale,
          normalized_alias,
          node_id,
          display_alias,
          updated_at
        ) VALUES ${timestampedPlaceholders(group.length, 4)}
        ON CONFLICT (locale, normalized_alias, node_id)
        DO UPDATE SET
          display_alias = excluded.display_alias,
          updated_at = datetime('now')
      `,
        )
        .bind(
          ...group.flatMap((row) => [
            input.locale,
            row.normalizedAlias,
            row.nodeId,
            row.displayAlias,
          ]),
        ),
    );
  }

  const mentionRows = entities.map((entity, index) => ({
    nodeId: conceptIds[index],
    confidence: entity.confidence,
  }));
  for (const group of boundedRows(mentionRows, 6)) {
    statements.push(
      db
        .prepare(
          `
        INSERT INTO chatbot_graph_edges (
          source_node_id,
          target_node_id,
          relation_type,
          source_chunk_id,
          source_revision_id,
          confidence,
          updated_at
        ) VALUES ${timestampedPlaceholders(group.length, 6)}
        ON CONFLICT (
          source_node_id,
          target_node_id,
          relation_type,
          source_chunk_id
        ) DO UPDATE SET
          source_revision_id = excluded.source_revision_id,
          confidence = excluded.confidence,
          updated_at = datetime('now')
      `,
        )
        .bind(
          ...group.flatMap((row) => [
            docNodeId,
            row.nodeId,
            "mentions",
            input.chunkId,
            input.sourceRevisionId,
            row.confidence,
          ]),
        ),
    );
  }

  const cooccurIds = conceptIds.slice(0, MAX_COOCCUR_ENTITIES);
  const cooccurRows: Array<{
    source: string;
    target: string;
    confidence: number;
  }> = [];

  for (let left = 0; left < cooccurIds.length; left++) {
    for (let right = left + 1; right < cooccurIds.length; right++) {
      const pair = [cooccurIds[left], cooccurIds[right]].sort();
      cooccurRows.push({
        source: pair[0],
        target: pair[1],
        confidence:
          Math.min(entities[left].confidence, entities[right].confidence) * 0.8,
      });
    }
  }

  for (const group of boundedRows(cooccurRows, 6)) {
    statements.push(
      db
        .prepare(
          `
        INSERT INTO chatbot_graph_edges (
          source_node_id,
          target_node_id,
          relation_type,
          source_chunk_id,
          source_revision_id,
          confidence,
          updated_at
        ) VALUES ${timestampedPlaceholders(group.length, 6)}
        ON CONFLICT (
          source_node_id,
          target_node_id,
          relation_type,
          source_chunk_id
        ) DO UPDATE SET
          source_revision_id = excluded.source_revision_id,
          confidence = excluded.confidence,
          updated_at = datetime('now')
      `,
        )
        .bind(
          ...group.flatMap((row) => [
            row.source,
            row.target,
            "co_occurs",
            input.chunkId,
            input.sourceRevisionId,
            row.confidence,
          ]),
        ),
    );
  }

  await db.batch(statements);

  return {
    entities: entities.length,
    relations: entities.length + cooccurRows.length,
  };
}

function assertGraphLimit(value: number): void {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > MAX_GRAPH_BRANCH_RESULTS
  ) {
    throw new Error(
      `graph topK must be an integer between 1 and ${MAX_GRAPH_BRANCH_RESULTS}`,
    );
  }
}

/** Search direct concepts first, then expand through one co-occurrence hop. */
export async function searchGraphChunks(
  db: D1Database,
  question: string,
  locale: string,
  topK = MAX_GRAPH_BRANCH_RESULTS,
): Promise<GraphSearchResult> {
  assertGraphLimit(topK);

  const entities = extractGraphEntities(question);
  if (entities.length === 0) {
    return {
      matches: [],
      matchedEntities: 0,
      directMatches: 0,
      expandedMatches: 0,
    };
  }

  const nodeIds = await Promise.all(
    entities.map((entity) => conceptNodeId(locale, entity)),
  );
  const inList = nodeIds.map(() => "?").join(", ");
  const directLimit = Math.max(4, Math.ceil(topK * 0.6));

  const direct = await db
    .prepare(
      `
    SELECT
      e.source_chunk_id AS id,
      SUM(e.confidence) AS score
    FROM chatbot_graph_edges e
    INNER JOIN chatbot_chunks c
      ON c.chunk_id = e.source_chunk_id
    WHERE e.relation_type = 'mentions'
      AND e.target_node_id IN (${inList})
      AND c.locale = ?
    GROUP BY e.source_chunk_id
    ORDER BY score DESC, e.source_chunk_id ASC
    LIMIT ?
  `,
    )
    .bind(...nodeIds, locale, directLimit)
    .all<GraphRow>();

  const directRows = direct.results ?? [];
  const remaining = Math.max(0, topK - directRows.length);
  let expandedRows: GraphRow[] = [];

  if (remaining > 0) {
    const directValues = nodeIds.map(() => "(?)").join(", ");
    const expanded = await db
      .prepare(
        `
      WITH direct_nodes(node_id) AS (
        VALUES ${directValues}
      ),
      neighbor_nodes AS (
        SELECT
          CASE
            WHEN e.source_node_id IN (SELECT node_id FROM direct_nodes)
              THEN e.target_node_id
            ELSE e.source_node_id
          END AS node_id,
          SUM(e.confidence) AS relation_score
        FROM chatbot_graph_edges e
        WHERE e.relation_type = 'co_occurs'
          AND (
            e.source_node_id IN (SELECT node_id FROM direct_nodes)
            OR e.target_node_id IN (SELECT node_id FROM direct_nodes)
          )
        GROUP BY node_id
      ),
      ranked_neighbors AS (
        SELECT node_id, relation_score
        FROM neighbor_nodes
        WHERE node_id NOT IN (SELECT node_id FROM direct_nodes)
        ORDER BY relation_score DESC, node_id ASC
        LIMIT ?
      )
      SELECT
        m.source_chunk_id AS id,
        SUM(m.confidence * n.relation_score) AS score
      FROM ranked_neighbors n
      INNER JOIN chatbot_graph_edges m
        ON m.target_node_id = n.node_id
        AND m.relation_type = 'mentions'
      INNER JOIN chatbot_chunks c
        ON c.chunk_id = m.source_chunk_id
      WHERE c.locale = ?
      GROUP BY m.source_chunk_id
      ORDER BY score DESC, m.source_chunk_id ASC
      LIMIT ?
    `,
      )
      .bind(...nodeIds, MAX_NEIGHBOR_NODES, locale, remaining)
      .all<GraphRow>();
    expandedRows = expanded.results ?? [];
  }

  const matches: GraphRankedMatch[] = [];
  const seen = new Set<string>();

  for (const row of [...directRows, ...expandedRows]) {
    if (!row.id || !Number.isFinite(row.score) || seen.has(row.id)) {
      continue;
    }
    seen.add(row.id);
    matches.push({ id: row.id, score: row.score });
  }

  return {
    matches,
    matchedEntities: entities.length,
    directMatches: directRows.length,
    expandedMatches: Math.max(0, matches.length - directRows.length),
  };
}

/** Incrementally build graph facts for chunks that predate graph support. */
export async function runGraphBackfillBatch(
  db: D1Database,
  limit = GRAPH_BACKFILL_LIMIT,
): Promise<{
  processed: number;
  completedCycle: boolean;
  afterChunkId: string;
}> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("graph backfill limit must be 1-50");
  }

  const cursor = await db
    .prepare(
      `
    UPDATE chatbot_graph_backfill_cursor
    SET lease_until = datetime('now', '+4 minutes')
    WHERE id = 1
      AND next_run_at <= datetime('now')
      AND (lease_until IS NULL OR lease_until <= datetime('now'))
    RETURNING after_chunk_id
  `,
    )
    .first<GraphBackfillCursor>();

  if (!cursor) {
    return {
      processed: 0,
      completedCycle: false,
      afterChunkId: "",
    };
  }

  try {
    const rows = await db
      .prepare(
        `
      SELECT
        chunk_id,
        collection,
        entry_id,
        locale,
        title,
        heading,
        body,
        source_revision_id
      FROM chatbot_chunks
      WHERE chunk_id > ?
        AND source_revision_id IS NOT NULL
      ORDER BY chunk_id ASC
      LIMIT ?
    `,
      )
      .bind(cursor.after_chunk_id, limit)
      .all<GraphBackfillRow>();

    const chunks = rows.results ?? [];

    if (chunks.length === 0) {
      await db
        .prepare(
          `
        UPDATE chatbot_graph_backfill_cursor
        SET after_chunk_id = '',
            next_run_at = datetime('now', '+24 hours'),
            lease_until = NULL,
            cycle_count = cycle_count + 1,
            last_error = NULL,
            updated_at = datetime('now')
        WHERE id = 1
      `,
        )
        .run();

      return {
        processed: 0,
        completedCycle: true,
        afterChunkId: "",
      };
    }

    for (const chunk of chunks) {
      await indexChatbotGraphChunk(db, {
        chunkId: chunk.chunk_id,
        collection: chunk.collection,
        entryId: chunk.entry_id,
        locale: chunk.locale,
        title: chunk.title,
        heading: chunk.heading,
        body: chunk.body,
        sourceRevisionId: chunk.source_revision_id,
      });
    }

    const afterChunkId = chunks[chunks.length - 1].chunk_id;
    await db
      .prepare(
        `
      UPDATE chatbot_graph_backfill_cursor
      SET after_chunk_id = ?,
          lease_until = NULL,
          last_error = NULL,
          updated_at = datetime('now')
      WHERE id = 1
    `,
      )
      .bind(afterChunkId)
      .run();

    return {
      processed: chunks.length,
      completedCycle: false,
      afterChunkId,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown graph backfill failure";
    await db
      .prepare(
        `
      UPDATE chatbot_graph_backfill_cursor
      SET next_run_at = datetime('now', '+10 minutes'),
          lease_until = NULL,
          last_error = ?,
          updated_at = datetime('now')
      WHERE id = 1
    `,
      )
      .bind(message.slice(0, 200))
      .run();
    throw error;
  }
}
