import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const seedPath = resolve(root, process.argv[2] ?? "seed/seed.json");
const ledgerPath = resolve(root, process.argv[3] ?? ".tmp-vinh-quang-part-v-changes.json");
const seed = JSON.parse(await readFile(seedPath, "utf8"));

function entry(collection, slug) {
	const value = seed.content?.[collection]?.find((item) => item.slug === slug);
	if (!value) throw new Error(`Missing ${collection}/${slug}`);
	return value;
}

function block(text, style = "normal", extra = {}) {
	return {
		_type: "block",
		style,
		children: [{ _type: "span", text, marks: [] }],
		markDefs: [],
		...extra,
	};
}

function bullet(text) {
	return block(text, "normal", { listItem: "bullet", level: 1 });
}

function processBlock(number, title, summary) {
	return {
		_type: "block",
		style: "normal",
		children: [
			{ _type: "span", text: `Bước ${number}: ${title}`, marks: ["strong"] },
			{ _type: "span", text: ` ${summary}`, marks: [] },
		],
		markDefs: [],
	};
}

const changes = [];
function change(collection, slug, fields) {
	const target = entry(collection, slug);
	for (const [field, value] of Object.entries(fields)) {
		target.data[field] = value;
		changes.push({ collection, slug, field });
	}
	return target;
}

