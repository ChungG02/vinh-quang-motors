import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
// Only insert two scoped settings and the new binding; never replace the
// existing D1, R2, SESSION, Vectorize, cron, secrets, or chatbot settings.
export function configureAnswerCache(source, id) {
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error("Use the 32-character namespace ID returned by Wrangler.");
  if (/"binding"\s*:\s*"CHATBOT_CACHE"|"CHATBOT_ANSWER_CACHE_(?:ENABLED|GENERATION)"\s*:/.test(source)) throw new Error("Cache settings already exist. Inspect wrangler.jsonc manually; nothing changed.");
  const kv = /"kv_namespaces"\s*:\s*\[/g;
  const vars = /"vars"\s*:\s*\{/g;
  if ([...source.matchAll(kv)].length !== 1 || [...source.matchAll(vars)].length !== 1) throw new Error("Unexpected config structure; nothing changed.");
  // Baseline has nonempty arrays and vars. Refuse empty forms rather than
  // risk invalid JSONC or silently change another environment.
  if (/"kv_namespaces"\s*:\s*\[\s*\]|"vars"\s*:\s*\{\s*\}/.test(source)) throw new Error("Unexpected empty configuration; nothing changed.");
  const br = source.includes("\r\n") ? "\r\n" : "\n";
  return source.replace(kv, m => m + br + '\t\t{' + br + '\t\t\t"binding": "CHATBOT_CACHE",' + br + `\t\t\t"id": "${id.toLowerCase()}",` + br + '\t\t},')
    .replace(vars, m => m + br + '\t\t"CHATBOT_ANSWER_CACHE_ENABLED": "false",' + br + '\t\t"CHATBOT_ANSWER_CACHE_GENERATION": "1",');
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    const id = process.argv[2] ?? "";
    const file = resolve("wrangler.jsonc");
    const source = readFileSync(file,"utf8");
    const next = configureAnswerCache(source,id);
    writeFileSync(file,next,"utf8");
    console.log("Configured CHATBOT_CACHE; cache remains disabled. Review git diff -- wrangler.jsonc.");
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
