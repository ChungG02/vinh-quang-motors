/**
 * Resolve an EmDash media-like value to a URL usable by presentation.
 *
 * Compatibility boundary: `/_emdash/api/media/file/` is EmDash-specific knowledge.
 * Keep this route isolated here and re-verify it whenever the EmDash Compatibility Set changes.
 * The helper stays pure: no query and no Astro dependency. When `origin` is omitted,
 * internal media references remain relative so components can render them.
 */
export function resolveMediaUrl(
	image: unknown,
	origin = "",
): string | undefined {
	if (!image || typeof image !== "object") return undefined;

	const value = image as Record<string, unknown>;

	if (typeof value.src === "string" && value.src) {
		if (value.src.startsWith("http")) return value.src;
		return origin ? `${origin}${value.src}` : value.src;
	}

	const meta = value.meta as Record<string, unknown> | undefined;
	const storageKey =
		(typeof meta?.storageKey === "string" ? meta.storageKey : undefined) ??
		(typeof value.id === "string" ? value.id : undefined);

	if (!storageKey) return undefined;

	const path = `/_emdash/api/media/file/${storageKey}`;
	return origin ? `${origin}${path}` : path;
}
