import type { Locale } from "@/utils/type";

export const LAST_RESORT_SEO: Record<
	Locale,
	{ title: string; description: string }
> = {
	en: {
		title: "Junior 42 Lausanne - J42L",
		description: "Junior 42 Lausanne",
	},
	fr: {
		title: "Junior 42 Lausanne - J42L",
		description: "Junior 42 Lausanne",
	},
	de: {
		title: "Junior 42 Lausanne - J42L",
		description: "Junior 42 Lausanne",
	},
};

export function normalizePageTitle(
	rawTitle?: string | null
): string | undefined {
	if (!rawTitle) return undefined;
	const cleaned = rawTitle
		.trim()
		.replace(/(?:\s*[-|]\s*J42L)+$/i, "")
		.trim();
	return cleaned.length > 0 ? cleaned : undefined;
}
