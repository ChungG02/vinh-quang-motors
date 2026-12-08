import type { PortableTextBlock } from "emdash";
import type {
	LocaleLinkData,
	NavigationItemData,
} from "@components/navigation";

export interface SiteShellIdentity {
	siteTitle: string;
	siteTagline: string;
	siteLogo: {
		url?: string;
		alt?: string;
	} | null;
}

export interface SiteShellContact {
	address?: string | null;
	phone?: string | null;
	telHref?: string | null;
	landline?: string | null;
	landlineHref?: string | null;
	email?: string | null;
	mapHref?: string | null;
	mapEmbedHref?: string | null;
	foundedYear?: string | null;
	note?: string | null;
}

export interface SiteShellAction {
	label: string;
	href: string;
}

export interface SiteHeaderLabels {
	home: string;
	openMenu: string;
	primaryNavigation: string;
	searchPlaceholder: string;
	languageNavigation: string;
}

export interface SiteFooterLabels {
	home: string;
	footerNavigation: string;
	languageNavigation: string;
}

export interface LocalizedContentWidgetData {
	id: string;
	type: "content";
	title: string;
	content: PortableTextBlock[];
}

export interface LocalizedMenuWidgetData {
	id: string;
	type: "menu";
	title: string;
	items: NavigationItemData[];
}

/** Presentation-ready widget data; Base owns query/fallback policy. */
export type LocalizedWidgetData =
	| LocalizedContentWidgetData
	| LocalizedMenuWidgetData;

export interface SiteHeaderProps {
	identity: SiteShellIdentity;
	contact?: SiteShellContact | null;
	primaryAction?: SiteShellAction | null;
	items?: NavigationItemData[] | null;
	currentPath?: string;
	isLoggedIn?: boolean;
	homeHref: string;
	labels: SiteHeaderLabels;
	searchRouteMap: Record<string, string>;
	localeLinks?: readonly LocaleLinkData[] | null;
	menuAvailable?: boolean;
}

export interface SiteFooterProps {
	identity: SiteShellIdentity;
	contact?: SiteShellContact | null;
	primaryAction?: SiteShellAction | null;
	aboutAction?: SiteShellAction | null;
	brandSummary?: string | null;
	serviceItems?: NavigationItemData[] | null;
	exploreItems?: NavigationItemData[] | null;
	partnerNames?: readonly string[] | null;
	widgets?: readonly LocalizedWidgetData[] | null;
	currentPath?: string;
	homeHref: string;
	labels: SiteFooterLabels;
	localeLinks?: readonly LocaleLinkData[] | null;
	menuAvailable?: boolean;
}
