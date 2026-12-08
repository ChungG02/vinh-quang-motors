# Báo cáo nghiệm thu Phần III — Chất lượng dữ liệu & migration Vinh Quang

Ngày nghiệm thu: 05/12/2026  
Môi trường: `https://vinhquang.chungg02.workers.dev`  
Worker version: `2aef68f6-b50e-41cf-be2f-2971d78c721d`

## 1. Kết luận

| Mã lỗi | Kết quả | Kết luận nghiệm thu |
|---|---|---|
| DATA-001 | PASS | Dữ liệu hỏi đáp đã được rà soát và ẩn thông tin cá nhân ở nội dung hiện hành, revision, FTS, listing, detail, search và API. |
| DATA-008 | PASS | Nội dung bảo hành đã thống nhất theo phạm vi chung “6 tháng hoặc 10.000 km”; loại bỏ cam kết 6 năm và cam kết Mitsubishi 1 năm chưa được xác nhận. |
| DATA-007 | PASS | Posts/Products dùng ngày xuất bản nguồn; ngày import được giữ tách biệt trong metadata hệ thống. |
| DATA-002 | PARTIAL / GATE | Đã đối soát nguồn WordPress hiện còn công khai và lập sổ chênh lệch, nhưng chưa có WXR/database export toàn lịch sử nên chưa được kết luận migration đầy đủ. |
| DATA-003 | PASS | Hai số cứu hộ đã được cấu trúc hóa, tập trung trong Services và hiển thị đúng bằng liên kết `tel:`. |
| DATA-006 | PASS | Diện tích 2.500 m² và xưởng 1.200 m² đã được cấu trúc hóa, ghi nguồn và hiển thị tại trang Giới thiệu. |

## 2. Nghiệm thu từng lỗi

### DATA-001 — Thông tin cá nhân trong bài hỏi đáp

- Phạm vi dữ liệu sau đối soát: 2.808 Posts, trong đó 1.505 bài thuộc Hỏi đáp kỹ thuật.
- 1.449 bài đã tồn tại trên production được cập nhật; các bài mới được chèn ở trạng thái đã ẩn danh.
- Tên khách hàng, số điện thoại cá nhân, email/địa chỉ không cần công khai được loại bỏ hoặc thay bằng nhãn `[đã ẩn ...]`; số doanh nghiệp đã duyệt được giữ lại.
- Toàn bộ revision của các bài bị ảnh hưởng được thay bằng phiên bản đã ẩn danh để không còn lộ dữ liệu qua lịch sử CMS.
- Bài `loi-c1237-c13aa-c13b4` đã xác nhận có cả nhãn ẩn tên và ẩn số điện thoại.
- Kiểm tra production: `invalid_changed_content = 0`, `invalid_changed_revisions = 0`, bài báo cáo có trong FTS.
- Kiểm tra runtime đạt ở danh sách Hỏi đáp, trang chi tiết, tìm kiếm public, Search API và hai lần tải liên tiếp sau refresh cache.

Kết quả: **PASS**.

### DATA-008 — Chính sách bảo hành không nhất quán

- Sửa lỗi “06 năm/6 năm hoặc 10.000 km” thành phạm vi chung “6 tháng hoặc 10.000 km, tùy điều kiện nào đến trước”.
- Thêm lưu ý xác nhận điều kiện áp dụng theo hạng mục/phiếu sửa chữa.
- Bỏ câu cam kết Mitsubishi bảo hành một năm khi chưa có căn cứ duyệt cho mọi phụ tùng.
- Đồng bộ lại ba Page liên quan và toàn bộ tám Service; audit production không còn cụm cam kết sai.
- Chỉ sửa dữ liệu nguồn/CMS, không tự đổi cam kết bằng CSS hay chuỗi thay thế ở giao diện.

Kết quả: **PASS**.

### DATA-007 — Ngày xuất bản gốc và ngày import

- Thêm trường `source_published_at` kiểu datetime, có index, cho Posts và Products.
- Đặt `dateField` của hai collection về `source_published_at` để Admin sắp xếp theo ngày nguồn.
- Backfill `published_at` của toàn bộ 2.808 Posts và 69 Products theo ngày WordPress gốc, có chuyển đổi múi giờ.
- Ngày import vẫn nằm ở `created_at`/`updated_at`, không ghi đè ngày nguồn.
- Audit production: `posts_wrong_date = 0`, `products_wrong_date = 0`.
- Bài mới nhất hiển thị ngày `2026-01-14` tại múi giờ `Asia/Ho_Chi_Minh`, không phải ngày import 02/12/2026.

Kết quả: **PASS**.

### DATA-002 — Độ đầy đủ của migration

