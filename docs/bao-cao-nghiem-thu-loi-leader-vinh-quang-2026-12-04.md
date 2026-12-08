# Báo cáo sửa lỗi và nghiệm thu website Vinh Quang

Ngày nghiệm thu: 04/12/2026  
Môi trường: Cloudflare Worker + D1 production  
URL: <https://vinhquang.chungg02.workers.dev>  
Worker version: `4af99a7c-8af7-4101-acd1-f62013da2148`

## 1. Phạm vi

Báo cáo này nghiệm thu 5 mã lỗi nhìn thấy trong ảnh trang 2/7 của tài liệu leader gửi: `CMS-001`, `CMS-002`, `CMS-003`, `CMS-004`, `CMS-006`.

Các trang còn lại của tài liệu chưa được cung cấp dưới dạng ảnh hoặc tệp Word/PDF nên chưa thuộc kết luận của báo cáo này. Không suy đoán thêm lỗi ngoài bằng chứng đã nhận.

## 2. Kết quả tổng hợp

| Mã lỗi | Kết quả kỹ thuật | Kết quả trên Worker | Ghi chú UAT quản trị |
|---|---|---|---|
| CMS-001 | Đạt | Đạt | Cấu trúc, dữ liệu và render động đạt; thao tác sửa/reorder trực tiếp trong Admin production chưa thực hiện để tránh thay đổi nội dung thật. |
| CMS-002 | Đạt | Đạt | Menu đầu trang, chân trang và menu con mobile đều lấy từ menu CMS, không còn mapping cố định. |
| CMS-003 | Đạt | Đạt | 69/69 sản phẩm có dữ liệu hãng, xuất xứ, dòng xe, báo giá và liên hệ ở trường riêng. |
| CMS-004 | Đạt | Đạt | Đã có collection Services độc lập, 8 bản ghi; 6 dịch vụ được bật hiển thị ở trang chủ/trang dịch vụ. |
| CMS-006 | Đạt với dữ liệu nguồn hiện có | Đạt | Logo, favicon, URL/SEO và thông tin liên hệ đã có nguồn quản trị tập trung. Không tự tạo đường dẫn mạng xã hội khi chưa có nguồn được xác nhận. |

## 3. Nghiệm thu từng lỗi

### CMS-001 — Trang chủ chưa quản trị động các section

**Hiện trạng theo báo cáo**

Trang chủ chỉ có nội dung văn bản, `layout = []`; các section được nhận định là hardcode.

**Cách sửa**

- Khai báo block `home_section` trong Content Model.
- Bổ sung các loại section: hero, thông tin nổi bật, dịch vụ, quy trình, thư viện, giới thiệu, hỏi đáp, tin tức và CTA.
- Mỗi block có trường quản trị cho tiêu đề, nội dung, ảnh, CTA, thứ tự, trạng thái bật/tắt và giới hạn số mục.
- Trang chủ render tuần tự theo `layout` từ EmDash; không tự giữ một thứ tự section cố định trong route.
- Dữ liệu dịch vụ trong section dịch vụ được truy vấn từ collection Services.

**Bằng chứng nghiệm thu**

- D1 production: trang chủ có `9` block trong `layout`.
- Trình duyệt thật: trang chủ trả HTTP 200, render đủ 6 thẻ dịch vụ động và không có runtime exception.
- `pnpm typecheck`: 0 lỗi, 0 cảnh báo, 0 gợi ý.
- `pnpm build`: thành công.

**Kết luận**

Đạt phần Content Model, dữ liệu, frontend và bản deploy. Nếu leader yêu cầu bằng chứng video đổi text/ảnh/CTA/reorder/status trực tiếp trong Admin, cần thực hiện thêm trên staging hoặc một bản ghi UAT riêng; không dùng production để sửa thử nội dung thật.

### CMS-002 — Menu primary/footer thiếu tham chiếu và phụ thuộc mapping cố định

