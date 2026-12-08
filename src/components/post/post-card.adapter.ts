import type {
	ContentBylineCredit,
	MediaValue,
	PortableTextBlock,
} from "emdash";
import type { TermListItem } from "@components/content";
import type {
	PostCardAuthor,
	PostCardDataProps,
} from "./post-card";
import { getReadingTime } from "./reading-time";

export interface PostCardSource {
	data: {
		title: string;
		excerpt?: string | null;
		featured_image?: MediaValue | string | null;
		publishedAt?: Date | null;
		legacy_published_at?: string | null;
		content?: PortableTextBlock[] | null;
		bylines?: ContentBylineCredit[] | null;
	};
}

export interface PostCardAdapterOptions {
	href: string;
	categories?: readonly TermListItem[];
	tags?: readonly TermListItem[];
	formatDate: (date: Date | null | undefined) => string;
}

/**
 * Pure adapter from the EmDash Post shape to the PostCard presentation contract.
 * Query, request, cache and URL policy remain caller-owned.
 */
export function toPostCardProps(
	post: PostCardSource,
	{
		href,
		categories = [],
		tags = [],
		formatDate,
	}: PostCardAdapterOptions,
): PostCardDataProps {
	const date = resolvePostPublishedAt(post.data);
	const label = formatDate(date);
	const authors: PostCardAuthor[] = (post.data.bylines ?? []).map((credit) => ({
		displayName: credit.byline.displayName,
		avatarMediaId: credit.byline.avatarMediaId,
		roleLabel: credit.roleLabel,
	}));

	return {
		title: post.data.title,
		href,
		excerpt: post.data.excerpt,
		featuredImage: post.data.featured_image,
		published:
			date && label
				? {
						label,
						datetime: date.toISOString(),
					}
				: undefined,
		readingTime: getReadingTime(post.data.content),
		categories,
		tags,
		authors,
	};
}

/** Prefer the canonical EmDash publication timestamp; use legacy data only as a migration fallback. */
export function resolvePostPublishedAt(data: {
	publishedAt?: Date | null;
	legacy_published_at?: string | null;
}): Date | null | undefined {
	if (data.publishedAt instanceof Date && !Number.isNaN(data.publishedAt.getTime())) {
		return data.publishedAt;
	}
	if (data.legacy_published_at) {
		const normalized = data.legacy_published_at.replace(" ", "T");
		const parsed = new Date(`${normalized}+07:00`);
		if (!Number.isNaN(parsed.getTime())) return parsed;
	}
	return data.publishedAt;
}
