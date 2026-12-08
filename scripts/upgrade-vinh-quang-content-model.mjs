import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const seedPath = resolve(process.cwd(), "seed/seed.json");
const seed = JSON.parse(await readFile(seedPath, "utf8"));

function upsertBySlug(items, value) {
	const index = items.findIndex((item) => item.slug === value.slug);
	if (index >= 0) items[index] = value;
	else items.push(value);
}

function upsertField(collection, field, afterSlug) {
	const index = collection.fields.findIndex((item) => item.slug === field.slug);
	if (index >= 0) {
		collection.fields[index] = field;
		return;
	}
	const afterIndex = collection.fields.findIndex((item) => item.slug === afterSlug);
	collection.fields.splice(afterIndex >= 0 ? afterIndex + 1 : collection.fields.length, 0, field);
}

function textOf(value) {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(textOf).join(" ");
	if (!value || typeof value !== "object") return "";
	return [value.text, value.children, value.content, value.cells].map(textOf).join(" ");
}

function blockText(block) {
	return Array.isArray(block?.children)
		? block.children.map((child) => child.text ?? "").join("").replace(/\s+/g, " ").trim()
		: "";
}

function mediaFromBlocks(page, pattern, fallbackIndex = 0) {
	const images = (page?.data?.content ?? []).filter((block) => block?._type === "image" && block.asset);
	return images.find((block) => pattern.test(JSON.stringify(block.asset)))?.asset
		?? images[fallbackIndex]?.asset
		?? page?.data?.featured_image
		?? null;
}

seed.meta.description = "Dữ liệu Vinh Quang Auto: Pages, Posts, Products, Services và cấu hình quản trị website.";
seed.settings = {
	...seed.settings,
	url: "https://vinhquang.chungg02.workers.dev",
	seo: {
		...(seed.settings?.seo ?? {}),
		titleSeparator: " | ",
	},
};

upsertBySlug(seed.blockTypes, {
	slug: "home_section",
	label: "Homepage Section",
	description: "Điều khiển nội dung, thứ tự và trạng thái các section trên trang chủ Vinh Quang.",
	category: "Vinh Quang",
	currentVersion: 1,
	versions: [{
		version: 1,
		fields: [
			{
				slug: "section",
				label: "Section",
				type: "select",
				required: true,
				validation: { options: ["hero", "proof", "services", "process", "gallery", "about", "questions", "news", "cta"] },
			},
			{ slug: "enabled", label: "Hiển thị", type: "boolean", defaultValue: true },
			{ slug: "eyebrow", label: "Nhãn nhỏ", type: "string" },
			{ slug: "title", label: "Tiêu đề", type: "string" },
			{ slug: "summary", label: "Mô tả", type: "text" },
			{ slug: "image", label: "Ảnh", type: "image" },
			{ slug: "primary_label", label: "Nhãn CTA chính", type: "string" },
			{ slug: "primary_url", label: "URL CTA chính", type: "url" },
			{ slug: "secondary_label", label: "Nhãn CTA phụ", type: "string" },
			{ slug: "secondary_url", label: "URL CTA phụ", type: "url" },
			{ slug: "item_limit", label: "Số mục tối đa", type: "integer", validation: { min: 1, max: 12 } },
		],
	}],
});

const pages = seed.collections.find((collection) => collection.slug === "pages");
const products = seed.collections.find((collection) => collection.slug === "products");
if (!pages || !products) throw new Error("Seed must contain pages and products collections");

const layoutField = pages.fields.find((field) => field.slug === "layout");
if (layoutField && !layoutField.validation.allowedTypes.includes("home_section")) {
	layoutField.validation.allowedTypes.push("home_section");
}

for (const field of [
	{ slug: "contact_address", label: "Địa chỉ", type: "string", searchable: true },
	{ slug: "contact_hotline", label: "Hotline", type: "string" },
	{ slug: "contact_landline", label: "Điện thoại bàn", type: "string" },
	{ slug: "contact_email", label: "Email", type: "string", searchable: true },
	{ slug: "business_hours", label: "Giờ làm việc", type: "string" },
	{ slug: "map_url", label: "Google Maps URL", type: "url" },
	{ slug: "site_logo", label: "Logo website", type: "image" },
]) upsertField(pages, field, "content");

