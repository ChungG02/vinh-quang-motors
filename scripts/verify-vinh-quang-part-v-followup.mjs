/** PAT Part V read-only HTTP acceptance checks. No database or form writes. */
import assert from 'node:assert/strict';

const normalize = (s = '') => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const decode = (s = '') => s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, code) => {
  if (code.startsWith('#')) {
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  }
  return ({amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' '})[code.toLowerCase()] ?? m;
});
const strip = (s = '') => normalize(decode(s.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')));
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[1] ?? m[2] ?? m[3]) : '';
};
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(m => m[0]);
const withClass = (html, name, cls) => tags(html, name).filter(t => attr(t, 'class').split(/\s+/).includes(cls));
const headings = (html, level) => [...html.matchAll(new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)<\\/h${level}>`, 'gi'))].map(m => strip(m[1]));
const links = (html) => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m => ({href:attr(m[1], 'href'), label:strip(m[2])}));
const pathname = (href) => { try { return new URL(href, 'https://local.invalid').pathname.replace(/\/$/, '') || '/'; } catch { return ''; } };
const linkTo = (html, path, label) => links(html).some(x => pathname(x.href) === path && (!label || label.test(x.label)));
const includes = (html, ...needles) => needles.every(n => strip(html).toLocaleLowerCase('vi').includes(n.toLocaleLowerCase('vi')));
const noteLeak = /hồ sơ nguồn|auto-brands\.txt|ghi chú nội bộ|các dòng xe được liệt kê trong nguồn/i;
const description = (html) => attr(tags(html, 'meta').find(t => attr(t, 'name').toLowerCase() === 'description') ?? '', 'content');
const serviceCardCount = html => withClass(html, 'a', 'service-card').length;
const ctaCount = (html, cls) => withClass(html, 'span', cls).length;
const hasImg = html => tags(html, 'img').some(t => !!attr(t, 'src'));
const c = (label, ok) => ({label, ok: Boolean(ok)});
const cases = [
  {id:'UI-001', paths:['/','/pages/dich-vu'], check:([home,services])=>[
    c('6 service cards on home and archive',serviceCardCount(home)===6 && serviceCardCount(services)===6),
    c('each service card has CTA',ctaCount(home,'service-cta')===6 && ctaCount(services,'service-card__cta')===6),
    c('service archive link from homepage',linkTo(home,'/pages/dich-vu'))]},
  {id:'UI-002',paths:['/pages/dich-vu'],check:([h])=>[
    c('overhaul card has its own summary',includes(h,'Sửa chữa cấp trung, đại tu','can thiệp chuyên sâu hơn bảo dưỡng thông thường')),
    c('overhaul card points to correct route',linkTo(h,'/pages/dich-vu-sua-chua-dong-co'))]},
  {id:'UI-003',paths:['/pages/dich-vu-bao-duong'],check:([h])=>[
    c('correct service content',includes(h,'Nội dung bảo dưỡng')),
    c('appointment CTA',linkTo(h,'/pages/dat-lich-bao-duong-sua-chua',/ĐẶT LỊCH NGAY/i)),
    c('process CTA',linkTo(h,'/pages/quy-trinh-ky-thuat',/XEM QUY TRÌNH/i)),
    c('one primary appointment CTA in service detail',links(h).filter(x=>pathname(x.href)==='/pages/dat-lich-bao-duong-sua-chua' && /ĐẶT LỊCH NGAY/i.test(x.label)).length===1)]},
  {id:'UI-004',paths:['/pages/gioi-thieu'],check:([h])=>[
    c('three equipment cards',withClass(h,'article','equipment-card').length>=3),
    c('distinct equipment description cues',includes(h,'Mitsubishi MUT III','Autel 906BT','đọc dữ liệu chẩn đoán','độ cân bằng giữa các bánh')),
    c('images present in HTML (not visual identity verification)',hasImg(h))]},
  {id:'UI-005',paths:['/','/pages/quy-trinh-ky-thuat'],check:([home,h])=>[
    c('five homepage timeline buttons',withClass(home,'button','journey-step').length===5),
    c('five process timeline buttons',withClass(h,'button','journey-card').length===5),
    c('five detailed steps',withClass(h,'article','process-step').length===5),
    c('same step titles', ['Đăng ký dịch vụ','Tiếp nhận và kiểm tra xe','Thực hiện tại xưởng','Kiểm tra và giao xe','Theo dõi sau dịch vụ'].every(t=>includes(home,t)&&includes(h,t))) ]},
  {id:'UI-006',paths:['/','/pages/danh-sach-hang-xe-va-dong-xe'],check:([home,h])=>[
    c('no internal source notes on both pages',![home,h].some(x=>noteLeak.test(strip(x))||noteLeak.test(description(x)))),
    c('customer-oriented guidance and reference table',includes(h,'Vui lòng liên hệ trước','Dòng xe tham khảo')&&tags(h,'table').length>0)]},
  {id:'UI-007',paths:['/products/loc-dau-nhot-o-to'],check:([h])=>[
    c('single H1 with product name',headings(h,1).length===1 && /lọc dầu/i.test(headings(h,1)[0]??'')),
    c('product title not repeated as H2',!headings(h,2).some(t=>t.toLocaleLowerCase('vi')===(headings(h,1)[0]??'').toLocaleLowerCase('vi'))),
    c('specs, fitment and specific description',includes(h,'Hãng','Xuất xứ','Dòng xe tương thích','Vị trí','Công dụng và dấu hiệu cần kiểm tra','Chọn đúng phụ tùng cho xe')),
    c('consultation CTA',linkTo(h,'/pages/lien-he',/tư vấn/i))]},
  {id:'UI-008',paths:['/pages/lien-he'],check:([h])=>[
    c('complete contact excerpt displayed',includes(h,'Thông tin địa chỉ, hotline, điện thoại bàn')),
    c('description metadata present and meaningful',description(h).length>=30 && /liên hệ|địa chỉ|hotline|điện thoại/i.test(description(h)) && !/(?:Anh|Chị)\s+Nguyễn Anh\s*\.?$/i.test(description(h))),
    c('no known truncated name in excerpt',!strip(h).includes('Anh Nguyễn Anh.'))]},
  {id:'UI-009',paths:['/pages/bao-hanh-sua-chua'],check:([h])=>[
    c('four policy section headings', ['Hạng mục được bảo hành','Hạng mục không thuộc phạm vi bảo hành','Trường hợp loại trừ','Bảo dưỡng định kỳ'].every(t=>headings(h,2).some(x=>x.includes(t)))),
    c('approved general warranty preserved',includes(h,'6 tháng hoặc 10.000 km')),
    c('warranty-specific presentation applied',withClass(h,'article','vq-page-detail--warranty').length===1)]},
  {id:'DATA-004',paths:['/pages/dich-vu-than-vo-son'],check:([h])=>[
    c('distinct bodywork/paint scope',includes(h,'Đánh giá hư hỏng thân vỏ','Xử lý bề mặt','Sơn hoàn thiện')),
    c('appointment link',linkTo(h,'/pages/dat-lich-bao-duong-sua-chua')),
    c('media present (subject requires manual review)',hasImg(h))]},
  {id:'DATA-005',paths:['/pages/dich-vu-dien-dieu-hoa'],check:([h])=>[
    c('distinct electrical and AC scope',includes(h,'Kiểm tra hệ thống điện và điều khiển','Kiểm tra hệ thống điều hòa','dấu hiệu rò rỉ')),
    c('appointment link',linkTo(h,'/pages/dat-lich-bao-duong-sua-chua')),
    c('media present (subject requires manual review)',hasImg(h))]},
];

if (process.argv.includes('--self-test')) {
  assert.equal(strip('<p>Tiếng &amp; Việt</p><script>bad</script>'), 'Tiếng & Việt');
  assert.equal(description('<meta content="Địa chỉ &amp; hotline" name="description">'), 'Địa chỉ & hotline');
  assert.equal(withClass('<a class="a service-card b"></a><a class="service-card-other"></a>','a','service-card').length,1);
  assert(linkTo('<a href="/pages/lien-he/">Tư vấn <b>phụ tùng</b></a>','/pages/lien-he',/tư vấn/i));
  assert.deepEqual(headings('<h1 title="x">Lọc dầu <span>ô tô</span></h1>',1),['Lọc dầu ô tô']);
  assert.equal(cases.length,11);
  assert.equal(new Set(cases.map(x=>x.id)).size,11);
  for(const t of cases) assert(t.check(t.paths.map(()=>'<html></html>')).some(x=>!x.ok),`${t.id} must reject empty HTML`);
  console.log('PASS: helper self-test and empty-document rejection for all 11 cases. No live website tested.');
  process.exit(0);
}
const idx=process.argv.indexOf('--base-url');
if(idx<0 || !process.argv[idx+1]) {console.error('Usage: node scripts/verify-vinh-quang-part-v-followup.mjs --base-url https://your-staging-or-production-url');process.exit(2);}
const base=new URL(process.argv[idx+1]);
if(!['https:','http:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash) throw new Error('Use an HTTP(S) origin only, without credentials, paths, query or fragment.');
const pages=new Map();
for(const path of new Set(cases.flatMap(t=>t.paths))) {
  try {
    const response=await fetch(new URL(path,base),{method:'GET',redirect:'follow',signal:AbortSignal.timeout(20000),headers:{'accept':'text/html'}});
    const html=await response.text();
    const valid=response.status===200 && new URL(response.url).origin===base.origin && pathname(response.url)===path && /text\/html/i.test(response.headers.get('content-type')??'');
    pages.set(path,{status:response.status,valid,html,finalUrl:response.url});
  } catch(error) {pages.set(path,{status:null,valid:false,html:'',error:String(error.message??error)});}
}
const results=cases.map(test=>{
  const docs=test.paths.map(p=>pages.get(p));
  const transport=docs.every(d=>d.valid);
  const checks=transport?test.check(docs.map(d=>d.html)):[];
  return {id:test.id,status:!transport?'BLOCKED_HTTP':checks.every(x=>x.ok)?'PASS_HTML':'FAIL_HTML',paths:test.paths,checks};
});
const report={scope:'Part V / read-only HTTP HTML checks, not browser visual acceptance',baseUrl:base.origin,generatedAt:new Date().toISOString(),pages:[...pages].map(([path,p])=>({path,status:p.status,valid:p.valid,finalUrl:p.finalUrl,error:p.error})),results,manualRequired:['Desktop/mobile render and CTA click/keyboard','Equipment and service photo subject/ownership verification (DATA-004/005)','Five-step timeline scroll and reverse-scroll','No form submission; Part VI is excluded']};
console.log(JSON.stringify(report,null,2));
if(results.some(x=>x.status!=='PASS_HTML')) process.exitCode=1;