const services = {
	all: {
		slug: "dich-vu",
		title: "Dịch vụ sửa chữa và bảo dưỡng",
		summary: "Vinh Quang tiếp nhận bảo dưỡng định kỳ, kiểm tra chẩn đoán và sửa chữa ô tô theo tình trạng thực tế của từng xe.",
		content: [
			block("Dịch vụ tại xưởng", "h2"),
			block("Mỗi xe được tiếp nhận theo yêu cầu của khách hàng, kiểm tra hiện trạng và thống nhất nội dung công việc trước khi thực hiện."),
			bullet("Bảo dưỡng định kỳ và thay thế vật tư theo sổ tay hướng dẫn của xe."),
			bullet("Kiểm tra, chẩn đoán kỹ thuật và xác định nguyên nhân hư hỏng."),
			bullet("Sửa chữa động cơ, thân vỏ, sơn, điện và điều hòa ô tô."),
		],
	},
	maintenance: {
		slug: "dich-vu-bao-duong",
		title: "Bảo dưỡng định kỳ",
		summary: "Kiểm tra và bảo dưỡng ô tô theo mốc sử dụng, tình trạng thực tế và hướng dẫn của nhà sản xuất để phát hiện sớm hạng mục cần xử lý.",
		content: [
			block("Nội dung bảo dưỡng", "h2"),
			block("Kỹ thuật viên tiếp nhận thông tin sử dụng xe, kiểm tra các hạng mục theo mốc bảo dưỡng và trao đổi với khách hàng trước khi thay thế vật tư."),
			bullet("Kiểm tra dầu, dung dịch, lọc và các vật tư tiêu hao theo tình trạng thực tế."),
			bullet("Kiểm tra phanh, lốp, hệ thống lái, đèn và các dấu hiệu bất thường được khách hàng phản ánh."),
			bullet("Lập nội dung công việc và báo giá để khách hàng xác nhận trước khi thực hiện."),
			block("Lịch bảo dưỡng cụ thể cần đối chiếu với sổ tay hướng dẫn của từng xe và điều kiện sử dụng thực tế.", "blockquote"),
		],
	},
	diagnostics: {
		slug: "dich-vu-kiem-tra-chan-doan",
		title: "Kiểm tra và chẩn đoán kỹ thuật",
		summary: "Kiểm tra hiện tượng, đọc dữ liệu chẩn đoán và đo kiểm liên quan để khoanh vùng nguyên nhân trước khi đề xuất phương án sửa chữa.",
		content: [
			block("Quy trình chẩn đoán", "h2"),
			bullet("Ghi nhận hiện tượng và điều kiện phát sinh theo mô tả của khách hàng."),
			bullet("Kiểm tra trực quan, đọc mã lỗi và dữ liệu hiện hành khi hệ thống hỗ trợ."),
			bullet("Đo kiểm bộ phận liên quan để xác định nguyên nhân thay vì chỉ thay thử phụ tùng."),
			block("Kết quả kiểm tra được dùng để trao đổi phạm vi công việc, thời gian dự kiến và chi phí trước khi sửa chữa."),
		],
	},
	overhaul: {
		slug: "dich-vu-sua-chua-dong-co",
		title: "Sửa chữa cấp trung, đại tu",
		summary: "Kiểm tra, tháo đánh giá và sửa chữa các cụm cơ khí của động cơ khi hư hỏng cần can thiệp chuyên sâu hơn bảo dưỡng thông thường.",
		content: [
			block("Kiểm tra trước khi sửa chữa", "h2"),
			block("Xe được kiểm tra hiện tượng, tình trạng vận hành và các dữ liệu liên quan trước khi quyết định phạm vi tháo kiểm tra."),
			block("Nội dung sửa chữa", "h2"),
			bullet("Tháo kiểm tra cụm chi tiết liên quan theo kết quả chẩn đoán."),
			bullet("Đo kiểm mức độ mài mòn, hư hỏng và lập danh mục chi tiết cần sửa chữa hoặc thay thế."),
			bullet("Trao đổi phương án, chi phí và thời gian dự kiến với khách hàng trước khi thực hiện."),
			block("Kiểm tra sau sửa chữa", "h2"),
			block("Sau khi lắp hoàn thiện, kỹ thuật viên kiểm tra tình trạng làm việc và các dấu hiệu bất thường trước khi bàn giao xe."),
		],
	},
	bodywork: {
		slug: "dich-vu-than-vo-son",
		title: "Sửa chữa thân vỏ và sơn xe",
		summary: "Đánh giá hư hỏng thân vỏ, nắn chỉnh, xử lý bề mặt và sơn hoàn thiện theo phạm vi đã thống nhất với khách hàng.",
		content: [
			block("Đánh giá hư hỏng thân vỏ", "h2"),
			block("Kỹ thuật viên kiểm tra vị trí móp, biến dạng, trầy xước và tình trạng bề mặt để xác định phạm vi xử lý."),
			block("Các bước thực hiện", "h2"),
			bullet("Tháo lắp các chi tiết liên quan và nắn chỉnh khu vực biến dạng khi cần."),
			bullet("Xử lý bề mặt, chuẩn bị nền và phối màu theo khu vực sửa chữa."),
			bullet("Sơn hoàn thiện, kiểm tra bề mặt và lắp lại chi tiết trước khi bàn giao."),
		],
	},
	electrical: {
		slug: "dich-vu-dien-dieu-hoa",
		title: "Điện, điều hòa và hệ thống xe",
		summary: "Kiểm tra hệ thống điện, điều khiển và điều hòa ô tô dựa trên hiện tượng thực tế, dữ liệu chẩn đoán và kết quả đo kiểm.",
		content: [
			block("Kiểm tra hệ thống điện và điều khiển", "h2"),
			bullet("Ghi nhận hiện tượng, kiểm tra nguồn điện, cầu chì, dây dẫn và giắc nối liên quan."),
			bullet("Đọc mã lỗi, dữ liệu hiện hành và đo kiểm bộ phận khi hệ thống hỗ trợ chẩn đoán."),
			block("Kiểm tra hệ thống điều hòa", "h2"),
			bullet("Kiểm tra khả năng làm lạnh, quạt gió, đường ống và các dấu hiệu rò rỉ hoặc hoạt động bất thường."),
			bullet("Trao đổi nguyên nhân, hạng mục cần xử lý và vật tư dự kiến trước khi sửa chữa."),
		],
	},
};