for (const field of [
	{ slug: "part_number", label: "Mã phụ tùng", type: "string", searchable: true },
	{ slug: "brand", label: "Hãng", type: "string", searchable: true, indexed: true },
	{ slug: "origin", label: "Xuất xứ", type: "string", searchable: true },
	{ slug: "compatible_models", label: "Dòng xe tương thích", type: "text", searchable: true },
	{ slug: "specifications", label: "Thông số kỹ thuật", type: "text", searchable: true },
	{ slug: "quote_text", label: "Thông tin báo giá", type: "string" },
	{ slug: "contact_phone", label: "Điện thoại liên hệ", type: "string" },
	{ slug: "contact_url", label: "Liên kết liên hệ", type: "url" },
]) upsertField(products, field, "gallery_images");

upsertBySlug(seed.collections, {
	slug: "services",
	label: "Services",
	labelSingular: "Service",
	description: "Danh mục dịch vụ có thể sắp xếp, bật/tắt và quản trị độc lập.",
	supports: ["drafts", "revisions", "preview", "search"],
	routable: false,
	titleField: "title",
	sortOrder: 25,
	fields: [
		{ slug: "title", label: "Tên dịch vụ", type: "string", required: true, searchable: true },
		{ slug: "summary", label: "Mô tả", type: "text", searchable: true },
		{ slug: "image", label: "Ảnh", type: "image" },
		{ slug: "content", label: "Nội dung", type: "portableText", searchable: true },
		{ slug: "service_key", label: "Khóa giao diện", type: "string", required: true, unique: true, indexed: true },
		{ slug: "mode", label: "Kiểu trang", type: "select", validation: { options: ["archive", "detail", "rescue", "process"] }, defaultValue: "detail" },
		{ slug: "sort_order", label: "Thứ tự", type: "integer", required: true, indexed: true, defaultValue: 0 },
		{ slug: "enabled", label: "Hiển thị", type: "boolean", required: true, indexed: true, defaultValue: true },
		{ slug: "show_in_archive", label: "Hiện trong danh sách dịch vụ", type: "boolean", required: true, indexed: true, defaultValue: true },
		{ slug: "cta_label", label: "Nhãn CTA", type: "string", defaultValue: "Xem chi tiết" },
		{ slug: "cta_url", label: "URL CTA", type: "url", required: true },
	],
});

const pageEntries = seed.content.pages;
const pageBySlug = new Map(pageEntries.map((entry) => [entry.slug, entry]));
const home = pageBySlug.get("trang-chu");
const contact = pageBySlug.get("lien-he");
const about = pageBySlug.get("gioi-thieu");
const servicePage = pageBySlug.get("dich-vu");
const afterSales = pageBySlug.get("dich-vu-sau-ban-hang");
const rescue = pageBySlug.get("cuu-ho-giao-thong");
const processPage = pageBySlug.get("quy-trinh-ky-thuat");

