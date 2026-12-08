export const platformSmokeCases = Object.freeze([
  {
    id: "home",
    path: "/",
    expect: { status: 200, contentTypeIncludes: "text/html" },
  },
  {
    id: "posts-index",
    path: "/posts",
    expect: { status: 200, contentTypeIncludes: "text/html" },
  },
  {
    id: "published-post",
    path: "/posts/7-van-de-thuong-gap-nhat-cua-hop-so-tu-dong",
    fixture: {
      type: "content",
      collection: "posts",
      slug: "7-van-de-thuong-gap-nhat-cua-hop-so-tu-dong",
      status: "published",
    },
    expect: {
      status: 200,
      contentTypeIncludes: "text/html",
      bodyIncludes: ["7 vấn đề thường gặp nhất của hộp số tự động"],
    },
  },
  {
    id: "published-default-page",
    path: "/pages/gioi-thieu",
    fixture: {
      type: "content",
      collection: "pages",
      slug: "gioi-thieu",
      status: "published",
    },
    expect: {
      status: 200,
      contentTypeIncludes: "text/html",
      bodyIncludes: ["Giới thiệu"],
    },
  },
  {
    id: "appointment-page",
    path: "/pages/dat-lich-bao-duong-sua-chua",
    fixture: {
      type: "content",
      collection: "pages",
      slug: "dat-lich-bao-duong-sua-chua",
      status: "published",
    },
    expect: {
      status: 200,
      contentTypeIncludes: "text/html",
      bodyIncludes: ["Đặt lịch bảo dưỡng"],
    },
  },
  {
    id: "category-archive",
    path: "/category/hoi-dap-ky-thuat",
    fixture: {
      type: "taxonomy",
      taxonomy: "category",
      slug: "hoi-dap-ky-thuat",
    },
    expect: { status: 200, contentTypeIncludes: "text/html" },
  },
  {
    id: "tag-archive",
    path: "/tag/hop-so-tu-dong",
    fixture: {
      type: "taxonomy",
      taxonomy: "tag",
      slug: "hop-so-tu-dong",
    },
    expect: { status: 200, contentTypeIncludes: "text/html" },
  },
  {
    id: "missing-post-stays-404",
    path: "/posts/__vinhquang_smoke_missing__",
    expect: { status: 404 },
  },
  {
    id: "missing-taxonomy-stays-404",
    path: "/category/__vinhquang_smoke_missing__",
    expect: { status: 404 },
  },
  {
    id: "search-published-content",
    path: "/search?q=h%E1%BB%99p%20s%E1%BB%91",
    expect: {
      status: 200,
      contentTypeIncludes: "text/html",
      bodyIncludes: ["/posts/7-van-de-thuong-gap-nhat-cua-hop-so-tu-dong"],
    },
  },
  {
    id: "rss-published-only",
    path: "/rss.xml",
    expect: {
      status: 200,
      contentTypeIncludes: "application/rss+xml",
      bodyIncludes: [
        "<rss",
        "/posts/chuong-trinh-khuyen-mai-mua-xuan-2026",
      ],
    },
  },
]);
