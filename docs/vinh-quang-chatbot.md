# Vận hành chatbot Vinh Quang

Chatbot nằm trong `src/pages/api/chatbot/ask.ts`, shared I/O trong
`src/queries/chatbot/`, giao diện trong `src/site/components/VinhQuangChatbot.astro`.
Không đưa secret vào Git, HTML, URL hoặc báo cáo.

## Điều kiện mở cho khách

- `CHATBOT_ENABLED=true`, key Gemini hợp lệ, binding D1/Vectorize/rate limit.
- Turnstile site key và secret của **cùng widget**, cho hostname trong `EMDASH_SITE_URL`.
- Có dữ liệu chunk và `CHATBOT_ALLOW_PARTIAL_INDEX=true` (mở sớm theo yêu cầu
  ngày 14/12/2026). Nếu tắt cờ này, cả bốn cursor `vi` phải hoàn tất lượt index đầu.
  Có một chunk của bài viết không có nghĩa là bài viết đã index hết.

`GET /api/chatbot/ask` trả `enabled:false` khi thiếu cấu hình hoặc dữ liệu theo
chế độ mở đã chọn. Khi mở sớm, API trả `knowledgeUpdating=true`; giao diện không
hiển thị thông báo cố định theo yêu cầu chủ website. Index tiếp tục độc lập.
Answer Cache được phép hoạt động khi index chưa hoàn chỉnh: khóa gồm đồ thị
nội dung đã xuất bản, toàn bộ fingerprint chunk và mốc 5 phút. Đổi nguồn/chunk
hoặc sang mốc mới thì bỏ kết quả cũ; đang có sync lease thì bỏ qua cache.
Khi tắt partial-index, vẫn áp dụng kiểm tra corpus hoàn chỉnh như trước.
Public POST luôn kiểm Origin, IP rate limit, phiên đã xác minh và daily budget.
Nếu chưa có phiên hợp lệ cho conversation ID, phải xác minh Turnstile trước.
Token review riêng chỉ được gửi qua Authorization; token sync không thay thế token review.

Model mặc định hiện tại là `gemini-3.5-flash`, thinking `low`, đã kiểm tra
generation thật. Các model cũ vẫn trong allowlist để kiểm thử khi cần.

`CHATBOT_SYNC_ENABLED=true` cho phép cron tiếp tục từ cursor đang có: tối đa
hai chunk mỗi 5 phút (tối đa 576 lượt embedding/ngày từ cron). Không reset
index và không tự tăng tốc khi hết quota. Có thể đặt `false` để tạm dừng cron.
Lệnh dưới đây dùng để xem trạng thái hoặc đồng bộ thủ công; không cần chạy
liên tục song song với cron:

```powershell
# CHATBOT_SYNC_TOKEN chỉ đặt trong môi trường tiến trình, không commit.
node scripts/vq-chatbot-sync.mjs
node scripts/vq-chatbot-sync.mjs --run --limit 100
```

HTTP 429 là giới hạn quota/rate; HTTP 400 cần kiểm mã lỗi nhà cung cấp và nội dung
yêu cầu, không mặc định quy cho quota. Cursor giữ vị trí khi lỗi, và tôn trọng
`Retry-After` từ provider (tối thiểu 10 phút, tối đa 24 giờ). Script dừng khi có
lỗi mới hoặc không tiến triển; không tự reset cursor hay embedding lại toàn bộ.

## Khi dịch vụ AI gián đoạn

- Embedding lỗi: tiếp tục tìm bằng FTS/graph và dữ liệu chính thức trong CMS,
  đánh dấu kết quả thiếu một số nguồn; không cache câu trả lời degraded.
- Generation trả 429/5xx hoặc timeout: trả thông báo AI tạm gián đoạn cùng tối đa
  ba liên kết tài liệu đã qua kiểm tra published/revision. `model=source-links`,
  `incomplete=true`, `degraded=true`; đây không phải câu trả lời AI hoàn chỉnh.
- Lỗi key/cấu hình hoặc phản hồi sai schema/citation vẫn thất bại rõ ràng.
  Preview chỉ nhận mã chẩn đoán, không nhận nội dung lỗi thô của provider.
- Lỗi ghi lịch sử không hủy câu trả lời; API trả `saved:false`. Chỉ lưu hội thoại
  trên máy chủ khi tính năng bật và khách đồng ý.

