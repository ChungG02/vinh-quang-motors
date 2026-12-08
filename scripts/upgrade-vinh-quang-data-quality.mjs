import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const seedPath = resolve(process.cwd(), process.argv[2] ?? "seed/seed.json");
const changesPath = resolve(process.cwd(), ".tmp-vinh-quang-data-quality-changes.json");
const seed = JSON.parse(await readFile(seedPath, "utf8"));
let previousChanges = null;
try {
	previousChanges = JSON.parse(await readFile(changesPath, "utf8"));
} catch {
	// First run: the audit ledger does not exist yet.
}

const APPROVED_BUSINESS_MOBILES = new Set([
	"0904320404",
	"0906681278",
	"0912255656",
	"0912475455",
	"0912824333",
	"0913208785",
	"0914486556",
]);

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalisePhone = (value) => {
	let digits = value.replace(/\D/g, "");
	if (digits.startsWith("84")) digits = `0${digits.slice(2)}`;
	return digits;
};
const isPersonalMobile = (value) => {
	const normalised = normalisePhone(value);
	return /^0[35789]\d{8}$/.test(normalised) && !APPROVED_BUSINESS_MOBILES.has(normalised);
};

function nestedText(value) {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(nestedText).join(" ");
	if (!value || typeof value !== "object") return "";
	return Object.values(value).map(nestedText).join(" ");
}

function extractCustomerNames(text) {
	const names = [];
	const pattern = /(?:Họ\s*(?:và|&)\s*tên|Tên\s*khách\s*hàng|Khách\s*hàng)\s*:\s*([^]*?)(?=\s+(?:Nhãn\s*hiệu\s*xe|Dòng\s*xe|Loại\s*xe|Biển\s*số|Số\s*điện\s*thoại|Điện\s*thoại|SĐT|SDT|Email|Địa\s*chỉ|Trả\s*lời)\s*:|$)/giu;
	for (const match of text.matchAll(pattern)) {
		const name = match[1]?.replace(/\s+/g, " ").trim();
		if (name && !/đã ẩn/i.test(name) && name.length >= 2 && name.length <= 80) names.push(name);
	}
	return [...new Set(names)];
}

function sanitizeString(value, names) {
	let result = value;
	result = result.replace(
		/((?:Họ\s*(?:và|&)\s*tên|Tên\s*khách\s*hàng|Khách\s*hàng)\s*:)\s*([^]*?)(?=\s+(?:Nhãn\s*hiệu\s*xe|Dòng\s*xe|Loại\s*xe|Biển\s*số|Số\s*điện\s*thoại|Điện\s*thoại|SĐT|SDT|Email|Địa\s*chỉ|Trả\s*lời)\s*:|$)/giu,
		"$1 [đã ẩn thông tin cá nhân]",
	);
	for (const name of names) {
		const exactName = new RegExp(escapeRegExp(name), "giu");
		result = result.replace(exactName, "anh/chị");
		const firstName = name.trim().split(/\s+/).at(-1);
		if (firstName) {
			result = result.replace(
				new RegExp(`(Chào|Cảm ơn)\\s+(?:anh|chị|bạn)\\s+${escapeRegExp(firstName)}(?=\\s|[!,.?]|$)`, "giu"),
				"$1 anh/chị",
			);
		}
	}
	result = result.replace(
		/(?<!\d)(?:\+?84|0)(?:[\s.()-]*\d){8,10}(?!\d)/g,
		(match) => isPersonalMobile(match) ? "[đã ẩn số điện thoại]" : match,
	);
	result = result.replace(
		/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu,
		"[đã ẩn email]",
	);
	result = result.replace(
		/((?:Địa\s*chỉ)\s*:)\s*([^]*?)(?=\s+(?:Nhãn\s*hiệu\s*xe|Dòng\s*xe|Loại\s*xe|Biển\s*số|Số\s*điện\s*thoại|Điện\s*thoại|SĐT|SDT|Email|Trả\s*lời)\s*:|$)/giu,
		"$1 [đã ẩn thông tin cá nhân]",
	);
	return result.replace(/\s{2,}/g, " ").trimStart();
}

function sanitizeValue(value, names) {
	if (typeof value === "string") return sanitizeString(value, names);
	if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, names));
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([key, nested]) => {
		if (["$media", "asset"].includes(key)) return [key, nested];
		return [key, sanitizeValue(nested, names)];
	}));
}