if (home) {
	home.data.layout = [
		{ _type: "home_section", _version: 1, _key: "vq-home-hero", section: "hero", enabled: true, title: "Dịch vụ sửa chữa bảo dưỡng tại Hà Nội.", summary: home.data.excerpt, primary_label: "Đặt lịch bảo dưỡng & sửa chữa", primary_url: "/pages/dat-lich-bao-duong-sua-chua", secondary_label: "Xem dịch vụ", secondary_url: "/pages/dich-vu", item_limit: 8 },
		{ _type: "home_section", _version: 1, _key: "vq-home-proof", section: "proof", enabled: true, item_limit: 4 },
		{ _type: "home_section", _version: 1, _key: "vq-home-services", section: "services", enabled: true, eyebrow: "Dịch vụ", title: "Các dịch vụ tại Vinh Quang", summary: servicePage?.data?.excerpt ?? "", primary_label: "Tất cả dịch vụ", primary_url: "/pages/dich-vu", item_limit: 6 },
		{ _type: "home_section", _version: 1, _key: "vq-home-process", section: "process", enabled: true, eyebrow: "Hành trình dịch vụ", title: processPage?.data?.title ?? "Quy trình kỹ thuật", primary_label: "Tìm hiểu thêm", primary_url: "/pages/quy-trinh-ky-thuat", item_limit: 4 },
		{ _type: "home_section", _version: 1, _key: "vq-home-gallery", section: "gallery", enabled: true, eyebrow: "Hình ảnh tư liệu", item_limit: 3 },
		{ _type: "home_section", _version: 1, _key: "vq-home-about", section: "about", enabled: true, eyebrow: "Về Vinh Quang", title: about?.data?.title ?? "Giới thiệu", summary: about?.data?.excerpt ?? "", primary_label: "Tìm hiểu thêm", primary_url: "/pages/gioi-thieu", item_limit: 3 },
		{ _type: "home_section", _version: 1, _key: "vq-home-questions", section: "questions", enabled: true, eyebrow: "Hỏi đáp kỹ thuật", item_limit: 4 },
		{ _type: "home_section", _version: 1, _key: "vq-home-news", section: "news", enabled: true, eyebrow: "Tin tức", title: "Tin tức & kiến thức mới", primary_label: "Xem tất cả", primary_url: "/posts", item_limit: 3 },
		{ _type: "home_section", _version: 1, _key: "vq-home-cta", section: "cta", enabled: true, eyebrow: "Sẵn sàng hỗ trợ", primary_label: "Đặt lịch", primary_url: "/pages/dat-lich-bao-duong-sua-chua", secondary_label: "Liên hệ", secondary_url: "/pages/lien-he" },
	];
}

if (contact) {
	contact.data.contact_address = "805 Đường Giải Phóng – Phường Giáp Bát – Quận Hoàng Mai – Hà Nội";
	contact.data.contact_hotline = "0912.255.656";
	contact.data.contact_landline = "0243.864.3390";
	contact.data.contact_email = "contact@vinhquangmotors.com.vn";
	contact.data.business_hours = "Thứ Hai – Thứ Bảy; nghỉ Chủ Nhật và ngày lễ";
	contact.data.map_url = "https://www.google.com/maps/search/?api=1&query=805%20%C4%90%C6%B0%E1%BB%9Dng%20Gi%E1%BA%A3i%20Ph%C3%B3ng%2C%20Gi%C3%A1p%20B%C3%A1t%2C%20Ho%C3%A0ng%20Mai%2C%20H%C3%A0%20N%E1%BB%99i";
	contact.data.site_logo = pageBySlug.get("hoi-dap-ve-o-to")?.data?.featured_image
		?? pageBySlug.get("so-do-to-chuc-cua-cong-ty-vinh-quang")?.data?.featured_image
		?? null;
}

