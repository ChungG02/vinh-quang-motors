/** Offline contract/behavior test plus optional HTTP verification. No database writes. */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = resolve(root,'src/site/config');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const rows = JSON.parse(await readFile(join(dir,'wordpress-permalinks.json'),'utf8'));
const aliases = JSON.parse(await readFile(join(dir,'wordpress-redirect-aliases.json'),'utf8'));
const temp = await mkdtemp(join(tmpdir(),'vq-url-'));
const origin = 'https://test.example';
let cases = 0;
try {
  // Compile the exact pure production routing modules (no Astro or D1 dependency).
  for (const name of ['wordpress-permalinks','wordpress-routing','url-policy']) {
    let source = await readFile(join(dir,name+'.ts'),'utf8');
    if (name === 'url-policy') source = source.replace('from "astro:i18n"','from "./astro-i18n"');
    const result = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true},reportDiagnostics:true});
    assert(!result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error), `TS transpile failed: ${name}`);
    await writeFile(join(temp,name+'.js'),result.outputText);
  }
  await writeFile(join(temp,'package.json'),'{"type":"commonjs"}');
  await writeFile(join(temp,'locale.js'),'exports.DEFAULT_SITE_LOCALE="vi"; exports.SITE_LOCALES=["vi","en","zh"];');
  await writeFile(join(temp,'astro-i18n.js'),'exports.getRelativeLocaleUrl=(locale,path)=> (locale === "vi" ? "/" : "/"+locale+"/")+path;');
  for (const name of ['wordpress-permalinks.json','wordpress-redirect-aliases.json']) await writeFile(join(temp,name),await readFile(join(dir,name)));
  const map = require(join(temp,'wordpress-permalinks.js'));
  const routing = require(join(temp,'wordpress-routing.js'));
  const policy = require(join(temp,'url-policy.js'));
  const req = (p,init) => new Request(origin+p,init);
  const render = (r) => new Response(new URL(r.url).pathname+new URL(r.url).search,{headers:{'content-type':'text/plain'}});
  for (const [c,slug,id,path] of rows) {
    const target = `/${c}/${encodeURIComponent(slug)}`;
    assert.equal(map.legacyPathForEntry(c,slug),path);
    assert.equal(map.findWordPressPermalink(path)?.internalPath,target);
    assert.equal(map.findWordPressPermalink(path.slice(0,-1))?.wordpressId,id);
    assert.equal(policy.entryHref(c,{id:slug,data:{}},'vi'),path);
    assert.equal(policy.translationHref(c,slug,'vi'),path);
    assert.equal(policy.searchResultHref({collection:c,slug,id},'vi'),path);
    assert.equal(policy.localizePublicHref(`https://vinhquangmotors.com.vn${path}#section`,'vi'),path+'#section');
    const rendered = await routing.routeWordPressRequest(req(path+'?utm_source=test'),render);
    assert.equal(rendered.status,200); assert.equal(await rendered.text(),target+'?utm_source=test');
    const redirected = await routing.routeWordPressRequest(req(target+'?utm_source=test'),render);
    assert.equal(redirected.status,301); assert.equal(redirected.headers.get('location'),path+'?utm_source=test');
    const slash = await routing.routeWordPressRequest(req(path.slice(0,-1)),render);
    assert.equal(slash.status,301); assert.equal(slash.headers.get('location'),path);
    cases++;
  }
  for (const [source,target] of aliases) {
    const expected = map.mappedPublicPath(target);
    const response = await routing.routeWordPressRequest(req(source),render);
    assert.equal(response.status,301); assert.equal(response.headers.get('location'),expected); cases++;
  }
  const sample = rows.find(r=>r[2]==='19012'); const path=sample[3], target=`/${sample[0]}/${sample[1]}`;
  for (const special of ['/?q=hello','/posts','/products','/api/chatbot/ask','/_emdash/admin','/_emdash/api/media/file/x','/_image?href=x','/unknown-page','/pages/dich-vu-bao-duong']) {
    const response = await routing.routeWordPressRequest(req(special),render);
    assert.equal(response.status,200); assert.equal(await response.text(),special); cases++;
  }
  for (const query of ['?_preview=token','?_edit=1']) {
    const response = await routing.routeWordPressRequest(req(target+query),render); assert.equal(response.status,200); assert.equal(await response.text(),target+query); cases++;
  }
  const post = await routing.routeWordPressRequest(req(target,{method:'POST',body:'hello'}),r=>new Response(r.method));
  assert.equal(await post.text(),'POST'); cases++;
  const head = await routing.routeWordPressRequest(req(target,{method:'HEAD'}),render);assert.equal(head.status,301);cases++;
  const missing = await routing.routeWordPressRequest(req(path),()=>new Response('missing',{status:404})); assert.equal(missing.status,404); cases++;
  assert.equal(map.mappedPublicHref('https://evil.example'+target,[origin]),undefined); cases++;
  assert.equal(policy.translationHref('posts',sample[1],'en'),'/en'+target); cases++;
  assert.equal(policy.translationHref('posts','future-new-entry','vi'),'/posts/future-new-entry'); cases++;
  const xml = `<urlset><url><loc>${origin}${target}</loc><lastmod>2025-01-11</lastmod><xhtml:link rel="alternate" href="${origin}${target}" /></url></urlset>`;
  const xmlResult = await routing.routeWordPressRequest(req('/sitemap-posts.xml'),()=>new Response(xml,{headers:{'content-type':'application/xml','etag':'old','content-length':'999'}}));
  const xmlText = await xmlResult.text(); assert(xmlText.includes(origin+path)); assert(!xmlText.includes(origin+target));assert(xmlText.includes('<lastmod>2025-01-11</lastmod>'));assert(!xmlResult.headers.has('etag'));cases++;
  const otherRedirect=await routing.routeWordPressRequest(req('/other-old-url'),()=>new Response(null,{status:301,headers:{location:target}}));assert.equal(otherRedirect.headers.get('location'),path);cases++;
  // The simulated conflicting CMS rule is intentionally rejected; suppress its expected error log.
  const originalError = console.error;
  try {
    console.error = () => {};
    const loop=await routing.routeWordPressRequest(req(path),()=>new Response(null,{status:301,headers:{location:target}}));assert.equal(loop.status,500);cases++;
  } finally { console.error = originalError; }
  console.log(`OFFLINE PASS: ${rows.length} permalink rows, ${aliases.length} redirect aliases, ${cases} scenario groups`);
} finally { await rm(temp,{recursive:true,force:true}); }