function replaceText(value, replacements) {
	if (typeof value === "string") {
		return replacements.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), value);
	}
	if (Array.isArray(value)) return value.map((item) => replaceText(item, replacements));
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, replaceText(nested, replacements)]));
}

function ensureField(collectionSlug, field) {
	const collection = seed.collections.find((item) => item.slug === collectionSlug);
	if (!collection) throw new Error(`Missing collection: ${collectionSlug}`);
	if (!collection.fields.some((existing) => existing.slug === field.slug)) collection.fields.push(field);
}

function page(slug) {
	const entry = seed.content.pages.find((item) => item.slug === slug);
	if (!entry) throw new Error(`Missing Page: ${slug}`);
	return entry;
}

const postsCollection = seed.collections.find((item) => item.slug === "posts");
const productsCollection = seed.collections.find((item) => item.slug === "products");
postsCollection.dateField = "source_published_at";
productsCollection.dateField = "source_published_at";

ensureField("posts", { slug: "source_published_at", label: "Ngày xuất bản nguồn", type: "datetime", required: true, indexed: true });
ensureField("products", { slug: "source_published_at", label: "Ngày xuất bản nguồn", type: "datetime", required: true, indexed: true });

ensureField("pages", { slug: "facility_total_area_m2", label: "Tổng diện tích (m²)", type: "integer" });
ensureField("pages", { slug: "facility_workshop_area_m2", label: "Diện tích xưởng dịch vụ (m²)", type: "integer" });
ensureField("pages", { slug: "facility_area_source", label: "Nguồn thông tin diện tích", type: "string" });
ensureField("services", { slug: "contact_phone", label: "Điện thoại phụ trách", type: "string" });
ensureField("services", { slug: "contact_name", label: "Người phụ trách", type: "string" });
ensureField("services", { slug: "secondary_contact_phone", label: "Điện thoại phụ trách thứ hai", type: "string" });
ensureField("services", { slug: "secondary_contact_name", label: "Người phụ trách thứ hai", type: "string" });
ensureField("services", { slug: "contact_source", label: "Nguồn xác nhận liên hệ", type: "string" });

for (const entry of [...seed.content.posts, ...seed.content.products]) {
	const sourceDate = String(entry.data.legacy_published_at ?? "").replace(" ", "T");
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(sourceDate)) {
		throw new Error(`Invalid legacy publication date: ${entry.id}`);
	}
	entry.data.source_published_at = `${sourceDate}+07:00`;
}

const piiChanged = [];
for (const post of seed.content.posts) {
	if (!post.taxonomies?.category?.includes("hoi-dap-ky-thuat")) continue;
	const sourceText = [post.data.title, post.data.excerpt, nestedText(post.data.content)].filter(Boolean).join(" ");
	const names = extractCustomerNames(sourceText);
	const before = JSON.stringify({ title: post.data.title, excerpt: post.data.excerpt, content: post.data.content });
	post.data.title = sanitizeString(post.data.title, names);
	if (post.data.excerpt) post.data.excerpt = sanitizeString(post.data.excerpt, names);
	post.data.content = sanitizeValue(post.data.content ?? [], names);
	const after = JSON.stringify({ title: post.data.title, excerpt: post.data.excerpt, content: post.data.content });
	if (before !== after) piiChanged.push({ id: post.id, slug: post.slug, legacyWpId: post.data.legacy_wp_id });
}

const warrantyGeneral = "Các chi tiết bảo hành chung được bảo hành 6 tháng hoặc 10.000 km, tùy điều kiện nào đến trước. Phạm vi loại trừ và các nhóm chi tiết đặc biệt được quy định tại trang Bảo hành & sửa chữa; vui lòng xác nhận điều kiện áp dụng trước khi thay thế.";
const warrantyReplacements = [
	[/Với chế độ bảo hành 0?6 năm hoặc 10[.,]000\s*km cho tất cả các phụ tùng chính hãng\s*,?\s*bạn hoàn toàn có thể yên tâm khi đưa xe vào xưởng dịch vụ thực hiện thay thế phụ tùng\.?/giu, warrantyGeneral],
	[/10,000\s*km/giu, "10.000 km"],
	[/6,000\s*km/giu, "6.000 km"],
];

