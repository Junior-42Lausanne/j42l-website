import type { MetadataRoute } from "next";
import { getStrapiSitemapData } from "@/utils/fetchStrapiData";
import { ALLOWED_LOCALES, type Locale } from "@/utils/type";
import { getSiteUrl } from "@/utils/utils";

export const revalidate = 3600;

function parseLastModified(rawDate?: string | null): Date {
	if (rawDate) {
		const parsed = new Date(rawDate);
		if (!Number.isNaN(parsed.getTime())) {
			return parsed;
		}
	}
	return new Date();
}

function buildLocalizedUrl(
	siteUrl: string,
	locale: Locale,
	routeKey: string
): string {
	return routeKey ? `${siteUrl}/${locale}/${routeKey}` : `${siteUrl}/${locale}`;
}

function buildFallbackHomeEntries(siteUrl: string): MetadataRoute.Sitemap {
	const languages = Object.fromEntries(
		ALLOWED_LOCALES.map((loc) => [loc, `${siteUrl}/${loc}`])
	);
	const now = new Date();

	return ALLOWED_LOCALES.map((locale) => ({
		url: `${siteUrl}/${locale}`,
		lastModified: now,
		changeFrequency: "monthly",
		priority: 1.0,
		alternates: {
			languages,
		},
	}));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	if (process.env.STAGING === "true") {
		return [];
	}

	const siteUrl = getSiteUrl();

	try {
		const routeGroups = await getStrapiSitemapData();
		const entries: MetadataRoute.Sitemap = [];

		for (const { routeKey, locales } of routeGroups) {
			const publishedLocales = ALLOWED_LOCALES.filter((loc) => loc in locales);
			if (publishedLocales.length === 0) continue;

			const languages = Object.fromEntries(
				publishedLocales.map((loc) => [
					loc,
					buildLocalizedUrl(siteUrl, loc, routeKey),
				])
			);

			const priority =
				routeKey === ""
					? 1.0
					: routeKey.startsWith("services/")
						? 0.8
						: 0.6;

			for (const locale of publishedLocales) {
				entries.push({
					url: buildLocalizedUrl(siteUrl, locale, routeKey),
					lastModified: parseLastModified(locales[locale]),
					changeFrequency: "monthly",
					priority,
					alternates: {
						languages,
					},
				});
			}
		}

		return entries;
	} catch (error) {
		console.warn(
			`[sitemap] Strapi unreachable (${error}); returning fallback home entries.`
		);
		return buildFallbackHomeEntries(siteUrl);
	}
}