Kiểm tra generation riêng bằng `GEMINI_API_KEY` trong môi trường:

```powershell
node scripts/check-vq-gemini-generation.mjs
```

Đây là một request thật có tiêu thụ quota. HTTP 200 và JSON hợp lệ mới chứng minh
generation chạy tại thời điểm kiểm tra; test mock và build không chứng minh điều đó.

## Kiểm thử và dọn workspace

### Phiên xác minh và lịch sử trên trình duyệt

- Turnstile chỉ dùng để cấp phiên sau Siteverify thành công. Cookie
  `__Host-vq-chat-session` có chữ ký HMAC, gắn với origin và conversation ID,
  `Secure; HttpOnly; SameSite=Strict; Path=/`, không có Max-Age/Expires.
  Server giới hạn phiên tối đa 8 giờ, không gia hạn theo từng câu hỏi.
  Trình duyệt có thể khôi phục session cookie khi bật tính năng phục hồi phiên;
  thời hạn server vẫn được áp dụng.
- GET chỉ trả metadata phiên để UI biết có cần hiện Turnstile; không trả
  chữ ký cookie. Mọi POST đều xác minh chữ ký ở server. New chat tạo UUID mới
  nên cookie của chat trước không thể bỏ qua Turnstile cho chat mới.
- Phiên được cấp ngay sau xác minh, kể cả khi AI hoặc daily budget lỗi;
  thử lại không bắt người dùng xác minh thêm nếu phiên còn hiệu lực.
- Hội thoại public lưu trong `localStorage` (`vq-chat-v1`) độc lập với
  `CHATBOT_SAVE_HISTORY` và checkbox đồng ý lưu trên máy chủ. Giữ toàn bộ
  các lượt đã trả lời, không cắt còn 20 tin nhắn; vẫn ẩn email/VIN/điện thoại
  theo chính sách hiện có. Reload/đóng trình duyệt không chủ động xóa lịch sử.
  New chat xóa nội dung cũ và lưu UUID mới. Preview nội bộ không đọc/ghi lịch sử.
- Lịch sử chỉ nằm trên trình duyệt/thiết bị hiện tại; xóa dữ liệu website,
  chế độ riêng tư hoặc đầy/bị chặn storage có thể làm mất dữ liệu. UI thông báo
  khi không ghi được storage. Không tự bật lưu nội dung trên máy chủ.
- Kiểm thử API dùng HMAC thật: reuse, cookie giả/hết hạn/sai origin/chat khác,
  giữ rate/budget, và lỗi AI sau xác minh. Chromium kiểm tra nhiều câu liên tiếp,
  lỗi/thử lại không reset Turnstile, reload giữ phiên và 26 tin nhắn, phiên mới
  xác minh lại nhưng giữ nội dung, New chat xóa nội dung và xác minh mới.
- Deploy `77a82f52-4956-418c-919f-6dbd5a095c9e`: strict Platform PASS;
  84 nhóm chatbot/API/cache PASS, browser fixture PASS cả bốn viewport.
  Production GET trả `verification:null` cho trình duyệt chưa xác minh;
  POST với cookie giả trả 403, `verificationRequired:true`, không cấp cookie.
  File build/config tự sinh đã dọn sau deploy.

### Giao diện hội thoại gọn hơn

- Nút mở chat dùng nền trắng, biểu tượng AI đỏ thương hiệu, nhãn hai dòng
  `Trợ lý AI / Vinh Quang Auto` và chevron đổi hướng khi mở/đóng. Có trạng thái
  hover/focus và tên truy cập phù hợp; khoảng cách panel được điều chỉnh cho
  chiều cao launcher mới trên desktop/mobile.
- Launcher deploy `cb1097c9-7aa2-46be-9f19-9ce899b453b6`: strict Platform và
  browser fixture bốn viewport PASS. Chromium production xác nhận nhãn `Trợ lý AI`,
  nền trắng, tên truy cập đổi khi mở và panel không chồng launcher trên màn hình
  390 px. Đã dọn artifact build và ảnh kiểm thử sau khi chạy lại bước cleanup.

- Bỏ các đoạn nhắc Gemini, tài liệu đang bổ sung và hướng dẫn lưu lịch sử khỏi
  form. Không thay đổi xử lý dữ liệu, xác minh theo phiên hoặc lưu hội thoại.