for (const product of seed.content.products ?? []) {
	const blocks = product.data.description ?? [];
	const lines = blocks.map(blockText).filter(Boolean);
	const metadata = String(product.data.excerpt ?? "").replace(/\s+/g, " ").trim();
	const capture = (pattern) => metadata.match(pattern)?.[1]?.trim().replace(/[.·\s]+$/u, "") ?? "";

	product.data.part_number ??= "";
	product.data.brand = capture(/^(?:Hãng|Hàng)\s+(?:chính hãng\s+)?(.+?)\s+Xuất xứ\s*:/i) || product.data.brand || "";
	product.data.origin = capture(/Xuất xứ\s*:\s*(.+?)\s+Báo giá\s*:/i) || product.data.origin || "";
	product.data.compatible_models = capture(/Các dòng xe\s*:\s*(.+?)(?:\s+Liên hệ\s*:|$)/i) || product.data.compatible_models || "";
	product.data.compatible_models = product.data.compatible_models.replace(/[.·\s]+$/u, "");
	product.data.specifications ??= "";
	product.data.quote_text = capture(/Báo giá\s*:\s*(.+?)\s+Các dòng xe\s*:/i) || product.data.quote_text || "";
	product.data.contact_phone = metadata.match(/(?:\+84|0)(?:[\s.-]*\d){8,10}/)?.[0]?.trim() || product.data.contact_phone || "0912.255.656";
	product.data.contact_url = "/pages/lien-he";
	if (/^(?:Hãng|Hàng)\s+(?:chính hãng\s+)?/i.test(metadata)) {
		const summaryBlock = blocks.find((block) => block?.style === "normal" && blockText(block));
		product.data.excerpt = summaryBlock ? blockText(summaryBlock) : product.data.title;
	}

	product.data.description = blocks.filter((block, index) => {
		const text = blockText(block);
		if (index === 0 && block?._type === "image") return false;
		if (index <= 1 && block?.style === "h3" && text.localeCompare(product.data.title, "vi", { sensitivity: "base" }) === 0) return false;
		return !/^(?:Hãng|Hàng)\s+(?:chính hãng\s+)?|^Xuất xứ\s*:|^Báo giá\s*:|^Các dòng xe\s*:|^Liên hệ\s*:|^Quý khách có thể đặt hàng của Toyota và Honda/i.test(text);
	});
}

const serviceBlocks = servicePage?.data?.content ?? [];
const serviceTextBlocks = serviceBlocks.filter((block) => block?._type !== "image");
const serviceText = textOf(serviceBlocks).replace(/\s+/g, " ").trim();
const aboutBlocks = about?.data?.content ?? [];

