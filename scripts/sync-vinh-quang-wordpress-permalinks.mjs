/** Regenerate the two compact URL indexes after an approved seed update. Never writes seed or D1. */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const seedPath = resolve(root, 'seed/seed.json');
const dir = resolve(root, 'src/site/config');
const key = (p) => (new URL(p, 'https://local.invalid').pathname.replace(/\/+$/u, '') || '/').replace(/%[0-9a-f]{2}/giu, x => x.toUpperCase());
const internal = (c, slug) => `/${c}/${encodeURIComponent(slug)}`;
const allowed = new Set(['vinhquangmotors.com.vn', 'www.vinhquangmotors.com.vn']);
export function buildIndexes(seed) {
  const rows = [], aliases = [], publicKeys = new Set(), targets = new Map(), publishedInternal = new Set();
  for (const c of ['pages','posts','products']) {
    for (const e of seed.content?.[c] ?? []) {
      if (e.status !== 'published' || (e.locale ?? seed.defaultLocale ?? 'vi') !== 'vi') continue;
      assert(typeof e.slug === 'string' && e.slug && !/[/?#\\]/u.test(e.slug), `Invalid slug: ${e.slug}`);
      publishedInternal.add(key(internal(c,e.slug)));
      if (!e.data?.legacy_url) continue;
      const url = new URL(e.data.legacy_url);
      const id = String(e.data.legacy_wp_id ?? '');
      assert(['http:','https:'].includes(url.protocol) && allowed.has(url.hostname.toLowerCase()) && !url.username && !url.password && !url.port && !url.search && !url.hash, `Invalid legacy_url: ${url.href}`);
      assert(/^\d+$/u.test(id), `Missing WordPress ID: ${c}/${e.slug}`);
      const segments = url.pathname.split('/').filter(Boolean);
      assert(c === 'pages' ? segments.length === 1 : segments.length === 2 && segments[0] === id, `Invalid legacy URL shape: ${url.href}`);
      const pub = key(url.pathname), target = key(internal(c,e.slug));
      assert(!/^\/(?:_|\.|api(?:\/|$)|posts(?:\/|$)|products(?:\/|$)|pages(?:\/|$)|category(?:\/|$)|tag(?:\/|$)|type(?:\/|$)|search(?:\/|$)|sitemap(?:[.-]|$)|robots\.txt$)/u.test(pub), `Reserved URL: ${url.pathname}`);
      assert(!publicKeys.has(pub) && !targets.has(target), `Duplicate URL: ${url.pathname}`);
      publicKeys.add(pub); targets.set(target, [c,e.slug,id,url.pathname]); rows.push([c,e.slug,id,url.pathname]);
    }
  }
  const aliasKeys = new Map();
  for (const r of seed.redirects ?? []) {
    if (![301,308].includes(Number(r.type)) || typeof r.source !== 'string' || typeof r.destination !== 'string') continue;
    if (!r.source.startsWith('/') || r.source.startsWith('//') || !r.destination.startsWith('/') || r.destination.startsWith('//') || /[?#\\]/u.test(r.source+r.destination)) continue;
    const src = key(r.source), dest = key(r.destination);
    if (publicKeys.has(src) || targets.has(src) || publishedInternal.has(src) || !targets.has(dest)) continue;
    // Only compatibility CMS routes here. Raw Unicode spelling of source URLs
    // is already handled by pathnameKey in the runtime index.
    if (!/^\/(?:posts|products|pages)\/[^/]+$/u.test(src)) continue;
    assert(!aliasKeys.has(src) || aliasKeys.get(src) === dest, `Conflicting redirect: ${src}`);
    aliasKeys.set(src,dest);
  }
  for (const pair of aliasKeys) aliases.push(pair);
  rows.sort((a,b) => a.join('\t') < b.join('\t') ? -1 : a.join('\t') > b.join('\t') ? 1 : 0);
  aliases.sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return {rows,aliases};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const seed = JSON.parse(await readFile(seedPath,'utf8'));
  const {rows,aliases} = buildIndexes(seed);
  if (process.argv.includes('--check')) {
    const existingRows = JSON.parse(await readFile(resolve(dir,'wordpress-permalinks.json'),'utf8'));
    const existingAliases = JSON.parse(await readFile(resolve(dir,'wordpress-redirect-aliases.json'),'utf8'));
    const normalize = a => a.map(r=>r.join('\t')).sort();
    assert.deepEqual(normalize(existingRows),normalize(rows),'Permalink index differs from seed; regenerate after checking the changes');
    assert.deepEqual(normalize(existingAliases),normalize(aliases),'Redirect alias index differs from seed');
  } else {
    await writeFile(resolve(dir,'wordpress-permalinks.json'),JSON.stringify(rows)+'\n');
    await writeFile(resolve(dir,'wordpress-redirect-aliases.json'),JSON.stringify(aliases)+'\n');
  }
  console.log(JSON.stringify({status:'PASS',permalinks:rows.length,aliases:aliases.length,counts:Object.fromEntries(['pages','posts','products'].map(c=>[c,rows.filter(r=>r[0]===c).length]))},null,2));
}
