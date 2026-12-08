import type { SiteLocale } from "./locale";
import { translationHref } from "./url-policy";

export type ServicePageKey =
  | "all"
  | "maintenance"
  | "diagnostics"
  | "overhaul"
  | "bodywork"
  | "electrical"
  | "rescue"
  | "process";

export type ServicePageMode = "archive" | "detail" | "rescue" | "process";

export interface ServicePageRoute {
  key: ServicePageKey;
  slug: string;
  sourceSlug: string;
  title: string;
  mode: ServicePageMode;
}

/**
 * Public service views for the Vinh Quang theme.
 *
 * `sourceSlug` is the real Page used to resolve the public Astro route. The
 * visible service title, summary, image and body come from the matching
 * Services entry, so editors have one canonical source for service content.
 */
export const SERVICE_PAGE_ROUTES: readonly ServicePageRoute[] = [
  {
    key: "all",
    slug: "dich-vu",
    sourceSlug: "dich-vu",
    title: "Tất cả dịch vụ",
    mode: "archive",
  },
  {
    key: "maintenance",
    slug: "dich-vu-bao-duong",
    sourceSlug: "dich-vu-sau-ban-hang",
    title: "Bảo dưỡng định kỳ",
    mode: "detail",
  },
  {
    key: "diagnostics",
    slug: "dich-vu-kiem-tra-chan-doan",
    sourceSlug: "dich-vu",
    title: "Kiểm tra & chẩn đoán kỹ thuật",
    mode: "detail",
  },
  {
    key: "overhaul",
    slug: "dich-vu-sua-chua-dong-co",
    sourceSlug: "dich-vu",
    title: "Sửa chữa cấp trung, đại tu",
    mode: "detail",
  },
  {
    key: "bodywork",
    slug: "dich-vu-than-vo-son",
    sourceSlug: "dich-vu",
    title: "Sửa chữa thân vỏ & sơn xe",
    mode: "detail",
  },
  {
    key: "electrical",
    slug: "dich-vu-dien-dieu-hoa",
    sourceSlug: "dich-vu",
    title: "Điện, điều hòa & hệ thống xe",
    mode: "detail",
  },
  {
    key: "rescue",
    slug: "cuu-ho-giao-thong",
    sourceSlug: "cuu-ho-giao-thong",
    title: "Cứu hộ giao thông",
    mode: "rescue",
  },
  {
    key: "process",
    slug: "quy-trinh-ky-thuat",
    sourceSlug: "quy-trinh-ky-thuat",
    title: "Quy trình kỹ thuật",
    mode: "process",
  },
] as const;

export function getServicePageRoute(slug: string): ServicePageRoute | null {
  return SERVICE_PAGE_ROUTES.find((route) => route.slug === slug) ?? null;
}

export function getServicePageRouteByKey(
  key: ServicePageKey,
): ServicePageRoute {
  const route = SERVICE_PAGE_ROUTES.find((item) => item.key === key);
  if (!route) throw new Error(`Unknown service page key: ${key}`);
  return route;
}

export function servicePageHref(
  key: ServicePageKey,
  locale: SiteLocale,
): string {
  const route = getServicePageRouteByKey(key);
  return translationHref("pages", route.slug, locale);
}