- Nguồn đối soát trực tiếp: WordPress REST API `vinhquangmotors.com.vn/wp-json/wp/v2`.
- Nguồn hiện công khai có 2.790 Posts.
- Phát hiện 55 bản ghi nguồn chưa có trong seed; nhập 47 bài hợp lệ và loại 8 bài casino/spam hoặc slug bị tái sử dụng sai nội dung.
- Giữ lại 95 bản ghi lịch sử trong seed hiện không còn xuất hiện ở nguồn WordPress công khai.
- Production sau migration: 2.808 Posts và 69 Products; 47 Posts mới, 120 media mới.
- Đã kiểm tra `missing_content_media = 0`, `missing_featured_media = 0`; media mới trả HTTP 200 và MIME `image/*`.
- Chưa có WXR/database export chứa draft, private, deleted và toàn bộ lịch sử. Vì vậy không dùng số lượng hiện tại để kết luận migration hoàn tất.

Điều kiện đóng GATE: nhận WXR hoặc database export chính thức, sau đó đối chiếu theo loại, ID/URL gốc, nội dung, ảnh, danh mục, ngày và trạng thái; lập ledger thiếu/thừa/ngoại lệ.

Kết quả: **PARTIAL / GATE**.

### DATA-003 — Hotline cứu hộ

- Số chính: `0914.486.556` — Anh Nguyễn Thành Long.
- Số thứ hai: `0906.681.278` — Anh Đạt.
- Các trường được lưu tập trung trong Services: `contact_phone`, `contact_name`, `secondary_contact_phone`, `secondary_contact_name`, `contact_source`.
- Runtime xác nhận bốn liên kết gọi điện đúng trên trang Cứu hộ và Liên hệ: `tel:0914486556`, `tel:0906681278`.

Kết quả: **PASS**.

### DATA-006 — Diện tích cơ sở

- Thêm ba trường có cấu trúc cho Pages: tổng diện tích, diện tích xưởng và nguồn xác nhận.
- Giá trị production: tổng diện tích `2.500 m²`, xưởng dịch vụ `1.200 m²`.
- Trang Giới thiệu hiển thị đúng đơn vị và ghi nguồn “Hồ sơ doanh nghiệp tại trang Giới thiệu Vinh Quang”.
- Không tạo thêm số liệu ngoài dữ liệu đã duyệt.

Kết quả: **PASS**.

## 3. Quy trình migration và an toàn dữ liệu

1. Đồng bộ và lập ledger từ WordPress REST API; không ghi đè production ở bước thu thập.
2. Nâng cấp seed, schema và frontend; kiểm tra seed/audit/typecheck/build.
3. Dựng database fixture production-like, chạy migration đầy đủ và kiểm tra PII, ngày, media, hotline, diện tích, bảo hành.
4. Lấy bookmark D1 trước migration: `0000032c-00000000-00005138-efbbfdaccc1a45362f11f6961c20fb29`.
5. Upload 120 media mới lên R2, sau đó mới chèn nội dung tham chiếu media.
6. Áp migration D1; bookmark sau migration chính: `0000032e-00000dd4-00005138-43d70d3e508e5c2c1911165846ec1d96`.
7. Audit phát hiện ba Service còn nội dung bảo hành cũ; sửa bằng delta 9 câu lệnh và kiểm tra lại. Bookmark cuối: `00000330-00000010-00005138-7fe3eae5b6011c368c9b5fe6325fd11c`.
8. Deploy Worker và chạy nghiệm thu HTTP production.

Hai lần import thử bị `SQLITE_TOOBIG` đều được Cloudflare rollback nguyên khối. Trước lần chạy thành công đã xác nhận production vẫn có 2.761 Posts, chưa có marker và chưa có cột mới; không có trạng thái migration dở dang.

## 4. Bằng chứng kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| `pnpm seed:validate` | PASS |
| `node scripts/audit-vinh-quang-data-quality.mjs` | PASS |
| `node scripts/validate-vinh-quang-data-quality-migration.mjs` | PASS |
| `pnpm typecheck` | 108 files, 0 errors, 0 warnings, 0 hints |
| `pnpm verify:platform:strict` | PASS |
| Audit D1 production | PASS — 2.808 Posts, 69 Products, 47 Posts mới, 120 media mới |
| `pnpm verify:smoke -- --base-url ...` | PASS 11/11 |
| `node scripts/verify-vinh-quang-part-iii-runtime.mjs` | PASS — 11 trang, listing/detail/search/API/cache/media |

## 5. Ngoại lệ còn mở

- DATA-002 chưa được đóng cho đến khi có WXR/database export toàn lịch sử.
- Một số URL media lịch sử từ máy chủ/miền bên thứ ba cũ không còn truy cập được trong quá trình tái dựng seed. Production hiện không có tham chiếu media thiếu theo ID, nhưng tính đầy đủ của binary lịch sử vẫn thuộc GATE DATA-002.
- File AVIF nguồn trả `206 application/octet-stream`; media mới dùng trên production đã được đưa qua R2 với MIME ảnh đúng. Cấu hình MIME của nguồn WordPress cũ không được coi là đã sửa.
