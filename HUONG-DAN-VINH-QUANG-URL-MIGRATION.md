# Vinh Quang Auto — bảo toàn permalink WordPress

Bản patch dựa trên commit `47b28e5ffdd48baf8fc73f5fe42a24d335bb4412` (main) của `ChungG02/vinh-quang-motors`. Không phải source code toàn bộ dự án.

## 1. Cài đặt

Dừng `pnpm dev`, sao lưu các file sắp thay thế, giải nén ZIP vào thư mục gốc repository hiện có (cùng cấp `package.json`) và chọn Replace. Giữ nguyên cấu trúc thư mục `src/` và `scripts/`.

| File | Thao tác |
|---|---|
| `src/worker.ts` | Replace |
| `src/layouts/Base.astro` | Replace |
| `src/site/config/url-policy.ts` | Replace |
| `scripts/verify-vinh-quang-part-iv-runtime.mjs` | Replace |
| `src/site/config/wordpress-permalinks.json` | Thêm |
| `src/site/config/wordpress-redirect-aliases.json` | Thêm |
| `src/site/config/wordpress-permalinks.ts` | Thêm |
| `src/site/config/wordpress-routing.ts` | Thêm |
| `scripts/sync-vinh-quang-wordpress-permalinks.mjs` | Thêm |
| `scripts/verify-vinh-quang-wordpress-urls.mjs` | Thêm |

Không thay `seed/seed.json`, không import lại seed, không reset D1, không đổi slug CMS, không thay media, không đổi cài đặt Worker. Không cần cài package mới nếu dependencies hiện tại đã đầy đủ.

## 2. Kiểm tra

Tại thư mục gốc repo:

```powershell
node scripts/sync-vinh-quang-wordpress-permalinks.mjs --check
node scripts/verify-vinh-quang-wordpress-urls.mjs
pnpm typecheck
pnpm dev
```

Mở terminal thứ hai trong cùng repo (đổi port nếu dev server dùng port khác):

```powershell
node scripts/verify-vinh-quang-wordpress-urls.mjs http://localhost:4321
node scripts/verify-vinh-quang-part-iv-runtime.mjs http://localhost:4321
```

Script URL kiểm tra mẫu HTTP, canonical, redirect, sitemap và liên kết archive. Có thể thêm `--all` vào script URL nếu muốn kiểm HTTP toàn bộ 2.890 đường dẫn (nhiều request). Sau khi kiểm tra đạt, chạy `pnpm build` trước khi deploy theo quy trình hiện có.

## 3. Hành vi mong muốn

- `/19012/hop-so-camry-bi-loi/` → HTTP 200, nội dung từ EmDash và URL trình duyệt giữ nguyên.
- `/posts/hop-so-camry-bi-loi` → HTTP 301 tới `/19012/hop-so-camry-bi-loi/` trên chính domain đang chạy.
- `/5742/loc-dau-nhot-o-to/` → trang Product tương ứng, không chuyển về website cũ.
- `/gioi-thieu/` → trang giới thiệu; `/pages/gioi-thieu` → 301 về URL gốc.
- Link bài viết, sản phẩm, menu, search, RSS dùng policy URL chung; link HTML được ánh xạ bổ sung bằng HTMLRewriter. Sitemap giữ cơ chế publish/noindex của EmDash và đổi các URL đã ánh xạ. Preview/admin/API/media không bị redirect; link LiveSearch và các citation chatbot cũ có thể đi qua redirect tương thích.
- Những entry chưa có permalink WordPress xác thực, archive/taxonomy/service routes tiếp tục dùng route hiện tại; không tự tạo ID WordPress.

Bản đồ gồm 2.808 Posts, 69 Products, 13 Pages (2.890 tổng), cộng 71 alias tương thích. Giữ nguyên trailing slash, ID gốc và slug WordPress kể cả khi slug CMS khác. Bản đồ dựa trên `legacy_url` và `legacy_wp_id` trong seed mới nhất, đã đối chiếu nguồn ZIP cũ. Không chứa nội dung bài, thông tin khách hàng hoặc thông số bí mật.

Worker xử lý URL gốc trước EmDash, rewrite request nội bộ đến route CMS để tận dụng loader hiện có, tránh redirect WordPress → CMS cũ trong D1. Nếu runtime trả lỗi `Conflicting URL redirect configuration`, kiểm tra redirect xung đột, không reset database. Các redirect ngoài phạm vi bản đồ được giữ lại. Nếu CMS có thay đổi slug hoặc bổ sung nội dung WordPress sau thời điểm snapshot, cập nhật seed từ nguồn đã duyệt rồi chạy `node scripts/sync-vinh-quang-wordpress-permalinks.mjs` để tạo lại hai bản đồ; script không ghi vào seed hay D1.

## 4. Kiểm chứng đã thực hiện

- Bản đồ 2.890 đường dẫn đối chiếu với seed GitHub tại commit nêu trên; 71 alias tương thích.
- Offline: `OFFLINE PASS: 2890 permalink rows, 71 redirect aliases, 2981 scenario groups`.
- Kiểm tra cú pháp các script Node và kiểm tra TypeScript độc lập cho module permalink/routing với stub kiểu Cloudflare: PASS.
- Chưa chạy `pnpm typecheck`, `pnpm build`, bootstrap hay HTTP trên runtime Astro/Cloudflare thực tế trong môi trường bàn giao (không có đầy đủ dependencies/runtime). HTMLRewriter thật và hiển thị frontend cần kiểm tra lại bằng các lệnh mục 2. Không commit/push/deploy từ đây.
