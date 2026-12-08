import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const seed = JSON.parse(await readFile(resolve(root, "seed/seed.json"), "utf8"));
const homeSource = await readFile(resolve(root, "src/site/compositions/HomePage.astro"), "utf8");
const serviceSource = await readFile(resolve(root, "src/site/compositions/VinhQuangServicePage.astro"), "utf8");
const routeSource = await readFile(resolve(root, "src/pages/pages/[slug].astro"), "utf8");

function entry(collection, slug) {
	const value = seed.content?.[collection]?.find((item) => item.slug === slug);
	if (!value) throw new Error(`Missing ${collection}/${slug}`);
	return value.data;
}

function text(value) {
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map(text).join(" ");
	if (!value || typeof value !== "object") return "";
	if (typeof value.text === "string") return value.text;
	return [value.content, value.children, value.cells].map(text).join(" ");
}

function normalized(value) {
	return text(value).replace(/\s+/g, " ").trim();
}

const results = [];
function check(issue, condition, evidence) {
	results.push({ issue, status: condition ? "PASS" : "FAIL", evidence });
}

const archiveServices = seed.content.services
	.map((item) => item.data)
	.filter((item) => item.enabled === true && item.show_in_archive === true);
const home = entry("pages", "trang-chu");
const homeServices = home.layout.find((item) => item._type === "home_section" && item.section === "services");
check(
	"UI-001",
	archiveServices.every((item) => item.title !== item.title.toUpperCase() && item.summary?.length >= 60)
		&& homeServices?.primary_label === "Xem tất cả dịch vụ"
		&& homeSource.includes("service-cta")
		&& homeSource.includes("text-transform:none"),
	`${archiveServices.length} card dịch vụ có tiêu đề câu, mô tả và CTA hiển thị thống nhất.`,
);

const maintenance = entry("services", "dich-vu-bao-duong");
const overhaul = entry("services", "dich-vu-sua-chua-dong-co");
check(
	"UI-002",
	overhaul.summary?.length >= 80
		&& overhaul.summary !== maintenance.summary
		&& /đại tu|chuyên sâu/i.test(overhaul.summary),
	"Card sửa chữa cấp trung, đại tu có mô tả nghiệp vụ riêng.",
);

check(
	"UI-003",
	maintenance.cta_url === "/pages/dich-vu-bao-duong"
		&& routeSource.includes("selectedServiceContent")
		&& routeSource.includes("selectedServiceEntry.edit.content")
		&& serviceSource.includes("!isDetail && appointment")
		&& serviceSource.includes("XEM QUY TRÌNH"),
	"Trang bảo dưỡng lấy Services, CTA chính dẫn đặt lịch và CTA cuối bài dẫn quy trình.",
);

const servicePage = entry("pages", "dich-vu");
const equipmentTitles = servicePage.content
	.map((block, index) => ({ block, index, value: normalized(block) }))
	.filter(({ block, value }) => block._type === "block" && block.style === "h3" && /thiết bị/i.test(value));
const equipmentDescriptions = equipmentTitles.map(({ index }) => normalized(servicePage.content[index + 1]));
const equipmentHasImages = equipmentTitles.every(({ index }) => servicePage.content[index + 2]?._type === "image");
check(
	"UI-004",
	equipmentTitles.length >= 3
		&& new Set(equipmentDescriptions.slice(0, 3)).size === 3
		&& equipmentDescriptions.slice(0, 3).every((item) => item.length >= 55)
		&& equipmentHasImages
		&& routeSource.includes("detailBlocks.find((item) => !item.image && item.text)"),
	`${equipmentTitles.length} thiết bị có mô tả công dụng riêng và ảnh tương ứng.`,
);