- Nút dấu cộng đổi thành nhãn `Chat mới`; giữ tên truy cập cho trình đọc màn hình.
- Thay dòng trạng thái tìm tài liệu bằng bong bóng ba chấm chuyển động trong
  hội thoại; ẩn khi nhận kết quả hoặc lỗi, không lưu indicator vào lịch sử.
  Tắt chuyển động khi trình duyệt yêu cầu reduced motion.
- Lỗi gửi/lưu thực tế vẫn có thông báo; vùng trạng thái rỗng không chiếm chỗ.
  Browser fixture kiểm tra indicator và luồng hồi quy ở bốn viewport; CSS fixture
  xử lý `:global()` của Astro để ảnh kiểm thử phản ánh đúng kiểu bong bóng tin nhắn.
- Deploy `44a4b25e-2e4b-4da7-a2df-c3b99e331b47`: strict Platform và build cuối
  PASS; browser fixture PASS 320/390/768/1440 px. Chromium trên production xác nhận
  nhãn mới, không còn các đoạn chữ yêu cầu bỏ, CSS animation đã tải và panel vừa
  màn hình 390 px. Đã dọn ảnh kiểm thử và artifact build.

```powershell
pnpm verify:chatbot
pnpm verify:chatbot:browser
pnpm verify:platform:strict
```

Browser test dùng Chromium từ công cụ có sẵn trong `.cache/vq-browser`, script/CSS
widget thật và API/Turnstile giả lập tại localhost. Bao phủ 320/390/768/1440 px,
token review hết hạn, gửi, lỗi/thử lại, thông báo gián đoạn, hội thoại mới,
Escape/focus và render text an toàn. Không gọi Gemini, ghi dữ liệu production,
hoặc tạo screenshot/profile cố định. Đây không phải nghiệm thu Turnstile thật.

Giữ các script kiểm thử/vận hành. Dọn file tạm do đợt sửa tạo ra; không xóa D1/R2
local, `.wrangler/` hoặc công cụ kiểm thử có sẵn. Xem `workspace-hygiene.md`.

## Bằng chứng triển khai ngày 11/12/2026

- Worker version: `ea25675d-e790-4201-997e-f2928fcdcfc4`.
- `verify:platform:strict` PASS; typecheck 141 file, 0 lỗi; 80 nhóm kiểm thử
  chatbot/API/cache PASS. Browser fixture đã PASS bốn kích thước màn hình.
- Phép thử câu hỏi bảo hành qua pipeline source với D1 và Vectorize thật:
  embedding HTTP 200, generation HTTP 200, 20 kết quả vector, hai truy vấn
  graph thành công; câu trả lời có hai nguồn HTTP 200, `degraded=false`,
  `incomplete=false`. D1 chỉ đọc, không lưu hội thoại của phép thử.
- Request cấu hình dùng `gemini-3.5-flash`; provider báo phiên bản trả lời
  `gemini-3.6-flash`. Log giữ nguyên phiên bản do provider trả về.
- Trang chủ/file JS đã deploy trả HTTP 200; POST thiếu Turnstile bị chặn 403.
  Public widget tiếp tục chờ lượt indexing đầu của Posts hoàn tất. Chưa có
  nghiệm thu hội thoại từ trình duyệt public qua Turnstile thật.
- Cron production lúc 21:35 ngày 11/12/2026 (UTC+7) index thêm hai chunk;
  tất cả cursor có `last_error=null`. Posts tăng từ 614 lên 616 bài có chunk,
  tổng index tăng từ 1.392 lên 1.394 chunk. Bài đang xử lý còn
  `chunk_offset=1`; 616 không phải số bài đã index trọn vẹn.
- Coverage tại thời điểm này: Pages 15/15, Products 69/69, Services 8/8,
  Posts 616/2.808. Cron tiếp tục hai chunk mỗi 5 phút khi provider cho phép;
  chưa thể chốt thời gian hoàn tất do độ dài bài và quota thực tế.
- HTTP 400 trước đó không tái hiện ở lượt cron trên. Cùng chunk cũng embed
  thành công từ máy local. Chưa xác định nguyên nhân gốc; chẩn đoán mới chỉ
  lưu mã lỗi cho phép, không lưu thông báo thô có thể chứa nội dung hoặc key.

## Mở công khai khi indexing tiếp tục — 14/12/2026

