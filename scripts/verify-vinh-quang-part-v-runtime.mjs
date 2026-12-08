import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = (process.argv[2] ?? "https://vinhquang.chungg02.workers.dev").replace(/\/$/, "");
const cases = [
	{
		id: "UI-001/UI-002",
		path: "/pages/dich-vu",
		expect: ["Dịch vụ sửa chữa và bảo dưỡng", "Sửa chữa cấp trung, đại tu", "can thiệp chuyên sâu hơn bảo dưỡng thông thường", "service-card__cta"],
	},
	{
		id: "UI-003",
		path: "/pages/dich-vu-bao-duong",
		expect: ["Nội dung bảo dưỡng", "XEM QUY TRÌNH", "ĐẶT LỊCH NGAY"],
		reject: ["ĐẶT LỊCH DỊCH VỤ"],
	},
	{
		id: "UI-004",
		path: "/pages/gioi-thieu",
		expect: ["đọc dữ liệu chẩn đoán", "độ cân bằng giữa các bánh", "equipment-card"],
	},
	{
		id: "UI-005",
		path: "/pages/quy-trinh-ky-thuat",
		expect: ["Đăng ký dịch vụ", "Tiếp nhận và kiểm tra xe", "Thực hiện tại xưởng", "Kiểm tra và giao xe", "Theo dõi sau dịch vụ", "--journey-columns:5"],
		reject: ["-&gt;"],
	},
	{
		id: "UI-006",
		path: "/pages/danh-sach-hang-xe-va-dong-xe",
		expect: ["Vui lòng liên hệ trước", "phạm vi hỗ trợ được xác nhận"],
		reject: ["hồ sơ nguồn", "Auto-Brands.txt", "Các dòng xe được liệt kê trong nguồn"],
	},
	{
		id: "UI-007",
		path: "/products/loc-dau-nhot-o-to",
		expect: ["Công dụng và dấu hiệu cần kiểm tra", "Chọn đúng phụ tùng cho xe", "Vị trí", "Tư vấn phụ tùng"],
	},
	{
		id: "UI-008",
		path: "/pages/lien-he",
		expect: ["Thông tin địa chỉ, hotline, điện thoại bàn", "Chúng tôi ở đây để hỗ trợ bạn"],
		reject: ["Anh Nguyễn Anh"],
	},
	{
		id: "UI-009",
		path: "/pages/bao-hanh-sua-chua",
		expect: ["Hạng mục được bảo hành", "Hạng mục không thuộc phạm vi bảo hành", "Trường hợp loại trừ", "Bảo dưỡng định kỳ"],
	},
	{
		id: "DATA-004",
		path: "/pages/dich-vu-than-vo-son",
		expect: ["Đánh giá hư hỏng thân vỏ", "Xử lý bề mặt", "Sơn hoàn thiện"],
	},
	{
		id: "DATA-005",
		path: "/pages/dich-vu-dien-dieu-hoa",
		expect: ["Kiểm tra hệ thống điện và điều khiển", "Kiểm tra hệ thống điều hòa", "dấu hiệu rò rỉ"],
	},
];

const results = [];
for (const test of cases) {
	const auditUrl = new URL(`${baseUrl}${test.path}`);
	auditUrl.searchParams.set("__part_v_audit", String(Date.now()));
	const response = await fetch(auditUrl, { redirect: "follow", headers: { "cache-control": "no-cache" } });
	const html = await response.text();
	const missing = test.expect.filter((value) => !html.includes(value));
	const rejected = (test.reject ?? []).filter((value) => html.includes(value));
	const diagnostics = test.id === "UI-004"
		? [...html.matchAll(/<article class="equipment-card"[\s\S]*?<\/article>/g)].map((match) => match[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
		: test.id === "UI-006"
			? rejected.map((value) => {
				const index = html.indexOf(value);
				return { value, index, context: html.slice(Math.max(0, index - 140), index + value.length + 140).replace(/\s+/g, " ") };
			})
			: undefined;
	results.push({
		id: test.id,
		path: test.path,
		status: response.status,
		passed: response.status === 200 && missing.length === 0 && rejected.length === 0,
		missing,
		rejected,
		...(diagnostics ? { diagnostics } : {}),
		bytes: Buffer.byteLength(html),
	});
}

const failed = results.filter((item) => !item.passed);
const report = {
	generatedAt: new Date().toISOString(),
	baseUrl,
	workerVersion: "36167465-231d-4ea6-ae7c-e5eb5cb30611",
	total: results.length,
	passed: results.length - failed.length,
	failed: failed.length,
	results,
};
await writeFile(resolve(process.cwd(), ".tmp-vinh-quang-part-v-runtime.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report, null, 2));
if (failed.length > 0) process.exitCode = 1;