seed.content.services = [
	{ id: "service-all", slug: "dich-vu", status: "published", data: { title: servicePage?.data?.title ?? "Dịch vụ", summary: servicePage?.data?.excerpt ?? "", image: mediaFromBlocks(about, /AB7I8818/i, 1), content: serviceTextBlocks, service_key: "all", mode: "archive", sort_order: 0, enabled: true, show_in_archive: false, cta_label: "Xem tất cả dịch vụ", cta_url: "/pages/dich-vu" } },
	{ id: "service-maintenance", slug: "dich-vu-bao-duong", status: "published", data: { title: "Bảo dưỡng định kỳ", summary: afterSales?.data?.excerpt ?? "", image: afterSales?.data?.featured_image ?? mediaFromBlocks(servicePage, /Express-SV/i), content: (afterSales?.data?.content ?? []).filter((block) => block?._type !== "image"), service_key: "maintenance", mode: "detail", sort_order: 10, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/dich-vu-bao-duong" } },
	{ id: "service-diagnostics", slug: "dich-vu-kiem-tra-chan-doan", status: "published", data: { title: "Kiểm tra & chẩn đoán kỹ thuật", summary: serviceText.match(/[^.]*hệ thống kiểm soát chất lượng[^.]*\./i)?.[0] ?? servicePage?.data?.excerpt ?? "", image: mediaFromBlocks(servicePage, /autel-906/i, 1), content: serviceTextBlocks.slice(1), service_key: "diagnostics", mode: "detail", sort_order: 20, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/dich-vu-kiem-tra-chan-doan" } },
	{ id: "service-overhaul", slug: "dich-vu-sua-chua-dong-co", status: "published", data: { title: "Sửa chữa cấp trung, đại tu", summary: textOf(aboutBlocks).match(/[^.]*sửa chữa trung đại tu[^.]*\./i)?.[0] ?? servicePage?.data?.excerpt ?? "", image: mediaFromBlocks(about, /AB7I8818/i, 1), content: serviceTextBlocks.slice(1, 7), service_key: "overhaul", mode: "detail", sort_order: 30, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/dich-vu-sua-chua-dong-co" } },
	{ id: "service-bodywork", slug: "dich-vu-than-vo-son", status: "published", data: { title: "Sửa chữa thân vỏ & sơn xe", summary: serviceText.match(/[^.]*kỹ thuật viên[^.]*công nghệ mới[^.]*\./i)?.[0] ?? servicePage?.data?.excerpt ?? "", image: mediaFromBlocks(about, /1ANH-CONG-TY/i, 0), content: serviceTextBlocks.slice(1, 7), service_key: "bodywork", mode: "detail", sort_order: 40, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/dich-vu-than-vo-son" } },
	{ id: "service-electrical", slug: "dich-vu-dien-dieu-hoa", status: "published", data: { title: "Điện, điều hòa & hệ thống xe", summary: serviceText.match(/[^.]*trang thiết bị dụng cụ chuyên dùng hiện đại[^.]*\./i)?.[0] ?? servicePage?.data?.excerpt ?? "", image: mediaFromBlocks(servicePage, /mitsubishi-mit-iii/i, 2), content: serviceTextBlocks.slice(7), service_key: "electrical", mode: "detail", sort_order: 50, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/dich-vu-dien-dieu-hoa" } },
	{ id: "service-rescue", slug: "cuu-ho-giao-thong", status: "published", data: { title: "Cứu hộ giao thông", summary: rescue?.data?.excerpt ?? "", image: rescue?.data?.featured_image ?? mediaFromBlocks(about, /1ANH-CONG-TY/i, 0), content: (rescue?.data?.content ?? []).filter((block) => block?._type !== "image"), service_key: "rescue", mode: "rescue", sort_order: 60, enabled: true, show_in_archive: true, cta_label: "Xem dịch vụ", cta_url: "/pages/cuu-ho-giao-thong" } },
	{ id: "service-process", slug: "quy-trinh-ky-thuat", status: "published", data: { title: processPage?.data?.title ?? "Quy trình kỹ thuật", summary: processPage?.data?.excerpt ?? "", image: processPage?.data?.featured_image ?? mediaFromBlocks(about, /AB7I8818/i, 1), content: (processPage?.data?.content ?? []).filter((block) => block?._type !== "image"), service_key: "process", mode: "process", sort_order: 70, enabled: true, show_in_archive: false, cta_label: "Xem quy trình", cta_url: "/pages/quy-trinh-ky-thuat" } },
];

seed.menus = [
	{
		name: "primary",
		label: "Primary Navigation",
		items: [
			{ type: "custom", label: "Trang chủ", url: "/" },
			{ type: "page", label: "Dịch vụ", ref: "page-wp-90", collection: "pages", children: seed.content.services.filter((entry) => entry.data.show_in_archive).map((entry) => ({ type: "custom", label: entry.data.title, url: entry.data.cta_url })) },
			{ type: "custom", label: "Phụ tùng", url: "/products" },
			{ type: "custom", label: "Hỏi đáp kỹ thuật", url: "/category/hoi-dap-ky-thuat" },
			{ type: "custom", label: "Tin tức", url: "/posts" },
			{ type: "page", label: "Giới thiệu", ref: "page-wp-86", collection: "pages" },
			{ type: "page", label: "Liên hệ", ref: "page-wp-102", collection: "pages" },
		],
	},
	{
		name: "footer",
		label: "Footer Navigation",
		items: [
			{ type: "page", label: "Giới thiệu về Vinh Quang", ref: "page-wp-86", collection: "pages" },
			{ type: "page", label: "Đường dây nóng", ref: "page-wp-102", collection: "pages" },
			{ type: "page", label: "Gửi câu hỏi tới Vinh Quang", ref: "page-wp-3680", collection: "pages" },
			{ type: "page", label: "Đặt lịch bảo dưỡng", ref: "page-wp-7844", collection: "pages" },
			{ type: "page", label: "Thông tin dịch vụ", ref: "page-wp-90", collection: "pages" },
			{ type: "page", label: "Quy trình kỹ thuật", ref: "page-wp-544", collection: "pages" },
			{ type: "custom", label: "Phụ tùng chính hãng", url: "/products" },
			{ type: "page", label: "Cứu hộ giao thông", ref: "page-wp-39", collection: "pages" },
			{ type: "custom", label: "Hỏi đáp kỹ thuật", url: "/category/hoi-dap-ky-thuat" },
		],
	},
];

await writeFile(seedPath, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
console.log("Vinh Quang content model upgraded successfully.");
