import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const seed = JSON.parse(await readFile(resolve(process.cwd(), process.argv[2] ?? "seed/seed.json"), "utf8"));
const reconciliation = JSON.parse(await readFile(resolve(process.cwd(), ".tmp-vinh-quang-wordpress-reconciliation.json"), "utf8"));

const textOf = (value) => {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(textOf).join(" ");
	if (!value || typeof value !== "object") return "";
	if (typeof value.text === "string") return value.text;
	return Object.entries(value)
		.filter(([key]) => !key.startsWith("_") && !["$media", "asset", "marks", "markDefs"].includes(key))
		.map(([, nested]) => textOf(nested))
		.join(" ");
};

const normalisePhone = (value) => {
	let digits = value.replace(/\D/g, "");
	if (digits.startsWith("84")) digits = `0${digits.slice(2)}`;
	return digits;
};
const approvedBusinessMobiles = new Set([
	"0904320404", "0906681278", "0912255656", "0912475455", "0912824333", "0913208785", "0914486556",
]);
const personalMobiles = (text) => [...text.matchAll(/(?<!\d)(?:\+?84|0)(?:[\s.()-]*\d){8,10}(?!\d)/g)]
	.map((match) => normalisePhone(match[0]))
	.filter((phone) => /^0[35789]\d{8}$/.test(phone) && !approvedBusinessMobiles.has(phone));

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

const questions = seed.content.posts.filter((post) => post.taxonomies?.category?.includes("hoi-dap-ky-thuat"));
const piiFindings = questions.flatMap((post) => {
	const text = [post.data.title, post.data.excerpt, textOf(post.data.content)].filter(Boolean).join(" ");
	const findings = [];
	if (personalMobiles(text).length) findings.push("personal-mobile");
	if (/(?:Khách hàng|Tên khách hàng)\s*:(?!\s*\[đã ẩn)/iu.test(text)) findings.push("customer-name");
	if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.test(text)) findings.push("email");
	return findings.length ? [{ slug: post.slug, findings }] : [];
});

const reportedPost = seed.content.posts.find((post) => post.slug === "loi-c1237-c13aa-c13b4");
const reportedText = textOf(reportedPost?.data);
const allText = textOf(seed.content);
const warrantyText = textOf([
	...seed.content.pages.filter((entry) => ["dich-vu", "bao-hanh-sua-chua", "phu-tung-chinh-hieu"].includes(entry.slug)),
	...seed.content.services,
]);
const service = seed.content.services.find((entry) => entry.data.service_key === "rescue");
const about = seed.content.pages.find((entry) => entry.slug === "gioi-thieu");
const postsCollection = seed.collections.find((collection) => collection.slug === "posts");
const productsCollection = seed.collections.find((collection) => collection.slug === "products");

assert(seed.content.posts.length === 2808, `Expected 2808 Posts, got ${seed.content.posts.length}`);
assert(seed.content.products.length === 69, `Expected 69 Products, got ${seed.content.products.length}`);
assert(questions.length >= 1496, `Expected at least 1496 technical Q&A posts, got ${questions.length}`);
assert(piiFindings.length === 0, `PII findings remain in ${piiFindings.length} Q&A posts`);
assert(reportedPost, "Missing reported C1237/C13AA/C13B4 post");
assert(/đã ẩn thông tin cá nhân/i.test(reportedText), "Reported post customer name was not anonymized");
assert(/đã ẩn số điện thoại/i.test(reportedText), "Reported post phone was not anonymized");
assert(!/bảo hành[^.]{0,80}(?:06|6) năm/iu.test(warrantyText), "Incorrect six-year warranty claim remains");
assert(!/bảo hành 1 năm bởi Mitsubishi/iu.test(warrantyText), "Unconfirmed Mitsubishi one-year commitment remains");
assert(/6 tháng hoặc 10\.000 km/iu.test(warrantyText), "Approved general warranty period is missing");
assert(service?.data.contact_phone === "0914.486.556", "Primary rescue phone is not centralized");
assert(service?.data.secondary_contact_phone === "0906.681.278", "Secondary rescue phone is not centralized");
assert(about?.data.facility_total_area_m2 === 2500, "Facility total area is not structured");
assert(about?.data.facility_workshop_area_m2 === 1200, "Workshop area is not structured");
assert(postsCollection?.dateField === "source_published_at", "Posts dateField must use the original source datetime");
assert(productsCollection?.dateField === "source_published_at", "Products dateField must use the original source datetime");
assert(seed.content.posts.every((entry) => entry.data.source_published_at), "Every Post must preserve its source publication datetime");
assert(seed.content.products.every((entry) => entry.data.source_published_at), "Every Product must preserve its source publication datetime");
assert(reconciliation.reconciliation.importedValidPosts === 47, "WordPress reconciliation must import 47 valid missing posts");
assert(reconciliation.reconciliation.excludedCompromisedPosts.length === 8, "WordPress reconciliation must preserve eight compromised exceptions");
assert(reconciliation.reconciliation.mediaFailures.every((failure) => Number(failure.status) < 400), "Imported media contains an unreachable URL");
assert(reconciliation.status === "PARTIAL", "Historical migration gate must remain PARTIAL without WXR/database export");

const result = {
	counts: {
		posts: seed.content.posts.length,
		products: seed.content.products.length,
		questions: questions.length,
	},
	pii: { findings: piiFindings.length, reportedPost: "sanitized" },
	warranty: "normalized with scoped policy",
	dates: { posts: postsCollection.dateField, products: productsCollection.dateField },
	rescue: {
		primary: service.data.contact_phone,
		secondary: service.data.secondary_contact_phone,
	},
	facility: {
		totalM2: about.data.facility_total_area_m2,
		workshopM2: about.data.facility_workshop_area_m2,
	},
	reconciliation: {
		imported: reconciliation.reconciliation.importedValidPosts,
		excluded: reconciliation.reconciliation.excludedCompromisedPosts.length,
		historicalOnly: reconciliation.reconciliation.historicalSeedRowsAbsentFromLiveSource,
		status: reconciliation.status,
	},
};

console.log(JSON.stringify(result, null, 2));