for (const service of Object.values(services)) {
	change("services", service.slug, {
		title: service.title,
		summary: service.summary,
		content: service.content,
		cta_label: service.slug === "dich-vu" ? "Xem tất cả dịch vụ" : "Xem dịch vụ",
	});
}

const processSteps = [
	["1", "Đăng ký dịch vụ", "Khách hàng đặt lịch và cung cấp thông tin về xe, hiện tượng hoặc hạng mục cần kiểm tra."],
	["2", "Tiếp nhận và kiểm tra xe", "Cố vấn dịch vụ ghi nhận yêu cầu, kiểm tra hiện trạng và trao đổi phạm vi công việc dự kiến."],
	["3", "Thực hiện tại xưởng", "Kỹ thuật viên thực hiện công việc đã xác nhận; mọi phát sinh cần được trao đổi trước với khách hàng."],
	["4", "Kiểm tra và giao xe", "Xe được kiểm tra sau sửa chữa, giải thích công việc đã làm và bàn giao cùng thông tin cần lưu ý."],
	["5", "Theo dõi sau dịch vụ", "Vinh Quang tiếp nhận phản hồi sau bàn giao và hẹn kiểm tra lại khi khách hàng còn vấn đề cần hỗ trợ."],
];
change("services", "quy-trinh-ky-thuat", {
	title: "Quy trình kỹ thuật",
	summary: "Năm bước từ đăng ký, tiếp nhận, thực hiện tại xưởng đến bàn giao và theo dõi sau dịch vụ.",
	content: processSteps.map((step) => processBlock(...step)),
	cta_label: "Xem quy trình",
});

change("services", "cuu-ho-giao-thong", {
	summary: "Hỗ trợ tiếp nhận thông tin sự cố và điều phối cứu hộ giao thông theo vị trí, tình trạng xe và khả năng phục vụ thực tế.",
});

const home = entry("pages", "trang-chu");
for (const section of home.data.layout ?? []) {
	if (section._type !== "home_section") continue;
	if (section.section === "services") {
		section.title = "Dịch vụ bảo dưỡng và sửa chữa";
		section.summary = "Chọn nhóm dịch vụ phù hợp để xem phạm vi kiểm tra, nội dung thực hiện và đặt lịch tại xưởng Vinh Quang.";
		section.primary_label = "Xem tất cả dịch vụ";
	}
	if (section.section === "process") section.item_limit = 5;
}
changes.push({ collection: "pages", slug: "trang-chu", field: "layout" });

change("pages", "dich-vu-sau-ban-hang", {
	title: "Bảo dưỡng định kỳ",
	excerpt: services.maintenance.summary,
});

const servicePage = entry("pages", "dich-vu");
const sourceContent = servicePage.data.content ?? [];
const equipmentStart = sourceContent.findIndex((item) =>
	item?._type === "block" && /trang thiết bị dụng cụ chuyên dùng/i.test(item.children?.map((child) => child.text ?? "").join("")),
);
if (equipmentStart < 0) throw new Error("Missing equipment section in pages/dich-vu");
const equipmentImages = sourceContent.slice(equipmentStart + 1).filter((item) => item?._type === "image");
if (equipmentImages.length < 5) throw new Error(`Expected at least five equipment images, found ${equipmentImages.length}`);
const closingParagraph = sourceContent.slice(equipmentStart + 1).find((item) =>
	item?._type === "block" && /xuất phát từ nhiều năm kinh nghiệm/i.test(item.children?.map((child) => child.text ?? "").join("")),
);
const closingImage = equipmentImages.at(-1);
const equipmentRows = [
	["Thiết bị chẩn đoán Mitsubishi MUT III", "Thiết bị hỗ trợ đọc dữ liệu chẩn đoán và kiểm tra các hệ thống điện tử trên xe Mitsubishi."],
	["Thiết bị chẩn đoán đa năng Autel 906BT", "Thiết bị dùng để đọc mã lỗi, xem dữ liệu hiện hành và hỗ trợ khoanh vùng hư hỏng trên nhiều dòng xe."],
	["Thiết bị kiểm tra và chỉnh đèn pha", "Thiết bị dùng để kiểm tra, căn chỉnh hướng chiếu sáng của đèn pha sau sửa chữa hoặc thay thế."],
	["Thiết bị kiểm tra lực phanh", "Thiết bị hỗ trợ đánh giá lực phanh, độ cân bằng giữa các bánh và tình trạng phanh trước khi bàn giao xe."],
	["Thiết bị kiểm tra nồng độ khí xả", "Thiết bị đo nồng độ khí xả, hỗ trợ kiểm tra tình trạng làm việc của động cơ xăng và diesel."],
];
servicePage.data.content = [
	...sourceContent.slice(0, equipmentStart + 1),
	...equipmentRows.flatMap(([title, description], index) => [
		block(title, "h3"),
		block(description),
		equipmentImages[index],
	]),
	...(closingParagraph ? [closingParagraph] : []),
	...(closingImage && !equipmentImages.slice(0, 5).includes(closingImage) ? [closingImage] : []),
];
changes.push({ collection: "pages", slug: "dich-vu", field: "content" });

