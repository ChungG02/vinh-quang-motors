import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = (process.argv[2] ?? "https://vinhquang.chungg02.workers.dev").replace(/\/$/, "");
const manifest = JSON.parse(await readFile(resolve(process.cwd(), ".tmp-vinh-quang-data-quality-media.json"), "utf8"));

async function get(path) {
	const response = await fetch(`${baseUrl}${path}`, {
		headers: { "user-agent": "vinh-quang-part-iii-acceptance/1" },
	});
	const body = await response.text();
	return { path, status: response.status, headers: Object.fromEntries(response.headers), body };
}
function assert(condition, message) {
	if (!condition) throw new Error(message);
}

const paths = [
	"/posts",
	"/category/hoi-dap-ky-thuat",
	"/posts/loi-c1237-c13aa-c13b4",
	"/posts/chuong-trinh-khuyen-mai-mua-xuan-2026",
	"/search?q=C1237",
	"/pages/gioi-thieu",
	"/pages/cuu-ho-giao-thong",
	"/pages/lien-he",
	"/pages/dich-vu",
	"/pages/bao-hanh-sua-chua",
	"/pages/phu-tung-chinh-hieu",
];
const pages = new Map();
for (const path of paths) {
	const result = await get(path);
	assert(result.status === 200, `${path}: expected 200, received ${result.status}`);
	pages.set(path, result);
}

const report = pages.get("/posts/loi-c1237-c13aa-c13b4");
assert(report.body.includes("[đã ẩn thông tin cá nhân]"), "Reported Post does not show the anonymized customer placeholder");
assert(report.body.includes("[đã ẩn số điện thoại]"), "Reported Post does not show the anonymized phone placeholder");
assert(pages.get("/category/hoi-dap-ky-thuat").body.includes("/posts/loi-c1237-c13aa-c13b4"), "Q&A listing does not contain the reported Post");
assert(pages.get("/search?q=C1237").body.includes("/posts/loi-c1237-c13aa-c13b4"), "Public search does not return the reported Post");

const posts = pages.get("/posts").body;
assert(posts.includes("/posts/chuong-trinh-khuyen-mai-mua-xuan-2026"), "Posts archive does not show the latest reconciled Post");
const latest = pages.get("/posts/chuong-trinh-khuyen-mai-mua-xuan-2026").body;
assert(latest.includes('datetime="2026-01-13T23:28:47.000Z"') && latest.includes(">2026-01-14</time>"), "Latest Post does not display the original source publication date");

const about = pages.get("/pages/gioi-thieu").body;
assert(about.includes("2.500 m²") && about.includes("1.200 m²"), "About Page does not show the approved facility areas");

for (const path of ["/pages/cuu-ho-giao-thong", "/pages/lien-he"]) {
	const body = pages.get(path).body;
	assert(body.includes('href="tel:0914486556"'), `${path}: missing primary rescue tel CTA`);
	assert(body.includes('href="tel:0906681278"'), `${path}: missing secondary rescue tel CTA`);
}

const warranty = ["/pages/dich-vu", "/pages/bao-hanh-sua-chua", "/pages/phu-tung-chinh-hieu"]
	.map((path) => pages.get(path).body).join(" ");
assert(!/bảo hành\s+(?:06|6)\s+năm/iu.test(warranty), "Incorrect six-year warranty statement remains public");
assert(!/bảo hành 1 năm bởi Mitsubishi/iu.test(warranty), "Unapproved Mitsubishi one-year warranty statement remains public");
assert(warranty.includes("6 tháng hoặc 10.000 km"), "Approved scoped warranty statement is missing");

const api = await get("/_emdash/api/search?q=C1237");
assert(api.status === 200, `Public EmDash Search API returned ${api.status}`);
const apiData = JSON.parse(api.body);
assert(apiData?.data?.items?.some((item) => item.slug === "loi-c1237-c13aa-c13b4"), "Search API does not return the reported Post");
assert(!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.test(api.body), "Search API leaks an email address for the reported query");
assert(!/(?<!\d)(?:\+?84|0)(?:[\s.()-]*\d){8,10}(?!\d)/g.test(api.body), "Search API leaks a phone number for the reported query");
const repeated = await get("/posts/loi-c1237-c13aa-c13b4");
assert(repeated.status === 200 && repeated.body === report.body, "Repeated detail request is inconsistent after deployment/cache refresh");

const mediaPath = `/_emdash/api/media/file/${manifest.items[0].storageKey}`;
const mediaResponse = await fetch(`${baseUrl}${mediaPath}`);
assert(mediaResponse.status === 200, `New R2 media is unavailable: ${mediaPath} returned ${mediaResponse.status}`);
assert((mediaResponse.headers.get("content-type") ?? "").startsWith("image/"), `New R2 media has invalid content type: ${mediaResponse.headers.get("content-type")}`);
await mediaResponse.body?.cancel();

console.log(JSON.stringify({
	baseUrl,
	status: "PASS",
	checks: {
		publicPages: paths.length,
		piiListingDetailSearch: "PASS",
		originalDate: "2026-01-14 (Asia/Ho_Chi_Minh)",
		facilityAreas: "2500/1200 m²",
		rescueTelCtas: 4,
		warranty: "PASS",
		searchApi: api.status,
		cacheConsistency: "PASS",
		newMedia: mediaResponse.status,
	},
}, null, 2));