- Theo yêu cầu review, bật `CHATBOT_ALLOW_PARTIAL_INDEX=true`; deploy Worker
  version `f1bdda22-1cf6-4667-8ed0-b7f0354d175c`. Không reset hoặc dừng indexing.
- API công khai trả HTTP 200, `enabled=true`, `knowledgeUpdating=true`.
  Chromium xác nhận nút chat/panel và thông báo tài liệu đang bổ sung hiển thị.
- `verify:platform:strict` PASS; 81 nhóm kiểm thử chatbot/API/cache PASS;
  browser fixture PASS ở 320/390/768/1440 px. Chế độ partial vẫn chặn dữ liệu
  rỗng, Turnstile không hợp lệ và daily budget đã hết.
- Pipeline source chạy từ máy local với CMS D1/Vectorize và Gemini thật trả
  embedding/generation HTTP 200 cho câu hỏi bảo hành, hai nguồn trích dẫn,
  `degraded=false`, `incomplete=false`. Đây không phải bằng chứng POST từ
  Worker: trình duyệt tự động còn chờ thao tác xác minh Turnstile và chưa gửi câu hỏi.

## Sửa lỗi Gemini trên Worker — 14/12/2026

- Hai lượt public lúc 03:20:50 và 03:20:57 UTC ghi nhận
  `HTTP_400_LOCATION_NOT_SUPPORTED` trong `chatbot_model_usage`. Tail Worker
  xác nhận embedding cũng lỗi `LOCATION_NOT_SUPPORTED`. Đây là lỗi vùng thực thi
  của yêu cầu đến Gemini, không phải Turnstile hay thiếu dữ liệu indexing.