**Hiện trạng theo báo cáo**

8/12 mục kiểu page thiếu `referenceCollection`, `referenceId` và `customUrl`; có nguy cơ sửa menu nhưng header/footer không cập nhật đúng.

**Cách sửa**

- Tạo lại menu `primary` và `footer` bằng tham chiếu Page hợp lệ hoặc custom URL hợp lệ.
- Header và footer nhận trực tiếp menu đã được query trong layout.
- Bỏ quá trình dựng lại menu bằng danh sách route cố định ở frontend.
- Giữ 6 dịch vụ con dưới mục Dịch vụ.
- Trên mobile, submenu dịch vụ mặc định đóng và chỉ mở khi bấm nút dropdown.

**Bằng chứng nghiệm thu**

- D1 production: `invalid_menu_targets = 0`.
- Menu primary: 13 bản ghi, gồm mục cha Dịch vụ và 6 mục con.
- Menu footer: 9 bản ghi.
- Trình duyệt desktop đọc đúng các mục: Dịch vụ, Phụ tùng, Hỏi đáp kỹ thuật, Tin tức, Giới thiệu, Liên hệ.
- Trình duyệt mobile: submenu ẩn khi vừa mở menu; sau khi bấm dropdown mới mở và có đúng 6 mục.

**Kết luận**

Đạt.

### CMS-003 — Dữ liệu Products chưa có cấu trúc

**Hiện trạng theo báo cáo**

Hãng, xuất xứ, dòng xe, báo giá và liên hệ nằm trong mô tả; gallery phần lớn để trống.

**Cách sửa**

- Thêm các trường: mã phụ tùng, hãng, xuất xứ, dòng xe tương thích, thông số, nội dung báo giá, điện thoại và URL liên hệ.
- Tách dữ liệu có thật từ excerpt nguồn vào các trường cấu trúc; không bịa thông số hoặc ảnh gallery.
- Trang danh sách và chi tiết đọc trực tiếp các trường cấu trúc.
- Bổ sung các trường hãng, xuất xứ, dòng xe, mã phụ tùng và thông số vào chỉ mục tìm kiếm Products.
- Giữ gallery trống khi nguồn chỉ có một ảnh; không coi đây là lỗi dữ liệu.

**Bằng chứng nghiệm thu**

- D1 production: 69 Products.
- 69/69 có hãng.
- 69/69 có xuất xứ.
- 69/69 có dòng xe tương thích.
- 69/69 có nội dung báo giá.
- 69/69 có điện thoại liên hệ.
- Trang `/products/loc-dau-nhot-o-to` hiển thị đúng: Mitsubishi; Nhật Bản, Thái Lan; Mirage và các dòng xe liên quan; Vui lòng liên hệ; 0912.255.656.

**Kết luận**

Đạt với dữ liệu có trong nguồn. Mã phụ tùng và thông số không được tự điền khi nguồn không cung cấp.

### CMS-004 — Không có collection Services độc lập

**Hiện trạng theo báo cáo**

MCP không tìm thấy collection Services; chưa xác định được nguồn quản trị từng dịch vụ.

**Cách sửa**

- Thêm collection `services` đúng Content Model hiện tại, không tạo topology/thư mục nền tảng mới.
- Mỗi dịch vụ có: tiêu đề, tóm tắt, ảnh, nội dung, khóa dịch vụ, kiểu trang, thứ tự, bật/tắt, hiển thị ở archive, CTA và URL CTA.
- Trang chủ và trang dịch vụ query collection này.
- Giữ các trang chi tiết dịch vụ hiện có để không phá URL cũ; service record tham chiếu đúng URL chi tiết.

**Bằng chứng nghiệm thu**

- D1 production: 8 service records.
- Trang chủ: 6 thẻ dịch vụ đang bật hiển thị.
- `/pages/dich-vu`: 6 thẻ dịch vụ đang bật hiển thị.
- Menu Dịch vụ: 6 mục con khớp danh sách dịch vụ công khai.