const processService = entry("services", "quy-trinh-ky-thuat");
const processTexts = processService.content.map(normalized);
check(
	"UI-005",
	processTexts.length === 5
		&& processTexts.every((item, index) => item.startsWith(`Bước ${index + 1}:`) && !item.includes("->"))
		&& !homeSource.includes("journeySteps.slice(0, 4)")
		&& !serviceSource.includes("processSteps.slice(0, 4)")
		&& !serviceSource.includes("Math.min(index, 3)")
		&& serviceSource.includes("--journey-columns:${processSteps.length}"),
	"Timeline dùng đủ 5 bước ngắn gọn từ Services ở cả trang chủ và trang quy trình.",
);

const brands = entry("pages", "danh-sach-hang-xe-va-dong-xe");
const brandPublicText = normalized([brands.excerpt, brands.content]);
check(
	"UI-006",
	!/hồ sơ nguồn|Auto-Brands\.txt|ghi chú nội bộ|các dòng xe được liệt kê trong nguồn/i.test(brandPublicText)
		&& /khách hàng|liên hệ|tiếp nhận/i.test(brandPublicText),
	"Thông điệp hãng xe hướng khách hàng và không lộ ghi chú nguồn.",
);

const oilFilter = entry("products", "loc-dau-nhot-o-to");
const oilDescription = normalized(oilFilter.description);
check(
	"UI-007",
	typeof oilFilter.specifications === "string" && oilFilter.specifications.length >= 50
		&& typeof oilFilter.compatible_models === "string" && oilFilter.compatible_models.length > 0
		&& oilFilter.contact_url === "/pages/lien-he"
		&& oilDescription.includes("Công dụng và dấu hiệu cần kiểm tra")
		&& oilDescription.includes("Chọn đúng phụ tùng cho xe")
		&& !oilDescription.startsWith(oilFilter.title),
	"Lọc dầu có thông số, dòng xe tương thích, nội dung riêng và CTA liên hệ.",
);

const contact = entry("pages", "lien-he");
check(
	"UI-008",
	contact.excerpt?.length >= 80 && !/(?:Anh|Chị)\s+[A-ZÀ-Ỹ][\p{L}\s]+\.?$/u.test(contact.excerpt),
	"Excerpt liên hệ là câu hoàn chỉnh, không kết thúc bằng tên cá nhân chưa rõ ngữ cảnh.",
);

const warranty = entry("pages", "bao-hanh-sua-chua");
const warrantyHeadings = warranty.content.filter((block) => block._type === "block" && block.style === "h2");
const warrantyLongestBlock = Math.max(...warranty.content.map((block) => normalized(block).length));
check(
	"UI-009",
	warrantyHeadings.length >= 4
		&& warrantyLongestBlock < 360
		&& warranty.content.filter((block) => block.listItem === "bullet").length >= 8,
	`${warrantyHeadings.length} nhóm điều kiện, danh sách gạch đầu dòng; khối dài nhất ${warrantyLongestBlock} ký tự.`,
);

const bodywork = entry("services", "dich-vu-than-vo-son");
const electrical = entry("services", "dich-vu-dien-dieu-hoa");
check(
	"DATA-004",
	/thân vỏ|sơn/i.test(`${bodywork.summary} ${normalized(bodywork.content)}`)
		&& bodywork.cta_url === "/pages/dich-vu-than-vo-son"
		&& normalized(bodywork.content) !== normalized(maintenance.content),
	"Thân vỏ, sơn có nội dung, CTA và route đúng nghiệp vụ.",
);
check(
	"DATA-005",
	/điện|điều hòa/i.test(`${electrical.summary} ${normalized(electrical.content)}`)
		&& electrical.cta_url === "/pages/dich-vu-dien-dieu-hoa"
		&& normalized(electrical.content) !== normalized(bodywork.content),
	"Điện, điều hòa có nội dung, CTA và route đúng nghiệp vụ.",
);

const failed = results.filter((item) => item.status === "FAIL");
const report = {
	generatedAt: new Date().toISOString(),
	scope: "Phần V — Giao diện & trải nghiệm người dùng",
	total: results.length,
	passed: results.length - failed.length,
	failed: failed.length,
	results,
};

const outputPath = resolve(root, ".tmp-vinh-quang-part-v-audit.json");
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report, null, 2));
if (failed.length > 0) process.exitCode = 1;
