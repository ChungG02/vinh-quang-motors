import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const seedPath = resolve(root, process.argv[2] ?? "seed/seed.json");
const ledgerPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-iv-changes.json");
const seed = JSON.parse(await readFile(seedPath, "utf8"));

const pageRoles = new Map([
	["trang-chu", "homepage"],
	["dich-vu-sau-ban-hang", "service_landing"],
	["phu-tung-chinh-hieu", "service"],
	["bao-hanh-sua-chua", "service"],
	["cuu-ho-giao-thong", "service"],
	["gioi-thieu", "about"],
	["dich-vu", "service_landing"],
	["lien-he", "contact"],
	["quy-trinh-ky-thuat", "process"],
	["so-do-to-chuc-cua-cong-ty-vinh-quang", "company_information"],
	["hoi-dap-ve-o-to", "question_form"],
	["da-gui-cau-hoi-thanh-cong", "confirmation"],
	["chon-mau-xe-o-to-theo-tuoi-va-phong-thuy", "interactive_tool"],
	["dat-lich-bao-duong-sua-chua", "booking"],
	["cum-bom-abs-outlander-sport", "attachment_redirect"],
	["giay-chung-nhan-116", "attachment_redirect"],
	["danh-sach-hang-xe-va-dong-xe", "reference_data"],
	["bang-ma-chan-doan-mitsubishi-xpander", "technical_reference"],
]);

const pageCollection = seed.collections.find((collection) => collection.slug === "pages");
if (!pageCollection) throw new Error("Missing Pages collection");
if (!pageCollection.fields.some((field) => field.slug === "content_role")) {
	pageCollection.fields.push({
		slug: "content_role",
		label: "Vai trò nội dung",
		type: "select",
		required: true,
		indexed: true,
		validation: { options: [...new Set(pageRoles.values())] },
	});
}

for (const page of seed.content.pages) {
	const role = pageRoles.get(page.slug);
	if (!role) throw new Error(`Missing content role for Page ${page.slug}`);
	page.data.content_role = role;
	if (role === "attachment_redirect") page.status = "draft";
}

const requiredRedirects = [
	["/pages/cum-bom-abs-outlander-sport", "/products/11818"],
	["/pages/cum-bom-abs-outlander-sport/", "/products/11818"],
	["/pages/giay-chung-nhan-116", "/pages/gioi-thieu"],
	["/pages/giay-chung-nhan-116/", "/pages/gioi-thieu"],
];
for (const [source, destination] of requiredRedirects) {
	const existing = seed.redirects.find((redirect) => redirect.source === source);
	if (existing) {
		Object.assign(existing, { destination, type: 301, groupName: "VinhQuang Attachment Reclassification" });
	} else {
		seed.redirects.push({ source, destination, type: 301, groupName: "VinhQuang Attachment Reclassification" });
	}
}

function textOf(value) {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(textOf).join(" ");
	if (!value || typeof value !== "object") return "";
	if (typeof value.text === "string") return value.text;
	return Object.entries(value)
		.filter(([key]) => !["$media", "asset", "featured_image"].includes(key))
		.map(([, nested]) => textOf(nested))
		.join(" ");
}