**Kết luận**

Đạt phần schema, dữ liệu, query và render. Kiểm thử thêm một dịch vụ mới qua Admin nên được thực hiện trên staging/UAT để không tạo bản ghi thử trên production.

### CMS-006 — Settings và thông tin chung chưa có nguồn quản trị rõ ràng

**Hiện trạng theo báo cáo**

Thiếu nguồn quản trị rõ ràng cho hotline, địa chỉ, email, giờ làm việc, logo, favicon, URL chính thức, social và SEO mặc định.

**Cách sửa**

- Settings quản lý URL chính thức, tagline và cấu hình SEO mặc định.
- Page Liên hệ là nguồn nội dung dùng chung cho địa chỉ, hotline, điện thoại bàn, email, giờ làm việc, bản đồ và logo.
- Layout query Page Liên hệ một lần rồi truyền dữ liệu đã chuẩn bị xuống header/footer; các component shell không tự query hoặc chứa số điện thoại/địa chỉ cố định.
- Header, footer, logo trung tâm trang chủ và favicon dùng cùng trường `site_logo`.
- Không tự tạo liên kết social khi chưa có URL được xác nhận trong dữ liệu nguồn.

**Bằng chứng nghiệm thu**

- Địa chỉ đang render: 805 Đường Giải Phóng – Phường Giáp Bát – Quận Hoàng Mai – Hà Nội.
- Hotline đang render: 0912.255.656.
- Favicon production lấy từ media quản trị: `/_emdash/api/media/file/01M8TFP8B41Q6FNSY7N1ZR2VNK.png`.
- Trình duyệt xác nhận header/footer dùng đúng địa chỉ và hotline; không còn các câu “kinh doanh ô tô” hoặc “buôn bán ô tô” trên trang chủ.

**Kết luận**

Đạt với dữ liệu nguồn hiện có. Social chỉ được bổ sung sau khi chủ website cung cấp URL chính thức.

## 4. Kiểm thử hồi quy và triển khai

| Hạng mục | Kết quả |
|---|---|
| Seed validation | PASS |
| Typecheck Astro | PASS — 0 errors, 0 warnings, 0 hints |
| Production build | PASS |
| Platform strict gate | PASS |
| Runtime smoke trên Worker | PASS — 11/11 cases |
| Browser acceptance trên Worker | PASS |
| JavaScript runtime exception | 0 |
| Worker deploy | PASS — version `4af99a7c-8af7-4101-acd1-f62013da2148` |

Browser acceptance còn xác nhận ô tô trong timeline thay đổi từ `0%` thành `100.00%` theo vị trí cuộn và menu mobile không tự xổ submenu.

`pnpm verify:changed` không chạy được vì workspace hiện tại không có Git `HEAD` hợp lệ. Đây là giới hạn trạng thái repository, không phải lỗi source; các gate thay thế gồm typecheck, build, strict platform gate, smoke và browser acceptance đều đã chạy.

## 5. Khả năng rollback

Bookmark D1 trước migration: `00000258-00000006-00005137-8a31d1ddd21899014fd752dd316e3627`.

Bookmark này được lưu để phục vụ khôi phục D1 bằng Cloudflare Time Travel nếu cần. Không rollback trong quá trình nghiệm thu vì migration và bản deploy đều đạt.

## 6. Hạng mục cần người dùng cung cấp thêm

- Tệp Word/PDF đầy đủ hoặc ảnh của 6 trang báo cáo còn lại để tiếp tục sửa và nghiệm thu các mã lỗi chưa nhìn thấy.
- URL mạng xã hội chính thức nếu leader yêu cầu hiển thị social links.
- Môi trường staging hoặc xác nhận cho phép tạo dữ liệu thử nếu cần video UAT thao tác thêm/sửa/reorder trực tiếp trong EmDash Admin.
