/** PAT VII: read-only browser acceptance, screenshots, optional video/axe. No real form submissions. */
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const widths = args.includes('--quick') ? [1440, 390] : [1280,1440,1920,768,1024,320,375,390,430];
const selected = option('--browser','chromium');
if (!['chromium','chrome','msedge','firefox','webkit'].includes(selected)) throw new Error('Use --browser chromium|chrome|msedge|firefox|webkit');
const originArg = option('--base-url');
if (!originArg) throw new Error('Use --base-url https://your-website');
const base = new URL(originArg).origin;
if (!/^https?:\/\//.test(base)) throw new Error('Invalid base URL');
const req = createRequire(resolve('.cache/vq-browser/package.json'));
let pw; try {pw=req('playwright');} catch {throw new Error('Install Playwright: npm install --prefix .cache/vq-browser --no-save playwright axe-core');}
let axeSource; try {axeSource=await readFile(req.resolve('axe-core/axe.min.js'),'utf8');} catch {}
const engine = ['chrome','msedge'].includes(selected) ? 'chromium' : selected;
const reportDir=resolve('.cache/browser-reports/part-vii',selected);
await mkdir(join(reportDir,'screenshots'),{recursive:true});
const results=[];
const report=(id,name,state,details='')=>{results.push({id,name,state,details});console.log(`${state} ${id} ${name}${details?` — ${typeof details==='string'?details:JSON.stringify(details)}`:''}`);};
const check=(id,name,condition,details='')=>report(id,name,condition?'PASS':'FAIL',details);
const safe=async(id,name,fn)=>{try {await fn();} catch(error){report(id,name,'FAIL',String(error?.message??error).slice(0,450));}};
const label=(path)=>path.replace(/^https?:\/\/[^/]+/,'').replace(/[^a-z0-9_-]+/gi,'_').replace(/^_+|_+$/g,'')||'home';
const browser=await pw[engine].launch({headless:true,...(['chrome','msedge'].includes(selected)?{channel:selected}:{})});
const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',...(args.includes('--video')?{recordVideo:{dir:join(reportDir,'video'),size:{width:1440,height:900}}}:{})});
let blocked=0;
await context.route('**/*', route=>{if (!['GET','HEAD','OPTIONS'].includes(route.request().method())){blocked++;return route.abort('blockedbyclient');}return route.continue();});
await context.addInitScript(()=>{
  window.__patVitals={lcp:null,cls:0};
  try {new PerformanceObserver(list=>{for(const e of list.getEntries())window.__patVitals.lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});}catch{}
  try {new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.__patVitals.cls+=e.value;}).observe({type:'layout-shift',buffered:true});}catch{}
});
const page=await context.newPage();page.setDefaultTimeout(12000);
let network=[],pageErrors=[],consoleErrors=[];
const safeURL=(value)=>{try{const u=new URL(value);return u.origin+u.pathname;}catch{return String(value).slice(0,150);}};
page.on('response',r=>{if(r.status()>=400)network.push({url:safeURL(r.url()),status:r.status()});});
page.on('requestfailed',r=>{const error=r.failure()?.errorText||'';if(!/ERR_ABORTED|NS_BINDING_ABORTED|blockedbyclient/i.test(error))network.push({url:safeURL(r.url()),error});});
page.on('pageerror',e=>pageErrors.push(String(e.message).replace(/https?:\/\/\S+/g,'[URL]').slice(0,300)));
page.on('console',m=>{if(m.type()==='error')consoleErrors.push(String(m.text()).replace(/https?:\/\/\S+/g,'[URL]').slice(0,300));});
async function go(path){network=[];pageErrors=[];consoleErrors=[];const response=await page.goto(new URL(path,base).href,{waitUntil:'domcontentloaded',timeout:35000});await page.evaluate(()=>Promise.race([document.fonts?.ready||Promise.resolve(),new Promise(r=>setTimeout(r,1800))]));await page.waitForTimeout(250);return response;}
const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
async function shot(name){await page.screenshot({path:join(reportDir,'screenshots',name+'.png'),animations:'allow',timeout:15000});}
async function activeHome(index){
  await page.waitForFunction(i=>document.querySelector('[data-journey]')?.dataset.activeStep===String(i),index,{timeout:3000});
  return page.evaluate(i=>{const root=document.querySelector('[data-journey]');const cards=[...root.querySelectorAll('[data-journey-stage]')],stops=[...root.querySelectorAll('.journey-stop')];const selected=cards.filter(c=>c.getAttribute('aria-pressed')==='true');const stop=stops[i],car=root.querySelector('.journey-car');const a=stop.getBoundingClientRect(),b=car.getBoundingClientRect();const vertical=matchMedia('(max-width:56.25rem)').matches;const delta=vertical?Math.abs(a.top+a.height/2-b.top-b.height/2):Math.abs(a.left+a.width/2-b.left-b.width/2);return {ok:selected.length===1&&selected[0]===cards[i]&&cards[i].classList.contains('is-active')&&stops.filter(s=>s.classList.contains('is-active')).length===1&&stop.classList.contains('is-active')&&stops.every((s,j)=>s.classList.contains('is-passed')===(j<i))&&delta<3,delta};},index);
}
async function homeScroll(index){await page.evaluate(i=>{const root=document.querySelector('[data-journey]'),cards=[...root.querySelectorAll('[data-journey-stage]')];let target;if(matchMedia('(max-width:56.25rem)').matches){const r=cards[i].getBoundingClientRect();target=scrollY+r.top+r.height/2-innerHeight*.48;}else{const r=root.getBoundingClientRect();target=scrollY+r.top-innerHeight*.82+(innerHeight*.6)*i/Math.max(1,cards.length-1);}window.scrollTo({top:target,behavior:'instant'});},index);await settle();}
async function testHome(width){
  await safe('ANIM-001',`5 steps + scroll both directions ${width}`,async()=>{const n=await page.locator('[data-journey-stage]').count();check('ANIM-001',`CMS 5 cards and stops ${width}`,n===5&&await page.locator('.journey-stop').count()===5,`${n} cards`);if(n!==5)return;let all=true;for(const i of [0,1,2,3,4,3,2,1,0]){await homeScroll(i);const actual=await activeHome(i);all&&=actual.ok;}check('ANIM-001',`forward/reverse synchronized ${width}`,all);await homeScroll(2);await shot(`journey_${width}`);});
  await safe('ANIM-003',`rapid step selection ${width}`,async()=>{const cards=page.locator('[data-journey-stage]');if(await cards.count()!==5){report('ANIM-003',`rapid ${width}`,'NOT_TESTED','five-step timeline missing');return;}for(const i of [0,1,2,0]){await cards.nth(i).click();const a=await activeHome(i);check('ANIM-003',`click ${i+1} at ${width}`,a.ok);}await page.waitForTimeout(1100);check('ANIM-003',`selection persists without scroll ${width}`,(await activeHome(0)).ok);await cards.first().focus();await page.keyboard.press('End');check('ANIM-003',`keyboard End ${width}`,(await activeHome(4)).ok);});
  await safe('ANIM-002',`orbit ${width}`,async()=>{
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    const orbit=page.locator('.brand-orbit');
    if(!await orbit.count()){report('ANIM-002',`orbit ${width}`,'FAIL','orbit missing');return;}
    check('ANIM-002',`no pause control ${width}`,await orbit.locator('[data-orbit-toggle],.orbit-control').count()===0);
    const dial=orbit.locator('.brand-orbit__dial');
    const fit=await orbit.evaluate(root=>{
      const dial=root.querySelector('.brand-orbit__dial'),chips=[...root.querySelectorAll('.orbit-chip')];
      const animations=[...dial.getAnimations(),...chips.flatMap(c=>c.getAnimations())];
      if(animations.length<chips.length+1)return{ok:false,reason:'CSS animations missing'};
      const previous=animations.map(a=>({time:a.currentTime,state:a.playState}));
      let overlap=0,outside=0,cropped=0;const box=root.getBoundingClientRect();
      try{
        animations.forEach(a=>a.pause());
        for(let t=0;t<48000;t+=3000){
          animations.forEach(a=>a.currentTime=t);
          const rects=chips.map(c=>c.getBoundingClientRect());
          rects.forEach((a,i)=>{
            if(a.left<box.left-1||a.right>box.right+1||a.top<box.top-1||a.bottom>box.bottom+1)outside++;
            if(chips[i].scrollWidth>chips[i].clientWidth+2||chips[i].scrollHeight>chips[i].clientHeight+2)cropped++;
            for(let j=i+1;j<rects.length;j++){const b=rects[j];if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)overlap++;}
          });
        }
      }finally{animations.forEach((a,i)=>{a.currentTime=previous[i].time;if(previous[i].state==='running'||previous[i].state==='pending')a.play();});}
      return{ok:!outside&&!overlap&&!cropped,overlap,outside,cropped,logos:chips.length};
    });
    check('ANIM-002',`16 orbit positions ${width}`,fit.ok,fit);
    try{
      for(const reducedMotion of ['no-preference','reduce']){
        await page.emulateMedia({reducedMotion});await settle();
        const before=await dial.evaluate(e=>getComputedStyle(e).transform);
        await page.waitForTimeout(250);
        const running=await orbit.evaluate(root=>[...root.querySelectorAll('.brand-orbit__dial,.orbit-chip')].every(e=>{const s=getComputedStyle(e);return s.animationName!=='none'&&s.animationPlayState==='running'&&s.animationIterationCount==='infinite';}));
        check('ANIM-002',`always rotating (${reducedMotion}) ${width}`,running&&before!==await dial.evaluate(e=>getComputedStyle(e).transform));
      }
      await shot(`orbit_reduced_${width}`);
    }finally{await page.emulateMedia({reducedMotion:'no-preference'});}
  });
  if(width===1440||width===390)await safe('ANIM-003',`home gallery ${width}`,async()=>{const trigger=page.locator('[data-zoomable]').first();if(!await trigger.count()){report('ANIM-003',`home gallery ${width}`,'NOT_TESTED','no gallery data');return;}await trigger.click();const dialog=page.locator('#home-lightbox[open]');check('ANIM-003',`modal open ${width}`,await dialog.isVisible());const next=dialog.locator('[data-home-next]');if(await next.isVisible()){const old=await dialog.locator('.lightbox-caption').innerText();await next.click();check('ANIM-003',`gallery next ${width}`,old!==await dialog.locator('.lightbox-caption').innerText());await page.keyboard.press('ArrowLeft');check('ANIM-003',`gallery previous keyboard ${width}`,old===await dialog.locator('.lightbox-caption').innerText());}await shot(`home_gallery_${width}`);await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});check('ANIM-003',`escape/focus/scroll ${width}`,await trigger.evaluate(e=>document.activeElement===e&&document.body.style.overflow!=='hidden'));});
  await safe('ANIM-003', `menu ${width}`, async () => {
    await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    const toggle = page.locator('[data-menu-toggle]');
    const before = page.url();
    const pathOf = (value) => new URL(value, base).pathname.replace(/\/+$/, '') || '/';
    const mobile = width <= 1200;
    let parentLink, sub, menu;
    if (mobile) {
      await toggle.click();
      const panel = page.locator('[data-menu-panel]');
      check('RESP-001', `mobile menu ${width}`, await panel.isVisible() && await toggle.getAttribute('aria-expanded') === 'true');
      check('ANIM-003', `modal initial focus ${width}`, await panel.locator('[data-menu-close]').evaluate(e=>document.activeElement===e));
      const homeLinks = await panel.locator('nav .mobile-main-link').evaluateAll(nodes => nodes.map(a=>a.href));
      check('XI-02', `no duplicate home links ${width}`, homeLinks.filter(url=>new URL(url).origin===base && pathOf(url)==='/').length === 1);
      parentLink = panel.locator('.mobile-item__row .mobile-main-link').filter({hasText:/^\s*Dịch vụ\s*$/i}).first();
      const row = parentLink.locator('..');
      sub = row.locator('[data-mobile-submenu-toggle]');
      if (!await sub.count()) throw new Error('Service mobile disclosure missing');
      menu = panel.locator('#'+await sub.getAttribute('aria-controls'));
      check('ANIM-003', `initial submenu closed ${width}`, await sub.getAttribute('aria-expanded')==='false' && !(await menu.isVisible()));
      const size = await sub.boundingBox();
      check('XI-01', `mobile disclosure target ${width}`, !!size && size.width>=44 && size.height>=44);
      await sub.click();
      check('ANIM-003', `submenu expand ${width}`, await sub.getAttribute('aria-expanded')==='true' && await menu.isVisible());
      check('XI-01', `mobile arrow does not navigate ${width}`, page.url()===before && await panel.isVisible());
      check('XI-01', `mobile six service links ${width}`, await menu.locator('a.mobile-child').count()===6);
      await sub.click();
      check('ANIM-003', `submenu collapse ${width}`, await sub.getAttribute('aria-expanded')==='false' && !(await menu.isVisible()));
      await sub.focus();
      await page.keyboard.press('Enter');
      check('XI-01', `keyboard Enter ${width}`, await sub.getAttribute('aria-expanded')==='true' && await menu.isVisible());
      await page.keyboard.press('Space');
      check('XI-01', `keyboard Space ${width}`, await sub.getAttribute('aria-expanded')==='false' && !(await menu.isVisible()));
      for(let i=0;i<25;i++) await page.keyboard.press('Tab');
      check('TECH-001', `menu keyboard focus confined ${width}`, await panel.evaluate(e=>e.contains(document.activeElement)));
      await shot(`mobile_menu_${width}`);
      await page.keyboard.press('Escape');
      check('ANIM-003', `menu restored ${width}`, await toggle.evaluate(e=>e.getAttribute('aria-expanded')==='false'&&document.activeElement===e&&document.body.style.overflow!=='hidden'));
      await toggle.click();
      check('XI-01', `reopen resets submenu ${width}`, await sub.getAttribute('aria-expanded')==='false' && !(await menu.isVisible()));
    } else {
      // Desktop is deliberately the pre-XI implementation, not a split button.
      const item = page.locator('.desktop-nav__item.has-children').first();
      if (!await item.count()) { report('ANIM-003', `desktop submenu ${width}`, 'NOT_TESTED', 'no submenu'); return; }
      parentLink = item.locator('.desktop-nav__link');
      menu = item.locator('.desktop-nav__children');
      check('XI-01', `original desktop markup ${width}`, await item.locator('[data-desktop-submenu-toggle]').count()===0 && await parentLink.locator('span[aria-hidden="true"]').count()===1);
      await parentLink.hover();
      check('ANIM-003', `hover submenu ${width}`, await menu.isVisible() && await parentLink.getAttribute('aria-expanded')==='true');
      await parentLink.focus();
      await page.keyboard.press('Escape');
      check('ANIM-003', `Escape desktop submenu ${width}`, !await menu.isVisible());
      await page.mouse.move(0,0);
      await page.locator('.site-brand').focus();
    }
    const desktopService = page.locator('.desktop-nav__item.has-children').filter({has:page.locator('.desktop-nav__link').filter({hasText:/^\s*Dịch vụ(?:\s*▾)?\s*$/i})}).first();
    const mobileService = page.locator('.mobile-item').filter({has:page.locator('.mobile-main-link').filter({hasText:/^\s*Dịch vụ\s*$/i})}).first();
    const desktopChildren = await desktopService.locator('.desktop-nav__children a').evaluateAll(nodes=>nodes.map(a=>a.href));
    const mobileChildren = await mobileService.locator('.mobile-submenu a').evaluateAll(nodes=>nodes.map(a=>a.href));
    check('CMS-002', `same ordered CMS service URLs ${width}`, desktopChildren.length===6 && JSON.stringify(desktopChildren)===JSON.stringify(mobileChildren));
    const href = await parentLink.getAttribute('href');
    const controls = await (mobile ? sub : parentLink).getAttribute('aria-controls');
    check('CMS-002', `service parent remains a distinct CMS link ${width}`, !!href && new URL(href,base).origin===base && pathOf(href)==='/pages/dich-vu' && await parentLink.evaluate(e=>e.tagName==='A') && (!mobile || await sub.evaluate(e=>e.tagName==='BUTTON')) && !!controls && await menu.getAttribute('id')===controls);
    if (width===390 || width===1440) {
      await Promise.all([page.waitForURL(url=>pathOf(url.href)==='/pages/dich-vu'), parentLink.click()]);
      check('XI-01', `parent click opens service overview ${width}`, new URL(page.url()).origin===base && pathOf(page.url())==='/pages/dich-vu');
      await go('/');
      const child = mobile ? mobileService.locator('.mobile-submenu a').first() : desktopService.locator('.desktop-nav__children a').first();
      if (mobile) { await toggle.click(); await sub.click(); }
      else await desktopService.locator('.desktop-nav__link').hover();
      const childHref = await child.getAttribute('href');
      if (!childHref || new URL(childHref,base).origin!==base) throw new Error('Expected internal service child URL');
      const childPath = pathOf(childHref);
      await Promise.all([page.waitForURL(url=>url.origin===base && pathOf(url.href)===childPath), child.click()]);
      check('XI-01', `child click opens service detail ${width}`, new URL(page.url()).origin===base && pathOf(page.url())===childPath);
      await go('/');
    } else if (mobile) {
      await page.keyboard.press('Escape');
    }
  });
}
async function inspect(path,width,response){
  const layout=await page.evaluate(()=>{
    const root=document.documentElement;const vw=root.clientWidth;
    const selectors='main h1,.hero-copy,.journey-step,.form-panel,.vq-form,.site-brand,.header-cta,.mobile-bar a,.product-card,.post-card,.news-card,.article-card,.prose-table-scroll';
    const overflow=[...document.querySelectorAll(selectors)].filter(el=>{if(!el.getClientRects().length||el.closest('[hidden]'))return false;const r=el.getBoundingClientRect();return r.left<-2||r.right>vw+2;}).map(e=>e.className||e.tagName).slice(0,20);
    const tables=[...document.querySelectorAll('.prose table')].filter(t=>t.getClientRects().length>0).map(t=>{const w=t.closest('.prose-table-scroll');return{wrapped:!!w,overflow:w?w.scrollWidth>w.clientWidth+1:false,keyboard:!!w&&w.tabIndex===0};});
    const images=[...document.querySelectorAll('main img')].filter(i=>i.getAttribute('src')&&!i.hidden&&i.getClientRects().length&&i.complete&&i.naturalWidth===0).map(i=>{try{const u=new URL(i.currentSrc||i.src);return u.origin+u.pathname;}catch{return 'invalid image';}}).slice(0,12);
    return {vw,scrollWidth:root.scrollWidth,overflow,tables,images,h1:document.querySelectorAll('main h1').length,title:document.title,description:document.querySelector('meta[name="description"]')?.content||'',canonical:document.querySelector('link[rel="canonical"]')?.href||'',lang:root.lang,robots:document.querySelector('meta[name="robots"]')?.content||'',lcp:window.__patVitals?.lcp,cls:window.__patVitals?.cls};
  });
  check('RESP-001',`${path} ${width}px`,response?.ok()&&layout.scrollWidth<=layout.vw+2&&layout.overflow.length===0,{viewport:layout.vw,scrollWidth:layout.scrollWidth,overflow:layout.overflow});
  if(layout.tables.length)check('RESP-001',`table scroll ${path} ${width}`,layout.tables.every(t=>t.wrapped&&(!t.overflow||t.keyboard)),layout.tables);
  if(width===1440||width===390){
    let canonicalOK=false;try{const u=new URL(layout.canonical);canonicalOK=u.origin===base&&u.protocol===new URL(base).protocol;}catch{}
    check('TECH-001',`HTTP & metadata ${path} ${width}`,response?.ok()&&new URL(page.url()).origin===base&&!!layout.title&&!!layout.description&&canonicalOK&&!!layout.lang&&layout.h1===1,{title:layout.title,description:!!layout.description,canonical:layout.canonical,lang:layout.lang,h1:layout.h1,robots:layout.robots});
    report('TECH-001',`lab snapshot ${path} ${width}`,'INFO',{lcpMs:layout.lcp??null,cls:layout.cls??null,note:'single navigation sample, not field p75; INP not measured'});
    const mixed=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.startsWith('http://')).length);if(base.startsWith('https:'))check('TECH-001',`HTTPS ${path} ${width}`,page.url().startsWith('https:')&&mixed===0);
    check('TECH-001',`JS and internal resource errors ${path} ${width}`,pageErrors.length===0&&network.filter(x=>x.url.startsWith(base+'/')).length===0&&layout.images.filter(x=>x.startsWith(base+'/')).length===0,{pageErrors,internal:network.filter(x=>x.url.startsWith(base+'/')),brokenInternalImages:layout.images.filter(x=>x.startsWith(base+'/'))});
    if(consoleErrors.length||network.some(x=>!x.url.startsWith(base+'/'))||layout.images.some(x=>!x.startsWith(base+'/')))report('TECH-001',`console/external resources ${path} ${width}`,'REVIEW',{consoleErrors,external:network.filter(x=>!x.url.startsWith(base+'/')),brokenExternalImages:layout.images.filter(x=>!x.startsWith(base+'/'))});
    if(axeSource){try{await page.evaluate(axeSource);const axe=await page.evaluate(async()=>{const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return{violations:r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.length,targets:v.nodes.slice(0,8).map(n=>n.target)})),incomplete:r.incomplete.map(v=>({id:v.id,nodes:v.nodes.length}))};});check('TECH-001',`axe ${path} ${width}`,axe.violations.length===0,axe);if(axe.incomplete.length)report('TECH-001',`axe manual review ${path} ${width}`,'REVIEW',axe.incomplete);}catch(e){report('TECH-001',`axe ${path} ${width}`,'NOT_TESTED',String(e.message).slice(0,150));}}
  }
  await shot(`${label(path)}_${width}`);
}
try{
  const paths=['/','/pages/quy-trinh-ky-thuat','/pages/bang-ma-chan-doan-mitsubishi-xpander','/pages/bao-hanh-sua-chua','/pages/lien-he','/pages/dat-lich-bao-duong-sua-chua','/pages/hoi-dap-ve-o-to','/pages/gioi-thieu','/posts','/products','/search'];
  for(const kind of ['posts','products'])await safe('RESP-001',`discover ${kind} detail`,async()=>{await go('/'+kind);const detail=await page.locator(`main a[href*="/${kind}/"]`).evaluateAll((nodes,k)=>nodes.map(n=>new URL(n.href)).find(u=>u.origin===location.origin&&new RegExp(`^/${k}/[^/]+/?$`).test(u.pathname))?.pathname||null,kind);if(detail)paths.push(detail);else report('RESP-001',`${kind} detail`,'NOT_TESTED','no detail URL found');});
  for(const width of widths){await page.setViewportSize({width,height:width<=430?844:900});for(const path of paths)await safe('RESP-001',`${path} ${width}px`,async()=>{const response=await go(path);await inspect(path,width,response);if(path==='/')await testHome(width);if(path==='/pages/quy-trinh-ky-thuat'&&(width===390||width===1440))await safe('ANIM-001',`service detail ${width}`,async()=>{const cards=page.locator('[data-journey-card]'),steps=page.locator('[data-process-step]');check('ANIM-001',`detail 5 steps ${width}`,await cards.count()===5&&await steps.count()===5);if(await steps.count()!==5)return;for(const i of [0,1,2,3,4,3,2,1,0]){await steps.nth(i).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForFunction(x=>document.querySelector('[data-service-journey]')?.dataset.activeStep===String(x),i,{timeout:3000});check('ANIM-001',`detail scroll step ${i+1} ${width}`,await cards.nth(i).getAttribute('aria-pressed')==='true');} });});}
  await safe('TECH-001','robots and sitemap',async()=>{const robots=await context.request.get(base+'/robots.txt');check('TECH-001','robots.txt',robots.ok()&&/sitemap:/i.test(await robots.text()));const sitemap=await context.request.get(base+'/sitemap.xml');const xml=await sitemap.text();check('TECH-001','sitemap.xml',sitemap.ok()&&/<(?:urlset|sitemapindex)\b/i.test(xml));const children=[...xml.matchAll(/<loc>\s*(.*?)\s*<\/loc>/gi)].map(m=>m[1]).filter(url=>url.startsWith(base+'/')&&/\.xml(?:\?.*)?$/.test(url)).slice(0,20);for(const url of children){const r=await context.request.get(url);const text=await r.text();check('TECH-001',`child sitemap ${safeURL(url)}`,r.ok()&&/<urlset\b/i.test(text)&&!text.includes('da-gui-cau-hoi-thanh-cong'));}report('TECH-001','complete URL crawl','NOT_TESTED','bounded sitemap syntax only; full crawl and old URL mappings separate');});
  report('TECH-001','field CWV p75 / Lighthouse / manual contrast','NOT_TESTED','Use Lighthouse + CrUX/RUM + manual keyboard/contrast; lab snapshot is not INP or field data.');
  if(!axeSource)report('TECH-001','axe','NOT_TESTED','Install axe-core in .cache/vq-browser');
  report('ANIM-003','demo matching, real-device touch, visual motion smoothness','NOT_TESTED','Inspect screenshots/video, compare approved demo on real devices.');
  report('TECH-001','Part VI real form storage / staff acknowledgement','NOT_TESTED','No real POST; separate staging evidence required.');
}finally{await context.close();await browser.close();await writeFile(join(reportDir,'results.json'),JSON.stringify({base,browser:selected,viewports:widths,quick:args.includes('--quick'),generatedAt:new Date().toISOString(),blockedNonReadRequests:blocked,results},null,2));console.log(`Report: ${join(reportDir,'results.json')}`);}
if(results.some(r=>r.state==='FAIL'))process.exitCode=1;
