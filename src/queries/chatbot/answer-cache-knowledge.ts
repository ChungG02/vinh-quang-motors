import { sha256 } from "./answer-cache.ts";

// Fixed trusted SQL table map. No user text is inserted into SQL.
const COLLECTIONS = ["pages", "posts", "products", "services"] as const;
type Collection = (typeof COLLECTIONS)[number];
interface SnapshotRow {
  n: number;
  missing: number;
  fingerprint: string | null;
}
export const CURSOR_SNAPSHOT_SQL = `SELECT COUNT(*) AS n, 0 AS missing,
  group_concat(json_array(collection, cycle_count), '|') AS fingerprint
FROM (SELECT collection, cycle_count FROM chatbot_sync_cursors
  WHERE locale='vi' AND collection IN ('pages','posts','products','services')
  AND cycle_count>0 AND chunk_offset=0 AND expected_revision_id IS NULL
  AND last_error IS NULL AND (lease_until IS NULL OR lease_until<=datetime('now'))
  ORDER BY collection)`;
export function collectionSnapshotSQL(collection: Collection): string {
  return `SELECT COUNT(*) AS n, COALESCE(SUM(missing),0) AS missing,
    group_concat(json_array(entry_id, revision_id, slug), '|') AS fingerprint
  FROM (SELECT e.id AS entry_id,e.live_revision_id AS revision_id,e.slug AS slug,
    CASE WHEN EXISTS (SELECT 1 FROM chatbot_chunks c WHERE c.collection='${collection}' AND c.entry_id=e.id AND c.locale='vi' AND c.source_revision_id=e.live_revision_id) THEN 0 ELSE 1 END AS missing
    FROM ec_${collection} e JOIN revisions r ON r.id=e.live_revision_id AND r.entry_id=e.id AND r.collection='${collection}'
    WHERE e.status='published' AND e.deleted_at IS NULL AND e.locale='vi' AND e.live_revision_id IS NOT NULL
    ${collection === "pages" ? "AND e.slug <> 'da-gui-cau-hoi-thanh-cong'" : ""}
    ${collection === "services" ? "AND COALESCE(json_extract(r.data,'$.enabled'),0) IN (1,'true')" : ""}
    ORDER BY e.id)`;
}
/** Atomic read-only D1 batch. Invalidate on publish/unpublish/slug/revision change
 * or a completed rescan; bypass during partial/leased writes, errors or missing current chunks.
 * A rescan between documents may reuse cache when the published corpus is current.
 * No migration, writes, KV-based revision counter, or CMS hooks required.
 */
export async function readKnowledgeVersion(
  db: D1Database,
  allowPartial = false,
): Promise<string | null> {
  if (allowPartial) return readPartialKnowledgeVersion(db);
  const sql = [CURSOR_SNAPSHOT_SQL, ...COLLECTIONS.map(collectionSnapshotSQL)];
  const results = await db.batch<SnapshotRow>(sql.map((s) => db.prepare(s)));
  if (
    results.length !== sql.length ||
    results.some((r) => !r.success || r.results.length !== 1)
  )
    return null;
  const rows = results.map((r) => r.results[0]);
  if (
    rows[0].n !== 4 ||
    rows.some(
      (r) =>
        !Number.isSafeInteger(r.n) ||
        r.n < 0 ||
        r.missing !== 0 ||
        (r.n > 0
          ? typeof r.fingerprint !== "string" || !r.fingerprint
          : r.fingerprint !== null),
    )
  )
    return null;
  if (rows.slice(1).every((r) => r.n === 0)) return null;
  return sha256(JSON.stringify(rows.map((r) => [r.n, r.fingerprint ?? ""])));
}

/** Partial-index cache uses both the published graph and every indexed chunk.
 * A changed/additional/deleted chunk invalidates the key. Active sync leases
 * bypass cache; five-minute epochs also bound Vectorize propagation staleness.
 */
async function readPartialKnowledgeVersion(
  db: D1Database,
): Promise<string | null> {
  const sql = [
    `SELECT COUNT(*) AS n, 0 AS missing, group_concat(collection,'|') AS fingerprint
     FROM (SELECT collection FROM chatbot_sync_cursors WHERE locale='vi'
       AND collection IN ('pages','posts','products','services')
       AND (lease_until IS NULL OR lease_until<=datetime('now')) ORDER BY collection)`,
    ...COLLECTIONS.map(collectionSnapshotSQL),
    `SELECT COUNT(*) AS n, 0 AS missing,
       group_concat(json_array(chunk_id,content_hash,source_revision_id,updated_at),'|') AS fingerprint
     FROM (SELECT chunk_id,content_hash,source_revision_id,updated_at FROM chatbot_chunks
       WHERE locale='vi' ORDER BY chunk_id)`,
  ];
  const results = await db.batch<SnapshotRow>(sql.map((s) => db.prepare(s)));
  if (
    results.length !== sql.length ||
    results.some((r) => !r.success || r.results.length !== 1)
  )
    return null;
  const rows = results.map((r) => r.results[0]);
  if (
    rows[0].n !== 4 ||
    rows.at(-1)!.n === 0 ||
    rows.some(
      (r) =>
        !Number.isSafeInteger(r.n) || r.n < 0 || (r.n > 0 && !r.fingerprint),
    )
  )
    return null;
  return sha256(
    JSON.stringify(["partial-v1", Math.floor(Date.now() / 300000), rows]),
  );
}