const base = process.argv.slice(2).find(a=>/^https?:\/\//u.test(a));
if (base) {
  const failures=[];let checked=0;
  const url = p=>new URL(p,base).href;
  const pathKey = p=>new URL(p,base).pathname.replace(/%[0-9a-f]{2}/giu,x=>x.toUpperCase());
  const baseOrigin = new URL(base).origin;
  const internalPaths = new Set(rows.map(([c,s])=>`/${c}/${encodeURIComponent(s)}`));
  const publicPaths = new Set(rows.map(r=>pathKey(r[3])));
  const check = (condition,message)=>{checked++;if(!condition)failures.push(message);};
  const chosen = process.argv.includes('--all') ? rows : rows.filter(r=>['7','19012','16801','5742','11818','86','102','19718'].includes(r[2]));
  for (const [c,slug,id,path] of chosen) {
    const target = `/${c}/${encodeURIComponent(slug)}`;
    try {
      const old = await fetch(url(path),{redirect:'manual',signal:AbortSignal.timeout(30000)});
      check(old.status===200,`${path}: expected 200, received ${old.status}`);
      const html=await old.text();
      const canonical=[...html.matchAll(/<link\b[^>]*>/giu)].find(m=>/\brel=["']canonical["']/iu.test(m[0]))?.[0]?.match(/\bhref=["']([^"']+)["']/iu)?.[1];
      check(Boolean(canonical)&&pathKey(canonical)===pathKey(path)&&new URL(canonical,base).origin===baseOrigin,`${path}: wrong canonical ${canonical}`);
      const internal=await fetch(url(target+'?utm_source=verify'),{redirect:'manual',signal:AbortSignal.timeout(30000)});
      check([301,308].includes(internal.status),`${target}: expected permanent redirect, received ${internal.status}`);
      const location=internal.headers.get('location');
      check(Boolean(location)&&pathKey(location)===pathKey(path)&&new URL(location,base).origin===baseOrigin&&new URL(location,base).search==='?utm_source=verify',`${target}: wrong Location ${location}`);
    } catch(e) {failures.push(`${path}: ${e.message}`);}
  }
  const indexResponse = await fetch(url('/sitemap.xml'),{signal:AbortSignal.timeout(30000)});
  const sitemapIndex = await indexResponse.text();
  check(indexResponse.ok && /<sitemapindex\b/u.test(sitemapIndex), 'sitemap index unavailable');
  const sitemapPaths = [...sitemapIndex.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(m=>new URL(m[1],base));
  for (const c of ['posts','products','pages']) {
    try {
      const pages=sitemapPaths.filter(u=>u.origin===baseOrigin && new RegExp(`^/sitemap-${c}(?:-\\d+)?\\.xml$`,'u').test(u.pathname));
      check(pages.length>0,`sitemap-${c}.xml missing from index`);
      let xml='';
      for (const page of pages) {
        const response=await fetch(page,{signal:AbortSignal.timeout(30000)});const body=await response.text();
        check(response.ok&&/<urlset\b/u.test(body),`${page.pathname} unavailable`);
        xml+=body;
      }
      const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(m=>m[1]);
      check(!urls.some(v=>internalPaths.has(pathKey(v).replace(/\/$/u,''))),`sitemap-${c}.xml contains mapped CMS compatibility URL`);
      const example=chosen.find(r=>r[0]===c);if(example)check(xml.includes(example[3]),`sitemap-${c}.xml missing ${example[3]}`);
    } catch(e){failures.push(`sitemap-${c}: ${e.message}`);}
  }
  for (const collection of ['posts','products']) {
    try {
      const response=await fetch(url(`/${collection}`),{signal:AbortSignal.timeout(30000)});
      const html=await response.text();
      const hrefs=[...html.matchAll(/<a\b[^>]*?\bhref=["']([^"']+)["']/giu)].map(m=>m[1]);
      const own=hrefs.filter(h=>h.startsWith('/')&&!h.startsWith('//') || h.startsWith(baseOrigin+'/'));
      check(response.ok&&own.some(h=>publicPaths.has(pathKey(h))),`/${collection}: no directly linked WordPress permalink`);
      check(!own.some(h=>internalPaths.has(pathKey(h).replace(/\/$/u,''))),`/${collection}: mapped CMS compatibility link remains`);
    } catch(e){failures.push(`/${collection}: ${e.message}`);}
  }
  console.log(JSON.stringify({status:failures.length?'FAIL':'PASS',base,checked,failures},null,2));if(failures.length)process.exitCode=1;
}
