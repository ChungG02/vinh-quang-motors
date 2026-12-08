import { i18n } from "astro:config/client";

/**
 * Locale contract của Platform.
 *
 * `astro.config.mjs` là nguồn sự thật cho locale đang bật của từng site.
 * File này chỉ ánh xạ locale được Platform hỗ trợ sang Intl/RSS metadata và
 * cung cấp các helper runtime dùng chung. Public routes luôn resolve locale từ
 * `Astro.currentLocale`; presentation không tự suy locale từ pathname.
 */

export const SUPPORTED_SITE_LOCALES = ["vi", "en", "zh"] as const;
export type SiteLocale = (typeof SUPPORTED_SITE_LOCALES)[number];

interface LocaleConfig {
	intl: string;
	rssLanguage: string;
}

const LOCALE_CONFIG: Record<SiteLocale, LocaleConfig> = {
	vi: { intl: "vi-VN", rssLanguage: "vi-vn" },
	en: { intl: "en-US", rssLanguage: "en-us" },
	zh: { intl: "zh-CN", rssLanguage: "zh-cn" },
};

export function isSiteLocale(value: unknown): value is SiteLocale {
	return (
		typeof value === "string" &&
		(SUPPORTED_SITE_LOCALES as readonly string[]).includes(value)
	);
}

const configuredLocales = (i18n?.locales ?? []).flatMap((locale) => {
	if (typeof locale === "string") return [locale];
	return locale.codes ?? [];
});

const unsupportedLocales = configuredLocales.filter(
	(locale) => !isSiteLocale(locale),
);

if (unsupportedLocales.length > 0) {
	throw new Error(
		`Unsupported IntelCloud locale(s): ${unsupportedLocales.join(", ")}. ` +
			`Add locale metadata and Platform messages before enabling them.`,
	);
}

const enabledLocales = configuredLocales.filter(isSiteLocale);

/** Locale đang bật cho site; lấy trực tiếp từ Astro i18n config. */
export const SITE_LOCALES: readonly SiteLocale[] =
	enabledLocales.length > 0 ? enabledLocales : ["vi"];

/** Default locale đang bật cho site. */
export const DEFAULT_SITE_LOCALE: SiteLocale =
	isSiteLocale(i18n?.defaultLocale) && SITE_LOCALES.includes(i18n.defaultLocale)
		? i18n.defaultLocale
		: SITE_LOCALES[0];

/**
 * Compatibility exports cho code cũ trong quá trình chuyển đổi.
 * Code request-aware mới nên dùng `resolveSiteLocale(Astro.currentLocale)`.
 */
export const SITE_LANG = DEFAULT_SITE_LOCALE;

/** Múi giờ hiển thị chung của site. Worker chạy theo UTC. */
export const SITE_TIME_ZONE = "Asia/Ho_Chi_Minh";

export type DateStyle = "long" | "short" | "iso";

const DATE_FORMATS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
	long: { day: "numeric", month: "long", year: "numeric" },
	short: { day: "2-digit", month: "2-digit", year: "numeric" },
	iso: { day: "2-digit", month: "2-digit", year: "numeric" },
};

export function resolveSiteLocale(
	locale: string | null | undefined,
): SiteLocale {
	return isSiteLocale(locale) && SITE_LOCALES.includes(locale)
		? locale
		: DEFAULT_SITE_LOCALE;
}

export function getIntlLocale(locale: SiteLocale): string {
	return LOCALE_CONFIG[locale].intl;
}

export function getRssLanguage(locale: SiteLocale): string {
	return LOCALE_CONFIG[locale].rssLanguage;
}

/** Compatibility export cho RSS mặc định. */
export const RSS_LANGUAGE = getRssLanguage(DEFAULT_SITE_LOCALE);

/** Compatibility export cho Intl locale mặc định. */
export const SITE_LOCALE = getIntlLocale(DEFAULT_SITE_LOCALE);

/** Định dạng ngày theo locale request và múi giờ của site. */
export function formatDate(
	date: Date | null | undefined,
	style: DateStyle = "long",
	locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
	if (!date) return "";
	if (style === "iso") {
		const parts = new Intl.DateTimeFormat("en-CA", {
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			timeZone: SITE_TIME_ZONE,
		}).formatToParts(date);
		const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
		return `${values.year}-${values.month}-${values.day}`;
	}

	return date.toLocaleDateString(getIntlLocale(locale), {
		...DATE_FORMATS[style],
		timeZone: SITE_TIME_ZONE,
	});
}

/** Tạo formatter giữ locale để truyền xuống adapter/presentation. */
export function createDateFormatter(
	locale: SiteLocale,
	style: DateStyle = "long",
) {
	return (date: Date | null | undefined) => formatDate(date, style, locale);
}