function cleanText(value) {
	return textOf(value)
		.replace(/<[^>]*>/g, " ")
		.replace(/https?:\/\/\S+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function truncate(value, limit) {
	const text = cleanText(value);
	if (text.length <= limit) return text;
	const clipped = text.slice(0, limit - 1).replace(/\s+\S*$/, "").trim();
	return `${clipped || text.slice(0, limit - 1)}…`;
}

function filenameHint(filename = "") {
	const stem = filename.replace(/\.[a-z0-9]+$/iu, "")
		.replace(/^(?:img|dsc|dscn|image|photo)[-_ ]*\d*/iu, "")
		.replace(/(?:scaled|edited?|copy|final|small|large|thumb|thumbnail)/giu, " ")
		.replace(/[-_]+/g, " ")
		.replace(/\b\d{4,}\b/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	if (stem.length < 4 || !/[\p{L}]{3}/u.test(stem)) return "";
	return stem.replace(/\b\w/g, (character) => character.toUpperCase());
}

function isGenericAlt(alt = "", filename = "") {
	const normalized = alt.trim().toLocaleLowerCase("vi");
	const filenameStem = filename.replace(/\.[a-z0-9]+$/iu, "").trim().toLocaleLowerCase("vi");
	return !normalized
		|| /^ảnh đi kèm bài viết\s*:/iu.test(alt)
		|| /^(?:ảnh|image|photo|hình ảnh|hình minh họa)$/iu.test(alt.trim())
		|| normalized === filenameStem
		|| /^(?:img|dsc|dscn)[-_ ]?\d+/iu.test(alt.trim());
}

function mediaAlt({ media, title, collection, role, index }) {
	const existing = String(media.alt ?? "").trim();
	const filename = String(media.filename ?? media.url?.split("/").at(-1) ?? "");
	const ai = /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${existing} ${filename}`);
	if (!isGenericAlt(existing, filename)) return existing;
	if (ai) return `${title} – ảnh minh họa AI`;
	if (collection === "products") {
		return index === 1 ? `${title} – hình ảnh phụ tùng` : `${title} – chi tiết phụ tùng ${index}`;
	}
	const hint = filenameHint(filename);
	if (hint) return `${hint} – ${title}`;
	const label = role === "featured" ? "Hình đại diện" : `Hình minh họa ${index}`;
	return `${label} cho “${title}”`;
}

const mediaStats = { references: 0, changed: 0, genericBefore: 0, genericAfter: 0, imageBlocks: 0, imageBlocksChanged: 0, genericImageBlocksAfter: 0, aiReferences: 0, aiProductReferences: 0 };
function normalizeMedia(value, context) {
	if (Array.isArray(value)) {
		return value.map((item) => normalizeMedia(item, context));
	}
	if (!value || typeof value !== "object") return value;
	if (value.$media && typeof value.$media === "object") {
		mediaStats.references += 1;
		context.index += 1;
		const media = value.$media;
		const filename = String(media.filename ?? media.url?.split("/").at(-1) ?? "");
		if (isGenericAlt(String(media.alt ?? ""), filename)) mediaStats.genericBefore += 1;
		const nextAlt = mediaAlt({ media, ...context });
		if (nextAlt !== media.alt) {
			media.alt = nextAlt;
			mediaStats.changed += 1;
		}
		if (isGenericAlt(String(media.alt ?? ""), filename)) mediaStats.genericAfter += 1;
		const ai = /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${media.alt ?? ""} ${filename}`);
		if (ai) mediaStats.aiReferences += 1;
		if (ai && context.collection === "products") mediaStats.aiProductReferences += 1;
		return value;
	}
	if (value._type === "reference" && typeof value._ref === "string") {
		mediaStats.references += 1;
		context.index += 1;
		const filename = String(value.filename ?? value.url?.split("/").at(-1) ?? "");
		if (isGenericAlt(String(value.alt ?? ""), filename)) mediaStats.genericBefore += 1;
		const nextAlt = mediaAlt({ media: value, ...context });
		if (nextAlt !== value.alt) {
			value.alt = nextAlt;
			mediaStats.changed += 1;
		}
		if (isGenericAlt(String(value.alt ?? ""), filename)) mediaStats.genericAfter += 1;
		const ai = /(?:ảnh minh họa ai|ai illustration|vq-ai|\bai\b)/iu.test(`${value.alt ?? ""} ${filename}`);
		if (ai) mediaStats.aiReferences += 1;
		if (ai && context.collection === "products") mediaStats.aiProductReferences += 1;
		return value;
	}
	for (const [key, nested] of Object.entries(value)) {
		value[key] = normalizeMedia(nested, context);
	}
	if (value._type === "image" && value.asset && typeof value.asset === "object") {
		mediaStats.imageBlocks += 1;
		const filename = String(value.asset.filename ?? value.asset.url?.split("/").at(-1) ?? "");
		if (isGenericAlt(String(value.alt ?? ""), filename)) {
			value.alt = String(value.asset.alt ?? mediaAlt({ media: value.asset, ...context }));
			mediaStats.imageBlocksChanged += 1;
		}
		if (isGenericAlt(String(value.alt ?? ""), filename)) mediaStats.genericImageBlocksAfter += 1;
	}
	return value;
}

let normalizedPostH1 = 0;
const seoEntries = [];
const pageDescriptions = {
	"trang-chu": "Vinh Quang Auto chuyên bảo dưỡng, chẩn đoán và sửa chữa ô tô tại Hà Nội từ năm 1973.",
	"dich-vu": "Dịch vụ bảo dưỡng, kiểm tra, chẩn đoán và sửa chữa ô tô tại xưởng Vinh Quang Auto, Hà Nội.",
	"gioi-thieu": "Giới thiệu Công ty TNHH Ô tô Vinh Quang, lịch sử hoạt động từ năm 1973 và năng lực xưởng dịch vụ tại Hà Nội.",
	"lien-he": "Thông tin liên hệ, địa chỉ xưởng, hotline và chỉ đường đến Vinh Quang Auto tại Hà Nội.",
	"dat-lich-bao-duong-sua-chua": "Đặt lịch bảo dưỡng, kiểm tra hoặc sửa chữa ô tô tại xưởng Vinh Quang Auto.",
	"quy-trinh-ky-thuat": "Quy trình tiếp nhận, kiểm tra, sửa chữa và bàn giao xe tại xưởng dịch vụ Vinh Quang Auto.",
	"bang-ma-chan-doan-mitsubishi-xpander": "Tra cứu bảng mã chẩn đoán Mitsubishi Xpander và diễn giải kỹ thuật theo tài liệu nguồn.",
};

for (const [collection, entries] of Object.entries(seed.content)) {
	for (const entry of entries) {
		if (collection === "posts" && Array.isArray(entry.data.content)) {
			for (const block of entry.data.content) {
				if (block?._type === "block" && block.style === "h1") {
					block.style = "h2";
					normalizedPostH1 += 1;
				}
			}
		}

		const featuredContext = { title: entry.data.title, collection, role: "featured", index: 0 };
		if (entry.data.featured_image) normalizeMedia(entry.data.featured_image, featuredContext);
		const bodyContext = { title: entry.data.title, collection, role: "content", index: 0 };
		for (const [field, fieldValue] of Object.entries(entry.data)) {
			if (field !== "featured_image") entry.data[field] = normalizeMedia(fieldValue, bodyContext);
		}

		if (!["pages", "posts", "products"].includes(collection) || entry.status !== "published") continue;
		let description = pageDescriptions[entry.slug]
			?? entry.data.excerpt
			?? cleanText(entry.data.content);
		if (collection === "products") {
			const details = [entry.data.brand, entry.data.part_number, entry.data.compatible_models, entry.data.origin]
				.map(cleanText)
				.filter(Boolean)
				.join("; ");
			description = `${entry.data.title}. ${details || entry.data.excerpt || cleanText(entry.data.content)}`;
		}
		seoEntries.push({
			collection,
			id: entry.id,
			slug: entry.slug,
			title: truncate(entry.data.title, 60),
			description: truncate(description || `${entry.data.title} – nội dung từ Vinh Quang Auto.`, 155),
			noIndex: false,
		});
	}
}

if (mediaStats.genericAfter !== 0) throw new Error(`Generic media alt remains: ${mediaStats.genericAfter}`);
if (mediaStats.genericImageBlocksAfter !== 0) throw new Error(`Generic Portable Text image alt remains: ${mediaStats.genericImageBlocksAfter}`);
if (mediaStats.aiProductReferences !== 0) throw new Error(`AI media must not be attached to Products: ${mediaStats.aiProductReferences}`);

await writeFile(seedPath, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
await writeFile(ledgerPath, `${JSON.stringify({
	generatedAt: new Date().toISOString(),
	pageRoles: Object.fromEntries(pageRoles),
	draftAttachmentPages: ["cum-bom-abs-outlander-sport", "giay-chung-nhan-116"],
	requiredRedirects: requiredRedirects.map(([source, destination]) => ({ source, destination })),
	seoEntries,
	mediaStats,
	normalizedPostH1,
}, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
	pages: seed.content.pages.length,
	redirects: seed.redirects.length,
	seoEntries: seoEntries.length,
	mediaStats,
	normalizedPostH1,
}, null, 2));
