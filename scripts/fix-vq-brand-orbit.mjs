import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

// Target: ChungG02/vinh-quang-motors, main 798d967cfce834b9400ed99198ff58448f47a188.
// Run from the repository root. All transformations are validated before writing.
const homePath = 'src/site/compositions/HomePage.astro';
const interactionsPath = 'src/site/compositions/part-vii-interactions.ts';
const testPath = 'scripts/verify-vinh-quang-part-vii-browser.mjs';
function replaceOne(s, pattern, replacement, label) {
  const matches = [...s.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags+'g'))];
  assert.equal(matches.length, 1, `${label}: expected exactly one match, got ${matches.length}. No files written.`);
  return s.replace(pattern, replacement);
}
const oldControl = /^ {12}<button\n {14}class="orbit-control"\n {14}data-orbit-toggle\n {14}type="button"\n {14}aria-pressed="false"\n {12}>\n {14}Ⅱ &nbsp; Tạm dừng vòng xoay\n {12}<\/button>\n/m;
const oldControlCss = /^  \.orbit-control \{[\s\S]*?^  \.brand-orbit\.is-paused \.brand-orbit__dial,\n  \.brand-orbit\.is-paused \.orbit-chip \{\n    animation-play-state: paused;\n  \}\n/m;
const oldReducedCss = /^  @media \(prefers-reduced-motion: reduce\) \{\n    \.brand-orbit__dial,\n    \.orbit-chip \{\n      animation: none !important;\n    \}\n  \}\n/m;
const oldInit = /^function initOrbit\(root: HTMLElement, signal: AbortSignal\) \{\n[\s\S]*?^\}\n(?=function initHomeGallery)/m;
const newInit = `function initOrbit(root: HTMLElement, signal: AbortSignal) {
  root.querySelectorAll<HTMLImageElement>('.orbit-brand-icon').forEach(image => {
    const fallback = () => { image.hidden = true; };
    image.addEventListener('error', fallback, { once: true, signal });
    if (image.complete && image.naturalWidth === 0) fallback();
  });
}
`;
const oldTest = /^  await safe\('ANIM-002',`orbit \$\{width\}`,async\(\)=>\{[\s\S]*?^  (?=if\(width===1440\|\|width===390\)await safe)/m;
const newTest = `  await safe('ANIM-002',\`orbit \${width}\`,async()=>{
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    const orbit=page.locator('.brand-orbit');
    if(!await orbit.count()){report('ANIM-002',\`orbit \${width}\`,'FAIL','orbit missing');return;}
    check('ANIM-002',\`no pause control \${width}\`,await orbit.locator('[data-orbit-toggle],.orbit-control').count()===0);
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
    check('ANIM-002',\`16 orbit positions \${width}\`,fit.ok,fit);
    try{
      for(const reducedMotion of ['no-preference','reduce']){
        await page.emulateMedia({reducedMotion});await settle();
        const before=await dial.evaluate(e=>getComputedStyle(e).transform);
        await page.waitForTimeout(250);
        const running=await orbit.evaluate(root=>[...root.querySelectorAll('.brand-orbit__dial,.orbit-chip')].every(e=>{const s=getComputedStyle(e);return s.animationName!=='none'&&s.animationPlayState==='running'&&s.animationIterationCount==='infinite';}));
        check('ANIM-002',\`always rotating (\${reducedMotion}) \${width}\`,running&&before!==await dial.evaluate(e=>getComputedStyle(e).transform));
      }
      await shot(\`orbit_reduced_\${width}\`);
    }finally{await page.emulateMedia({reducedMotion:'no-preference'});}
  });
  `;
function transformHome(s) {
  if(!s.includes('data-orbit-toggle')&&!s.includes('.orbit-control')&&!s.includes('.brand-orbit.is-paused')&&!oldReducedCss.test(s)){
    assert(s.includes('animation: vq-orbit-spin 48s linear infinite;')&&s.includes('animation: vq-orbit-counter 48s linear infinite;'),'Missing orbit animations');return s;
  }
  s=replaceOne(s,oldControl,'','HomePage orbit control');
  s=replaceOne(s,oldControlCss,'','HomePage orbit control/paused styles');
  s=replaceOne(s,oldReducedCss,'','HomePage orbit reduced-motion override');
  assert(s.includes('animation: vq-orbit-spin 48s linear infinite;')&&s.includes('animation: vq-orbit-counter 48s linear infinite;'),'Missing orbit animations');
  return s;
}
function transformInteractions(s){
  if(!s.includes('[data-orbit-toggle]')&&!s.includes('Đã tắt chuyển động theo cài đặt')){assert(s.includes(newInit),'Unexpected orbit initializer');return s;}
  return replaceOne(s,oldInit,newInit,'Orbit initializer');
}
function transformTest(s){
  if(s.includes('always rotating (')&&!s.includes('paused transform stable'))return s;
  return replaceOne(s,oldTest,newTest,'Playwright ANIM-002');
}
const transforms=[[homePath,transformHome],[interactionsPath,transformInteractions],[testPath,transformTest]];
const changes=[];
for(const [path,fn] of transforms){
  const absolute=resolve(process.cwd(),path);const original=await readFile(absolute,'utf8');
  const lf=original.replace(/\r\n/g,'\n');const result=fn(lf);
  const updated=original.includes('\r\n')?result.replace(/\n/g,'\r\n'):result;
  changes.push({path,absolute,original,updated});
}
for(const c of changes){if(c.original!==c.updated){if(!process.argv.includes('--check'))await writeFile(c.absolute,c.updated,'utf8');console.log(`${process.argv.includes('--check')?'READY':'UPDATED'} ${c.path}`);}else console.log(`UNCHANGED ${c.path}`);}
console.log(process.argv.includes('--check')?'Validation passed; no files written.':'Done. Orbit always rotates; other reduced-motion rules are unchanged.');
