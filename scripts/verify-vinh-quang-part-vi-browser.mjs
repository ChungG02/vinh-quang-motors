/** PAT VI browser audit. GET/HEAD only; POSTs are blocked or fulfilled with explicit mock responses. */
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
const args = process.argv.slice(2);
const baseArg = args[args.indexOf('--base-url') + 1];
if (!args.includes('--base-url') || !baseArg) throw new Error('Use --base-url https://your-staging-or-production-host');
const base = new URL(baseArg).origin;
if (!/^https?:/.test(base)) throw new Error('Invalid base URL');
let pw;
try { pw = createRequire(resolve('.cache/vq-browser/package.json'))('playwright'); }
catch { console.error('Install: npm install --prefix .cache/vq-browser --no-save playwright; then npx --prefix .cache/vq-browser playwright install chromium'); process.exit(2); }
const browser = await pw.chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const results = [], reportDir = resolve('.cache/browser-reports/part-vi');
let mockMode = null, posted = 0;
await mkdir(reportDir, { recursive: true });
const report = (id, name, state, details = '') => { results.push({ id, name, state, details }); console.log(`${state} ${id} ${name}${details ? `: ${details}` : ''}`); };
const check = (id, name, condition, details = '') => report(id, name, condition ? 'PASS' : 'FAIL', details);
await context.route('**/*', async route => {
  const req = route.request(); const u = new URL(req.url());
  if (u.origin === base && u.pathname.replace(/\/$/, '') === '/api/vinh-quang/requests' && mockMode) {
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ok:true, enabled:true, today:'2026-12-09', validThrough:'2027-01-31', closedDates:['2027-01-01']}) });
    if (req.method() === 'POST') {
      posted++; if (mockMode === 'network-error') return route.abort('failed');
      return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,message:'PAT mock: hệ thống chưa sẵn sàng'})});
    }
  }
  if (!['GET','HEAD'].includes(req.method())) return route.abort('blockedbyclient');
  return route.continue();
});
const page = await context.newPage();
const api = context.request;
const paths = ['/','/products','/posts','/pages/lien-he','/pages/dat-lich-bao-duong-sua-chua','/pages/hoi-dap-ve-o-to'];
const urls = new Set();
const firstDetail = { products: null, posts: null };
async function go(path) { return page.goto(new URL(path, base).href, { waitUntil:'domcontentloaded', timeout:30000 }); }
async function safe(id, name, fn) { try { await fn(); } catch (e) { report(id,name,'FAIL',String(e.message).slice(0,250)); } }
try {
  for (const path of paths) await safe('FUNC-005',path,async()=>{
    const response = await go(path); check('FUNC-005',`HTTP ${path}`,response?.ok() && new URL(page.url()).origin === base);
    const links = await page.locator('header a[href], footer a[href], main a[href]').evaluateAll(nodes => nodes.map(a=>a.href));
    for (const link of links) {
      const u = new URL(link); if (u.origin !== base || u.pathname.startsWith('/_emdash') || u.pathname.startsWith('/api/') || /\.(?:jpg|jpeg|png|webp|gif|pdf|svg|zip)$/i.test(u.pathname)) continue;
      u.hash=''; urls.add(u.href);
      for (const k of ['products','posts']) if (!firstDetail[k] && new RegExp(`^/${k}/[^/]+/?$`).test(u.pathname)) firstDetail[k]=u.href;
    }
  });
  // Bounded, sequential GET crawl; never claim unvisited links passed.
  const limit = 120; const candidates = [...urls].slice(0,limit);
  for (const url of candidates) await safe('FUNC-005','link '+new URL(url).pathname,async()=>{const r=await api.get(url,{timeout:15000,maxRedirects:5});check('FUNC-005','link '+new URL(url).pathname,r.ok(),`HTTP ${r.status()}`); await r.dispose();});
  if(urls.size>limit) report('FUNC-005','additional links','NOT_TESTED',`${urls.size-limit} beyond crawl limit`);
  await safe('FUNC-005','mobile navigation',async()=>{await page.setViewportSize({width:390,height:844});await go('/');const toggle=page.locator('[data-menu-toggle]');await toggle.click();check('FUNC-005','mobile open',await toggle.getAttribute('aria-expanded')==='true');await page.keyboard.press('Escape');check('FUNC-005','mobile close',await toggle.getAttribute('aria-expanded')==='false' && await page.evaluate(()=>document.body.style.overflow!=='hidden'));await page.setViewportSize({width:1440,height:900});});
  await safe('FUNC-004','confirmation direct access',async()=>{const r=await api.get(base+'/pages/da-gui-cau-hoi-thanh-cong',{maxRedirects:0});check('FUNC-004','direct access redirects with noindex',r.status()===303 && /noindex/i.test(r.headers()['x-robots-tag']||'') && /hoi-dap-ve-o-to/.test(r.headers().location||''));await r.dispose();const sitemap=await api.get(base+'/sitemap-pages.xml');const xml=await sitemap.text();check('FUNC-004','confirmation excluded from pages sitemap',sitemap.ok() && /<urlset\b/i.test(xml) && !xml.includes('da-gui-cau-hoi-thanh-cong'));await sitemap.dispose();});
  for (const [q,expect] of [['lọc dầu',true],['loc dau',true],['zzzzpatnotfound928374',false]]) await safe('FUNC-006',`search ${q}`,async()=>{const response=await go(`/search?q=${encodeURIComponent(q)}&collection=products`);const results=await page.locator('.search-result').count();check('FUNC-006',`search ${q}`,!!response?.ok()&&(expect?results>0:results===0),`${results} results`);if(expect&&results) check('FUNC-006','product-only filter',await page.locator('.search-result a.result-link').evaluateAll(nodes=>nodes.every(a=>new URL(a.href).pathname.startsWith('/products/'))));});
  await safe('FUNC-006','reset search',async()=>{await page.locator('.search-reset').click();check('FUNC-006','reset',!new URL(page.url()).search && await page.locator('input[name=q]').inputValue()==='');});
  for(const kind of ['products','posts']) await safe('FUNC-006',`${kind} pagination`,async()=>{
    await go('/'+kind);const current=await page.locator(`main a[href*="/${kind}/"]`).evaluateAll(nodes=>[...new Set(nodes.map(n=>new URL(n.href).pathname))]);const next=page.locator('main a[href*="cursor="]').first();if(!await next.count()){report('FUNC-006',`${kind} pagination`,'NOT_TESTED','No next cursor on initial page');return;}await next.click();await page.waitForLoadState('domcontentloaded');const following=await page.locator(`main a[href*="/${kind}/"]`).evaluateAll(nodes=>[...new Set(nodes.map(n=>new URL(n.href).pathname))]);check('FUNC-006',`${kind} next page no duplicates`,current.length>0&&following.length>0&&following.every(x=>!current.includes(x)));await page.goBack({waitUntil:'domcontentloaded'});check('FUNC-005',`${kind} back`,!new URL(page.url()).searchParams.has('cursor'));await page.goForward({waitUntil:'domcontentloaded'});check('FUNC-005',`${kind} forward`,new URL(page.url()).searchParams.has('cursor'));});
  await safe('FUNC-007','contact links',async()=>{await go('/pages/lien-he');const links=await page.locator('a[href^="tel:"],a[href^="mailto:"],a[href*="google.com/maps"]').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')));check('FUNC-007','telephone/email/maps syntax',links.some(x=>/^tel:\+?\d+$/i.test(x||''))&&links.some(x=>/^mailto:[^\s@]+@[^\s@]+/i.test(x||''))&&links.some(x=>/google\.com\/maps/i.test(x||'')));report('FUNC-007','verify business contact and social accounts','NOT_TESTED','Compare to approved company contact list; external calls/messages not sent');});
  for(const path of [firstDetail.products,'/pages/gioi-thieu'].filter(Boolean)) await safe('FUNC-007',`gallery ${path}`,async()=>{await go(path);const item=page.locator('a[data-lightbox-item]').first();if(!await item.count()){report('FUNC-007','gallery','NOT_TESTED','No shared Lightbox on this route');return;}await item.click();const dialog=page.locator('dialog[data-lightbox-dialog][open]');check('FUNC-007','open',await dialog.isVisible());const next=dialog.locator('[data-lightbox-next]');if(await next.isVisible()&&await next.isEnabled()){const old=await dialog.locator('[data-lightbox-image]').getAttribute('src');await next.click();check('FUNC-007','next',old!==await dialog.locator('[data-lightbox-image]').getAttribute('src'));}await page.keyboard.press('Escape');check('FUNC-007','escape and scroll restored',await dialog.count()===0&&await page.evaluate(()=>document.body.style.overflow!=='hidden'));});
  for(const [id,path] of [['FUNC-001','/pages/dat-lich-bao-duong-sua-chua'],['FUNC-002','/pages/lien-he'],['FUNC-003','/pages/hoi-dap-ve-o-to']]) await safe(id,'form UI mocked failure',async()=>{
    mockMode='network-error';posted=0;await go(path);const form=page.locator('form[data-vq-form]');await form.waitFor();const submit=form.locator('button[type=submit]');await submit.waitFor();await page.waitForFunction(()=>!document.querySelector('form[data-vq-form] button[type=submit]')?.disabled);await submit.click();check(id,'missing fields no request',posted===0);await form.locator('[name=name]').fill('PAT TEST');await form.locator('[name=phone]').fill('0900000000');const vehicle=form.locator('[name=vehicle]');if(await vehicle.count())await vehicle.fill('Xe kiểm thử');const date=form.locator('[name=date]');if(await date.count())await date.fill('2026-12-10');const message=form.locator('[name=message]');if(await message.count())await message.fill('Dữ liệu mô phỏng, không gửi tới hệ thống thật');await form.locator('[name=consent]').check();await submit.click();await form.locator('[data-form-status][data-kind=error]').waitFor({timeout:12000});check(id,'mock network error not success',posted===1);mockMode=null;});
  report('FUNC-001/002/003','actual persisted staging requests + employee acknowledgement','NOT_TESTED','Browser script blocks every real POST. Use isolated staging and masked D1 evidence.');
}finally{await writeFile(resolve(reportDir,'results.json'),JSON.stringify({base,generatedAt:new Date().toISOString(),scope:'read-only and mock UI failures',results},null,2));await browser.close();}
if(results.some(r=>r.state==='FAIL'))process.exitCode=1;
