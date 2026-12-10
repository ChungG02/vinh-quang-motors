# Dữ liệu local và vệ sinh workspace

Không xác định file rác chỉ dựa vào tiền tố dấu chấm hoặc việc không có import. Các nhóm dưới đây có vai trò khác nhau trong dự án hiện tại.

| Nhóm | Vai trò và cách xử lý |
| --- | --- |
| `src/`, `public/`, `seed/`, `migrations/` | Source, tài nguyên website, seed và migration được quản lý trong Git. Giữ lại. |
| `scripts/`, `skills/`, `docs/`, `AGENTS.md` | Công cụ vận hành, kiểm thử và tài liệu. Script chạy trực tiếp có thể bị công cụ phân tích đánh dấu unused dù vẫn cần. |
| `.mcp.json`, `.cursor/`, `.vscode/`, `.codex/`, `.agents/` | Cấu hình kết nối tài liệu EmDash và công cụ phát triển. Không phải file tạm. Không ghi thông tin xác thực vào báo cáo hay commit. |
| `.emdash/migrations.json` và cấu hình/types ở gốc | Metadata migration và cấu hình cần cho toolchain. Giữ lại. |
| `.wrangler/` | Có D1, R2, KV và trạng thái chạy local. Không xóa toàn bộ như cache thông thường: có thể mất nội dung/media local. Riêng `state/v3/observability/` chứa log/trace thử nghiệm, có thể dọn khi tiến trình local đã dừng. |
| `node_modules/` | Dependency đang được dùng. Có thể cài lại bằng package manager nhưng không phải source thừa. |
| `dist/`, `.astro/` | Đầu ra build và dữ liệu Astro sinh tự động. Có thể tạo lại; Git đã bỏ qua. Build/check sẽ tạo lại các thư mục này. |
| `node_modules/.vite/`, `node_modules/.astro/`, `node_modules/.cache/` | Cache công cụ có thể tạo lại. Khác với dependency trong `node_modules/.pnpm/`. |
| `uploads/` | Đầu ra tải media của EmDash CLI. Website hiện tại dùng R2 `MEDIA`; thư mục này không được seed hiện tại tham chiếu và đã được dọn. Git bỏ qua các lần phát sinh sau. |
| `.cache/vq-browser/` | Playwright/axe phục vụ hai script nghiệm thu trình duyệt. Được chuyển từ `.tmp-vq-pat/`; không xóa nếu vẫn muốn dùng ngay bộ công cụ đã cài. |
| `.cache/browser-reports/`, `.cache/chrome-leader-review/`, `.cache/chatbot-benchmark/` | Báo cáo, profile và đầu ra kiểm thử. Các script tương ứng ghi ở đây để tránh rải file ở gốc. |
| `D:/PAT/_archives/vinh-quang/` | Bản lưu trữ migration/nghiệm thu cũ kèm manifest SHA-256 đã chuyển ra ngoài dự án. Không tham gia build và không commit. |

## Các file `.tmp-vinh-quang-*` cũ

Các database `.db`, file phụ `.db-shm`/`.db-wal`, SQL, snapshot/ledger JSON, media tải lên và ảnh gốc phục hồi là dữ liệu làm việc của các đợt migration/nghiệm thu. Website, seed validation và build không đọc chúng. Tuy nhiên, các script `generate-*`, `audit-*`, `validate-*`, `upload-*`, `upgrade-*` và một số script nghiệm thu cũ vẫn có đường dẫn mặc định tới chúng.

Vì vậy chúng được lưu trữ trước khi dọn khỏi gốc, thay vì coi mọi file là dữ liệu có thể mất vĩnh viễn. File phụ SQLite được giữ cùng database trong bản lưu trữ. `cache-test-fixtures/` và `MERGE-NOTES.md` cũ cũng được lưu trữ: không có tham chiếu trong source, cấu hình hay bộ kiểm thử hiện tại; chúng còn có lịch sử Git.

Bản lưu trữ local hiện tại: `D:/PAT/_archives/vinh-quang/workspace-2026-12-10.zip`. Manifest cùng tên đuôi `.manifest.json` ghi đường dẫn, kích thước và SHA-256 từng file. Bản lưu trữ đã chuyển từ `.local-archive/` ra ngoài dự án để không làm tăng dung lượng source. Đây là dữ liệu local của máy này, không có sẵn trong một bản clone mới; việc di chuyển không giải phóng thêm dung lượng toàn ổ đĩa.

Nếu cần chạy lại quy trình migration cũ, giải nén vào một thư mục riêng để xem dữ liệu trước, rồi khôi phục các đầu vào cần thiết về đường dẫn cũ. Manifest upload có thể chứa đường dẫn tuyệt đối của workspace ban đầu; kiểm tra chúng trước khi chạy lại script upload. Không tự chạy các script ghi lên production chỉ để kiểm tra bản lưu trữ.

```powershell
Expand-Archive -LiteralPath D:/PAT/_archives/vinh-quang/workspace-2026-12-10.zip -DestinationPath .cache/migration-restore
```

Không sửa các script lịch sử để âm thầm bỏ qua đầu vào bị thiếu. Nếu chủ động chạy lại chúng, cần khôi phục hoặc tạo lại dữ liệu tương ứng trước.

## Dung lượng source và kết quả kiểm tra

`verify:platform:strict` kiểm tra source/build; không đo dung lượng, không xóa cache và không chứng minh mọi export đều có nơi gọi. Bản thân lệnh này sinh lại `dist/`, `.astro/` và một số cache. Sau khi dọn đầu ra build, chạy `pnpm build` trước khi dùng trực tiếp artifact triển khai; `pnpm deploy` đã bao gồm bước build.

Mã ứng dụng trong `src/` nhỏ hơn 1 MiB. Source, seed, tài liệu, script và cấu hình cộng lại khoảng 31 MiB ở lần rà soát này. Dung lượng workspace lớn chủ yếu do thư viện, ảnh/database chạy local và lịch sử Git; không nên xóa các dữ liệu đó chỉ để giảm con số dung lượng. Ảnh đã xóa khỏi working tree vẫn tồn tại trong lịch sử Git để phục hồi.

Phân tích unused cần tính cả script CLI, fixture verifier, `src/live.config.ts` do EmDash nạp, và import động trong kiểm thử chatbot. Không xóa API component/structure được inventory contract bảo vệ hoặc hàm nội bộ vẫn có nơi gọi chỉ vì export của chúng bị đánh dấu unused.
