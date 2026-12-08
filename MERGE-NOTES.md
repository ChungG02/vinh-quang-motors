### Detail compositions refactor — Merge notes
#### Mục tiêu
• Tách art direction và page-level composition của ba route detail ra khỏi request boundary mà không thay đổi data flow hoặc tạo thêm query/application layer.
• `pages/posts/[slug].astro`, `pages/products/[slug].astro`, `pages/pages/[slug].astro` tiếp tục sở hữu params, query, lỗi 404/500, cache dependency, SEO, URL preparation và `Base.astro`.
• `site/compositions/PostDetail.astro`, `ProductDetail.astro`, `PageDetail.astro` chỉ nhận dữ liệu đã chuẩn bị qua props rồi ghép `components/` + `structure/`.

#### File mới
• `src/site/compositions/PostDetail.astro`
• `src/site/compositions/ProductDetail.astro`
• `src/site/compositions/PageDetail.astro`

#### File được thay thế
• `src/pages/posts/[slug].astro`
• `src/pages/products/[slug].astro`
• `src/pages/pages/[slug].astro`
• `src/site/README.md`
• `docs/architecture/current-architecture.md`
• `docs/decisions/0006-site-is-expected-divergence.md`

#### Ranh giới sau refactor
• Route chuẩn bị sẵn breadcrumb URL, taxonomy links và related Card props; composition không import `@queries/*`, `@layouts/*`, không đọc `Astro.params`, không quản lý `Astro.cache` và không gọi API query của EmDash.
• `layouts/Base.astro` vẫn được route sử dụng trực tiếp; composition không wrap hoặc import layout.
• `HomePage.astro` không đổi tên và không di chuyển trong patch này.
• Archive, taxonomy, search, RSS và 404 không được refactor chỉ để đồng bộ hình thức.

#### Kiểm tra đã chạy trong môi trường tạo patch
• `node scripts/verify-platform-architecture.mjs --strict-imports` → PASS.
• `node scripts/verify-presentation-foundation.mjs` → PASS; kiểm 15 structure primitives và 27 semantic components.
• Frontmatter TypeScript của 6 file Astro mới/thay đổi được parse bằng TypeScript 5.8.3 → PASS.
• Không chạy được `pnpm verify:platform:strict`, `astro check` hoặc `astro build` trong môi trường tạo patch vì container chỉ có Node 22.16.0, không có `pnpm`/dependency cache và không có mạng để tải package. Repository đích yêu cầu Node >=24.18.0 và pnpm 11.9.0.

#### Kiểm tra sau khi merge trên máy phát triển
```powershell
pnpm verify:platform:strict
pnpm dev
```
• Smoke test tối thiểu: một Post detail, một Product detail, một Page Default và một Page Landing; kiểm inline edit, TOC, Comments, Lightbox/Gallery, related cards, 404 và SEO/head không thay đổi.

## Typecheck fix

The composition collection props are normalized at the route boundary. Array-like props therefore use `T[] | undefined`, not `T[] | null`, so Astro destructuring defaults (`= []`) narrow correctly and templates can iterate/pass them without null guards.
