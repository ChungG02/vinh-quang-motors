import { setTimeout as sleep } from "node:timers/promises";

const args = process.argv.slice(2);
const opt = (key, fallback) =>
  args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const base = new URL(
  opt("--base-url", "https://vinhquang.chungg02.workers.dev"),
);
if (base.protocol !== "https:") throw new Error("Use HTTPS");
const token = process.env.CHATBOT_SYNC_TOKEN;
if (!token || token.length < 32)
  throw new Error("Set CHATBOT_SYNC_TOKEN in current shell (never commit it)");
const run = args.includes("--run");
const limit = Number(opt("--limit", "100"));
const pause = Number(opt("--pause-ms", "1500"));
if (
  !Number.isInteger(limit) ||
  limit < 1 ||
  limit > 1000 ||
  !Number.isFinite(pause) ||
  pause < 1000
) {
  throw new Error("Invalid limit/pause");
}
const url = new URL("/api/internal/chatbot/sync", base);
const headers = { Authorization: `Bearer ${token}` };

async function request(method) {
  // Do not retry a POST automatically after an ambiguous network failure.
  const res = await fetch(url, {
    method,
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(90000),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(`Sync HTTP ${res.status}: ${data?.error ?? "unknown"}`);
  if (
    !Array.isArray(data?.cursors) ||
    data.cursors.length === 0 ||
    !Array.isArray(data?.coverage) ||
    data.coverage.length === 0 ||
    typeof data.chunks !== "number"
  ) {
    throw new Error("Invalid sync status; inspect the deployed API.");
  }
  return data;
}
const cursorKey = (c) => `${c.locale}/${c.collection}`;
const cursorState = (c) =>
  JSON.stringify([
    c.after_id,
    c.chunk_offset,
    c.cycle_count,
    c.next_run_at,
    c.last_error,
  ]);
const errors = (data) => data.cursors.filter((c) => c.last_error);
const complete = (data) =>
  !errors(data).length &&
  data.cursors.every((c) => c.cycle_count > 0) &&
  data.coverage.every((c) => c.total === c.indexed);
const snapshot = (data) =>
  JSON.stringify([
    data.cursors.map((c) => [cursorKey(c), cursorState(c)]),
    data.coverage,
    data.chunks,
  ]);
function showErrors(data) {
  for (const c of errors(data))
    console.error(
      `Pending ${cursorKey(c)}: ${c.last_error}; next_run_at (UTC): ${c.next_run_at}`,
    );
}

// Read the current errors first so a pre-existing error is not treated as a new failure.
let previous = await request("GET");
if (!run) {
  console.log(JSON.stringify({ step: 1, ...previous }));
} else {
  console.log(JSON.stringify({ step: 0, ...previous }));
  if (complete(previous)) {
    console.log(
      "Initial indexing coverage and cursor cycles complete; no cursor errors.",
    );
  } else {
    for (let i = 0; i < limit; i++) {
      const data = await request("POST");
      console.log(JSON.stringify({ step: i + 1, ...data }));
      const old = new Map(previous.cursors.map((c) => [cursorKey(c), c]));
      const fresh = errors(data).filter(
        (c) =>
          !old.has(cursorKey(c)) ||
          cursorState(old.get(cursorKey(c))) !== cursorState(c),
      );
      if (fresh.length) {
        console.error(
          "New or changed cursor error; stopping to avoid repeated API calls.",
        );
        for (const c of fresh)
          console.error(
            `${cursorKey(c)}: ${c.last_error}; next_run_at (UTC): ${c.next_run_at}`,
          );
        process.exitCode = 1;
        break;
      }
      if (complete(data)) {
        console.log(
          "Initial indexing coverage and cursor cycles complete; no cursor errors.",
        );
        break;
      }
      if (snapshot(previous) === snapshot(data)) {
        console.error(
          "No sync progress. Cursors may be deferred or leased; inspect status and retry later.",
        );
        showErrors(data);
        process.exitCode = 2;
        break;
      }
      previous = data;
      if (i + 1 === limit) {
        console.log(
          `Reached ${limit} sync steps; indexing is not complete. Check coverage before continuing.`,
        );
        if (errors(data).length) {
          showErrors(data);
          process.exitCode = 1;
        }
        break;
      }
      await sleep(pause);
    }
  }
}