change("pages", "danh-sach-hang-xe-va-dong-xe", {
	excerpt: "Vinh Quang tiếp nhận bảo dưỡng và sửa chữa nhiều hãng xe phổ biến; phạm vi hỗ trợ được xác nhận theo từng dòng xe và tình trạng thực tế.",
});
const brandPage = entry("pages", "danh-sach-hang-xe-va-dong-xe");
const brandTable = brandPage.data.content?.find((item) => item?._type === "table");
const brandModelHeader = brandTable?.rows?.[0]?.cells?.[1]?.content?.[0]?.children?.[0];
if (brandModelHeader && typeof brandModelHeader.text === "string") brandModelHeader.text = "Dòng xe tham khảo";
brandPage.data.content = [
	block("Các hãng xe và dòng xe Vinh Quang tiếp nhận", "h2"),
	block("Danh sách dưới đây giúp khách hàng tra cứu nhanh. Vui lòng liên hệ trước để xác nhận phụ tùng, thiết bị chẩn đoán và lịch tiếp nhận phù hợp với xe của bạn."),
	...(brandTable ? [brandTable] : []),
];
changes.push({ collection: "pages", slug: "danh-sach-hang-xe-va-dong-xe", field: "content" });

change("pages", "lien-he", {
	excerpt: "Thông tin địa chỉ, hotline, điện thoại bàn và các đầu mối hỗ trợ của Công ty TNHH Ô tô Vinh Quang tại Hà Nội.",
});