- Cấu hình `placement.region = "aws:ap-southeast-1"` để các HTTP handler chạy
  gần Singapore. [Cloudflare Placement](https://developers.cloudflare.com/workers/configuration/placement/)
  định vị Worker gần vùng được chọn; Singapore và Việt Nam nằm trong
  [danh sách Gemini hỗ trợ](https://aistudio.google.com/docs/available-regions).
  Đây là placement hint, không phải cam kết cố định trung tâm dữ liệu.
- Placement không định vị cron. Cron giữ cursor/backoff khi provider từ chối;
  runner indexing local có thể tiếp tục với cùng lease và dữ liệu đã index.
- Lỗi public vẫn trả thông báo chung; log server và usage giữ mã nguyên nhân
  đã phân loại, không lưu thông báo thô từ provider. Kiểm thử API xác nhận mã
  lỗi có trong log nhưng không lộ ra response public, và không log nội dung lạ.
- Đã deploy version `d4c3dacf-7836-4840-b7d3-1155f7228b2c`. Cloudflare API
  xác nhận placement `targeted`, region `aws:ap-southeast-1`.
- Lượt public sau sửa lúc 03:23:41 UTC (10:23:41 Việt Nam) ghi nhận
  `status=success`, `finish_reason=STOP`, model `gemini-3.6-flash`, thời gian
  generation 3.173 ms, một nguồn. Người dùng xác nhận đã thấy câu trả lời
  trên chatbot sau Turnstile thật. GET cấu hình 200; POST thiếu Turnstile 403.
- `verify:platform:strict` và 81 nhóm chatbot/API/cache PASS. Đã dọn `dist/`,
  `.astro/`, config deploy sinh tự động và screenshot kiểm thử; giữ source,
  công cụ browser và dữ liệu local. Không reset cursor indexing.

## Câu hỏi phổ biến, bong bóng và lưu D1 (14/12/2026)

- Đã bật `CHATBOT_SAVE_HISTORY=true`. Mọi lượt chat công khai hợp lệ qua các
  bước xác minh và hạn mức đều tự động ghi D1, không phụ thuộc `consent` từ
  client. Ghi cả lượt trả lời lỗi sau khi bắt đầu xử lý. Preview nội bộ không
  ghi lịch sử. Không nhập lại lịch sử cũ từ browser. Retention D1 30 ngày.
- Lịch sử localStorage hoạt động độc lập với D1 và với indexing.
  Chat mới xóa lịch sử hiển thị tại trình duyệt; không phải thao tác xóa D1.
- GET config trả tối đa 4 câu hỏi phổ biến từ tối đa 10.000 lượt đã trả lời gần
  nhất trong 30 ngày, mỗi hội thoại chỉ tính một phiếu cho mỗi câu hỏi.
  Chỉ trả văn bản cố định thuộc danh mục FAQ công khai khớp chính xác sau chuẩn hóa;
  không xuất nguyên văn câu hỏi cá nhân. Không tính lỗi, incomplete hoặc preview.
  Chưa có dữ liệu thì ẩn gợi ý, không giả lập số lượt hỏi.
- Chờ trả lời hiển thị ba chấm xám nhấp nhô lệch nhịp kiểu Messenger; ẩn khi
  trả lời/lỗi. Ở chế độ giảm chuyển động, dùng opacity luân phiên không dịch
  chuyển. Ngoại lệ CSS cụ thể tránh quy tắc giảm chuyển động tắt trạng thái
  chờ hoàn toàn. Chromium đo transform/opacity ở hai thời điểm.
- KV cache là cache câu trả lời FAQ công khai độc lập, không phải bản sao dùng
  chung của lịch sử hội thoại. Câu hỏi nối tiếp, dữ liệu riêng, câu trả lời thiếu
  nguồn/degraded/incomplete vẫn bỏ qua. Phiên/Turnstile/rate-limit/budget kiểm
  tra trước cache. Câu hỏi về dịch vụ và bảo hành từ giao diện cũ đã thêm vào
  danh mục câu hỏi đủ điều kiện; điều kiện chất lượng câu trả lời giữ nguyên.

- Release: `41e6d47d-60e0-4b78-b7bb-40f1809c65af`.
- Xác minh: strict release gate PASS; 86 nhóm chatbot/API/cache PASS;
  Chromium 320/390/768/1440 PASS, gồm đo chuyển động và lưu lựa chọn consent.
  Probe D1 thật ghi/hoàn tất hội thoại + xếp hạng PASS, đã xóa bản ghi thử.
  Thời điểm kiểm tra D1 chưa có hội thoại khách đã lưu; không seed câu hỏi giả.
  Snapshot partial đã chạy trên D1 thật, trả bypass khi có sync lease đang chạy.

### Sửa tự động lưu và ba chấm chờ

Theo yêu cầu tiếp theo của chủ website: bỏ checkbox lưu, bỏ trường consent
khỏi request/localStorage; client cũ gửi consent=false vẫn được lưu. Giữ
các bước bảo vệ trước lưu và cảnh báo khi D1 thực sự ghi lỗi. Không hứa lưu
khi D1 lỗi; vẫn trả câu trả lời nếu model đã hoàn thành.

Kiểm thử bản tự động lưu: 87 nhóm chatbot/API/cache PASS; release gate strict
PASS; Chromium bốn viewport PASS, có trường hợp prefers-reduced-motion.

Deploy `2a6833a9-1fee-4263-830e-89be2f0a07a7`: kiểm tra live config lưu D1
bật, không checkbox; CSS đã biên dịch có chuyển động ở chế độ thường và
opacity luân phiên ở reduced-motion. Không giả lập lượt chat vào D1 production.

### Turnstile gọn ngay khi xác thực thành công (15/12/2026)

Callback thành công ẩn khung ngay, giữ token để server xác minh ở lượt gửi
đầu. Không tạo phiên tin cậy chỉ từ callback browser. Hết hạn/lỗi/timeout
hiện lại khung; reset sau lỗi mạng cũng hiện lại. Phiên đã xác minh trên
server vẫn giữ cơ chế cũ, Chat mới vẫn yêu cầu xác minh.

Deploy `1044086b-84bd-4927-8188-700778410ce0`: strict release gate và browser
4 viewport PASS. Kiểm tra assets/config production với callback Turnstile giả
lập: ẩn trước nhập câu hỏi, chưa POST, hiện lại khi hết hạn và ẩn khi thành công.

### Giữ trạng thái xác thực thành công 5 giây

Theo yêu cầu tiếp theo: callback thành công giữ khung hiển thị 5 giây rồi ẩn.
Timer bị hủy khi hết hạn, lỗi, reset hoặc Chat mới. Nếu gửi câu hỏi ngay,
phiên server được chấp nhận vẫn giữ phần thời gian hiển thị còn lại.
Browser kiểm tra còn hiện trước 5 giây, ẩn sau 5 giây, lỗi hủy timer cũ.

Deploy `d6ddbe0f-e795-48d8-9cff-3a1f0efd2f62`: strict gate PASS, browser bốn
viewport PASS; delay đo trên assets production với callback giả lập >=5 giây.