const servicePage = page("dich-vu");
servicePage.data.content = replaceText(servicePage.data.content, warrantyReplacements);
const warrantyPage = page("bao-hanh-sua-chua");
warrantyPage.data.content = replaceText(warrantyPage.data.content, warrantyReplacements);
const warrantyNote = "Phạm vi và thời hạn bảo hành được áp dụng theo từng nhóm chi tiết; điều kiện theo thời gian hoặc số km, tùy điều kiện nào đến trước. Vui lòng liên hệ Phòng dịch vụ để xác nhận điều kiện áp dụng cho từng trường hợp.";
if (!nestedText(warrantyPage.data.content).includes(warrantyNote)) {
	warrantyPage.data.content.unshift({
		_type: "block",
		_key: "vq-warranty-scope-note",
		style: "blockquote",
		children: [{ _type: "span", _key: "vq-warranty-scope-note-text", text: warrantyNote }],
	});
}

const partsPage = page("phu-tung-chinh-hieu");
partsPage.data.content = replaceText(partsPage.data.content, [[
	/Phụ tùng chính hiệu\s*,?\s*dầu nhờn\s*,?\s*hóa chất chính hiệu Mitsubishi được thiết kế đặc biệt cho các loại xe Mitsubishi và được áp dụng chế độ bảo hành 1 năm bởi Mitsubishi Motor(?:s)? Việt Nam\.?/giu,
	"Phụ tùng chính hiệu, dầu nhờn và hóa chất chính hiệu Mitsubishi được thiết kế cho các dòng xe Mitsubishi. Chính sách bảo hành được áp dụng theo quy định hiện hành của Mitsubishi Motors Việt Nam; vui lòng liên hệ Phòng dịch vụ & Phụ tùng để xác nhận thời hạn và điều kiện của từng mã phụ tùng.",
]]);

for (const service of seed.content.services) {
	service.data.content = replaceText(service.data.content ?? [], warrantyReplacements);
}

const rescueService = seed.content.services.find((entry) => entry.data.service_key === "rescue");
if (!rescueService) throw new Error("Missing rescue Service entry");
Object.assign(rescueService.data, {
	contact_phone: "0914.486.556",
	contact_name: "Anh Nguyễn Thành Long",
	secondary_contact_phone: "0906.681.278",
	secondary_contact_name: "Anh Đạt",
	contact_source: "Trang Cứu hộ giao thông và trang Liên hệ trong dữ liệu WordPress đã duyệt",
});

const aboutPage = page("gioi-thieu");
aboutPage.data.facility_total_area_m2 = 2500;
aboutPage.data.facility_workshop_area_m2 = 1200;
aboutPage.data.facility_area_source = "Hồ sơ doanh nghiệp tại trang Giới thiệu Vinh Quang";
aboutPage.data.content = replaceText(aboutPage.data.content, [[
	/Diện tích tổng thể là 2\.500\s*m², trong đó diện tích xưởng dịch vụ là 1\.200\s*m²\.?/giu,
	"Theo hồ sơ doanh nghiệp tại trang Giới thiệu, diện tích tổng thể là 2.500 m², trong đó diện tích xưởng dịch vụ là 1.200 m².",
]]);

const combinedPiiChanges = [...new Map([
	...(previousChanges?.piiSanitizedPosts ?? []),
	...piiChanged,
].map((entry) => [entry.id, entry])).values()];

await writeFile(seedPath, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
await writeFile(changesPath, `${JSON.stringify({
	generatedAt: new Date().toISOString(),
	piiSanitizedPosts: combinedPiiChanges,
	piiSanitizedCount: combinedPiiChanges.length,
	warrantyPages: ["dich-vu", "bao-hanh-sua-chua", "phu-tung-chinh-hieu"],
	rescueService: rescueService.slug,
	facilityPage: aboutPage.slug,
}, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
	posts: seed.content.posts.length,
	products: seed.content.products.length,
	piiSanitizedCount: combinedPiiChanges.length,
	dateFields: { posts: postsCollection.dateField, products: productsCollection.dateField },
	rescuePhone: rescueService.data.contact_phone,
	facility: {
		totalM2: aboutPage.data.facility_total_area_m2,
		workshopM2: aboutPage.data.facility_workshop_area_m2,
	},
}, null, 2));