change("pages", "bao-hanh-sua-chua", {
	title: "Bảo hành và sửa chữa",
	excerpt: "Điều kiện, thời hạn và phạm vi bảo hành đối với hạng mục sửa chữa tại Vinh Quang; vui lòng xác nhận theo từng trường hợp cụ thể.",
	content: [
		block("Phạm vi và thời hạn bảo hành được áp dụng theo từng nhóm chi tiết; điều kiện theo thời gian hoặc số km, tùy điều kiện nào đến trước. Vui lòng liên hệ Phòng dịch vụ để xác nhận cho từng trường hợp.", "blockquote"),
		block("Hạng mục được bảo hành", "h2"),
		block("Các chi tiết bảo hành chung và chi tiết đặc biệt được xem xét theo nhóm hạng mục, ngày bắt đầu bảo hành và hồ sơ sửa chữa của xe."),
		bullet("Chi tiết bảo hành chung: 6 tháng hoặc 10.000 km, tùy điều kiện nào đến trước."),
		bullet("Thiết bị âm thanh lắp nguyên bản trên xe: 12 tháng hoặc 10.000 km, tùy điều kiện nào đến trước."),
		bullet("Ắc-quy lắp trên xe: 3 tháng hoặc 6.000 km, tùy điều kiện nào đến trước."),
		block("Hạng mục không thuộc phạm vi bảo hành", "h2"),
		bullet("Lốp, săm và thiết bị không do Công ty lắp đặt được áp dụng chính sách của nhà sản xuất liên quan."),
		bullet("Vật tư tiêu hao như lõi lọc, dây đai, bugi, má phanh, lưỡi gạt mưa, cầu chì và bóng đèn, trừ trường hợp có quy định riêng."),
		bullet("Dầu, mỡ bôi trơn, nước làm mát, ga lạnh, điện dịch ắc-quy và nhiên liệu."),
		block("Trường hợp loại trừ", "h2"),
		bullet("Hao mòn tự nhiên, xuống cấp bề mặt hoặc hư hỏng do tai nạn, thiên tai và tác động bên ngoài."),
		bullet("Hư hỏng do bảo dưỡng không đầy đủ, vận hành không đúng cách, sửa đổi hoặc sử dụng vật tư không phù hợp."),
		bullet("Các biểu hiện không ảnh hưởng đến chất lượng vận hành và các thiệt hại gián tiếp như mất thời gian hoặc chi phí liên quan."),
		block("Bảo dưỡng định kỳ", "h2"),
		block("Bảo dưỡng giúp thay thế vật tư tiêu hao đúng thời điểm và phát hiện sớm hư hỏng. Lịch thực hiện cần đối chiếu với sổ tay hướng dẫn của từng xe và điều kiện sử dụng thực tế."),
	],
});

const oilFilter = entry("products", "loc-dau-nhot-o-to");
change("products", "loc-dau-nhot-o-to", {
	excerpt: "Bộ lọc giữ cặn bẩn trong dầu bôi trơn động cơ. Cần chọn đúng mã theo xe và thay theo sổ tay hướng dẫn hoặc kết quả kiểm tra thực tế.",
	specifications: "Vị trí: hệ thống bôi trơn động cơ · Chu kỳ kiểm tra/thay thế: theo sổ tay hướng dẫn và tình trạng thực tế",
	description: [
		block("Công dụng và dấu hiệu cần kiểm tra", "h2"),
		block("Bộ lọc giúp giữ cặn bẩn trong dầu bôi trơn trước khi dầu tiếp tục tuần hoàn qua các chi tiết của động cơ."),
		bullet("Kiểm tra khi đến mốc bảo dưỡng dầu động cơ theo hướng dẫn của xe."),
		bullet("Kiểm tra sớm khi có cảnh báo áp suất dầu, tiếng động bất thường hoặc dấu hiệu rò rỉ quanh vị trí lắp lọc."),
		block("Chọn đúng phụ tùng cho xe", "h2"),
		block("Mã lọc, kích thước lắp, van và thông số làm việc có thể khác nhau theo động cơ và đời xe. Cần đối chiếu thông tin xe trước khi thay thế."),
		block("Tư vấn và báo giá", "h2"),
		block("Liên hệ Vinh Quang với thông tin hãng xe, dòng xe, năm sản xuất và loại động cơ để kiểm tra phụ tùng phù hợp trước khi đến xưởng."),
	],
});
if (!oilFilter.data.contact_url) oilFilter.data.contact_url = "/pages/lien-he";

const ledger = {
	generatedAt: new Date().toISOString(),
	issueIds: ["UI-001", "UI-002", "UI-003", "UI-004", "UI-005", "UI-006", "UI-007", "UI-008", "UI-009", "DATA-004", "DATA-005"],
	changes,
	processSteps: processSteps.length,
	equipmentDescriptions: equipmentRows.map(([title, description]) => ({ title, description })),
};

await writeFile(seedPath, `${JSON.stringify(seed, null, 2)}\n`, "utf8");
await writeFile(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ seedPath, ledgerPath, changes: changes.length, processSteps: processSteps.length }, null, 2));
