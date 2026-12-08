import qs from 'qs';
import { ALLOWED_LOCALES, type Locale } from '@/utils/type';
import { LAST_RESORT_SEO, normalizePageTitle } from '@/utils/seo';

export { LAST_RESORT_SEO, normalizePageTitle };

export const DEFAULT_REVALIDATE_SECONDS = 3600;

export function getStrapiApiBaseUrl(): string {
	return (
		process.env.STRAPI_API_URL?.trim() ||
		process.env.NEXT_PUBLIC_STRAPI_URL?.trim() ||
		"http://localhost:1337"
	).replace(/\/+$/, "");
}

export function getRevalidateSeconds(): number {
	const raw = Number(process.env.STRAPI_REVALIDATE_SECONDS);
	return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_REVALIDATE_SECONDS;
}

function getStrapiFetchOptions(): RequestInit & {
	next: { revalidate: number };
} {
	const headers: Record<string, string> = {};
	const token = process.env.STRAPI_API_TOKEN?.trim();
	if (token) {
		headers["Authorization"] = `Bearer ${token}`;
	}
	return {
		headers,
		next: { revalidate: getRevalidateSeconds() },
	};
}

const SLUG_SEGMENT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const PAGE_BLOCKS_POPULATE = {
	"layout.hero": {
		populate: "*",
	},
	"layout.text-section": {
		populate: "*",
	},
	"layout.text-section-with-title": {
		populate: "*",
	},
	"layout.member-section": {
		populate: {
			title: true,
			members: {
				populate: {
					photo: true,
					social: {
						populate: "*",
					},
				},
			},
		},
	},
	"layout.footer-cta": {
		populate: "*",
	},
	"layout.card-section": {
		populate: {
			title: true,
			cards: {
				populate: {
					button: true,
					backgroundImage: {
						fields: ["url", "alternativeText", "width", "height"],
					},
				},
			},
		},
	},
	"layout.contact-section": {
		populate: "*",
	},
	"layout.services": {
		populate: {
			servicesTitle: true,
			servicesAccordions: {
				populate: {
					image: true,
					triggerbg: true,
					ctaButton: true,
				},
			},
		},
	},
	"layout.legal-section": {
		populate: "*",
	},
	"layout.testimonial-section": {
		populate: "*",
	},
	"layout.partner-carousel-section": {
		populate: {
			sectionTitle: true,
			partners: {
				populate: "*",
			},
		},
	},
	"layout.anchor-tag": {
		populate: "*",
	},
} as const;

function buildPageRouteFilters(segments: string[]) {
	if (
		segments.length === 0 ||
		!segments.every((segment) => SLUG_SEGMENT_REGEX.test(segment))
	) {
		return null;
	}

	const menu = segments.length === 1 ? null : segments.slice(0, -1).join("/");
	const pageSlug = segments[segments.length - 1];

	if (menu === null) {
		return {
			slug: { $eq: pageSlug },
			$or: [{ menu: { $null: true } }, { menu: { $eq: "" } }],
		};
	}

	return {
		menu: { $eq: menu },
		slug: { $eq: pageSlug },
	};
}

export function getHomeBlocksQuery(locale: Locale): string {
	return qs.stringify(
		{
			locale,
			populate: {
				blocks: {
					on: PAGE_BLOCKS_POPULATE,
				},
			},
		},
		{ encodeValuesOnly: true }
	);
}

/*
* Strapi API call to get Page Data
* param1: url to call, this corresponds to Strapi endpoint url. Eg: "/api/accueil"
* param2: the query converted by qs
*/
export async function getStrapiData(path: string, query: string) {
	const url = new URL(path, getStrapiApiBaseUrl());
	url.search = query;
	const response = await fetch(url.href, getStrapiFetchOptions());
	if (response.status == 404) {
		console.error("Ressources not found");
		return { type: "NOT_FOUND" as const };
	}
	if (!response.ok) {
		throw new Error(`STRAPI_ERROR_${response.status}`);
	}
	const data = await response.json();

	return { type: "OK" as const, data };
}

/*
* Strapi API call to resolve a subpage from the Page Collection Type (/api/pages)
*/
export async function getStrapiPageBySlug(segments: string[], locale: Locale) {
	const filters = buildPageRouteFilters(segments);

	if (!filters) {
		return { type: "NOT_FOUND" as const };
	}

	const query = qs.stringify(
		{
			locale,
			filters,
			populate: {
				blocks: {
					on: PAGE_BLOCKS_POPULATE,
				},
			},
			pagination: {
				pageSize: 1,
			},
		},
		{ encodeValuesOnly: true }
	);

	const result = await getStrapiData("/api/pages", query);
	if (result.type === "NOT_FOUND") {
		return { type: "NOT_FOUND" as const };
	}

	const page = result.data?.data?.[0];
	if (!page) {
		return { type: "NOT_FOUND" as const };
	}

	return { type: "OK" as const, data: page };
}

type StrapiPageSlugEntry = {
	menu?: string | null;
	slug?: string | null;
	updatedAt?: string | null;
};

export type SitemapRouteGroup = {
	routeKey: string;
	locales: Partial<Record<Locale, string | null>>;
};

/*
* Build-time helper for app/[lang]/page.tsx generateStaticParams.
* Returns published home locales, or [] if Strapi is unreachable during a cold Docker build.
*/
export async function getPublishedHomeLocales(): Promise<{ lang: Locale }[]> {
	try {
		const checks = await Promise.all(
			ALLOWED_LOCALES.map(async (locale) => {
				const result = await getStrapiData(
					"/api/accueil",
					getHomeBlocksQuery(locale)
				);
				if (result.type === "NOT_FOUND") {
					return null;
				}
				const blocks = result.data?.data?.blocks;
				return Array.isArray(blocks) && blocks.length > 0
					? { lang: locale }
					: null;
			})
		);

		return checks.filter((item): item is { lang: Locale } => item !== null);
	} catch (error) {
		console.warn(
			`[generateStaticParams] Strapi unreachable at build time for /api/accueil (${error}); home pages will generate via ISR on first request.`
		);
		return [];
	}
}

/*
* Build-time helper for app/[lang]/[...slug]/page.tsx generateStaticParams.
* Paginates published Page entries across all locales, or returns [] if Strapi is unreachable.
*/
export async function getAllPublishedPageSlugs(): Promise<
	{ lang: Locale; slug: string[] }[]
> {
	const baseUrl = getStrapiApiBaseUrl();
	const fetchOptions = getStrapiFetchOptions();
	const seen = new Set<string>();
	const params: { lang: Locale; slug: string[] }[] = [];

	try {
		const localeResults = await Promise.all(
			ALLOWED_LOCALES.map(async (locale) => {
				const entries: StrapiPageSlugEntry[] = [];
				let page = 1;
				let pageCount = 1;

				do {
					const url = new URL("/api/pages", baseUrl);
					url.search = qs.stringify(
						{
							locale,
							fields: ["menu", "slug"],
							pagination: {
								page,
								pageSize: 100,
							},
						},
						{ encodeValuesOnly: true }
					);

					const response = await fetch(url.href, fetchOptions);
					if (!response.ok) {
						throw new Error(`STRAPI_PAGES_HTTP_${response.status}`);
					}

					const json = await response.json();
					if (Array.isArray(json?.data)) {
						entries.push(...json.data);
					}
					pageCount = json?.meta?.pagination?.pageCount ?? 1;
					page += 1;
				} while (page <= pageCount);

				return { locale, entries };
			})
		);

		for (const { locale, entries } of localeResults) {
			for (const entry of entries) {
				const rawSlug = entry?.slug?.trim();
				if (!rawSlug) continue;

				const rawMenu = entry?.menu?.trim();
				const segments = rawMenu
					? [...rawMenu.split("/").filter(Boolean), rawSlug]
					: [rawSlug];

				if (
					segments.length === 0 ||
					!segments.every((seg) => SLUG_SEGMENT_REGEX.test(seg))
				) {
					continue;
				}

				const key = `${locale}:${segments.join("/")}`;
				if (!seen.has(key)) {
					seen.add(key);
					params.push({ lang: locale, slug: segments });
				}
			}
		}

		return params;
	} catch (error) {
		console.warn(
			`[generateStaticParams] Strapi unreachable at build time for /api/pages (${error}); subpages will generate via ISR on first request.`
		);
		return [];
	}
}

/*
* Strapi API helper for app/sitemap.ts.
* Collects published Home (/api/accueil) and subpage (/api/pages) routes across all locales
* together with per-locale updatedAt timestamps for localized hreflang sitemap entries.
*/
export async function getStrapiSitemapData(): Promise<SitemapRouteGroup[]> {
	const baseUrl = getStrapiApiBaseUrl();
	const fetchOptions = getStrapiFetchOptions();
	const routeMap = new Map<string, Partial<Record<Locale, string | null>>>();

	const recordLocaleRoute = (
		routeKey: string,
		locale: Locale,
		updatedAt?: string | null
	) => {
		const existing = routeMap.get(routeKey) ?? {};
		const prevDate = existing[locale];
		if (
			!(locale in existing) ||
			(updatedAt && (!prevDate || updatedAt > prevDate))
		) {
			existing[locale] = updatedAt ?? null;
		}
		routeMap.set(routeKey, existing);
	};

	const localeSnapshots = await Promise.all(
		ALLOWED_LOCALES.map(async (locale) => {
			const homeUrl = new URL("/api/accueil", baseUrl);
			homeUrl.search = qs.stringify(
				{
					locale,
					fields: ["updatedAt"],
				},
				{ encodeValuesOnly: true }
			);

			const homeResponse = await fetch(homeUrl.href, fetchOptions);
			let homeUpdatedAt: string | null | undefined = undefined;
			if (homeResponse.status !== 404) {
				if (!homeResponse.ok) {
					throw new Error(`STRAPI_ACCUEIL_SITEMAP_HTTP_${homeResponse.status}`);
				}
				const homeJson = await homeResponse.json();
				if (homeJson?.data) {
					homeUpdatedAt = homeJson.data.updatedAt ?? null;
				}
			}

			const entries: StrapiPageSlugEntry[] = [];
			let page = 1;
			let pageCount = 1;

			do {
				const pagesUrl = new URL("/api/pages", baseUrl);
				pagesUrl.search = qs.stringify(
					{
						locale,
						fields: ["menu", "slug", "updatedAt"],
						pagination: {
							page,
							pageSize: 100,
						},
					},
					{ encodeValuesOnly: true }
				);

				const pagesResponse = await fetch(pagesUrl.href, fetchOptions);
				if (!pagesResponse.ok) {
					throw new Error(`STRAPI_PAGES_SITEMAP_HTTP_${pagesResponse.status}`);
				}

				const pagesJson = await pagesResponse.json();
				if (Array.isArray(pagesJson?.data)) {
					entries.push(...pagesJson.data);
				}
				pageCount = pagesJson?.meta?.pagination?.pageCount ?? 1;
				page += 1;
			} while (page <= pageCount);

			return { locale, homeUpdatedAt, entries };
		})
	);

	for (const { locale, homeUpdatedAt, entries } of localeSnapshots) {
		if (homeUpdatedAt !== undefined) {
			recordLocaleRoute("", locale, homeUpdatedAt);
		}

		for (const entry of entries) {
			const rawSlug = entry?.slug?.trim();
			if (!rawSlug) continue;

			const rawMenu = entry?.menu?.trim();
			const segments = rawMenu
				? [...rawMenu.split("/").filter(Boolean), rawSlug]
				: [rawSlug];

			if (
				segments.length === 0 ||
				!segments.every((seg) => SLUG_SEGMENT_REGEX.test(seg))
			) {
				continue;
			}

			recordLocaleRoute(segments.join("/"), locale, entry?.updatedAt ?? null);
		}
	}

	return Array.from(routeMap.entries())
		.sort(([a], [b]) => {
			if (a === "") return -1;
			if (b === "") return 1;
			return a.localeCompare(b);
		})
		.map(([routeKey, locales]) => ({ routeKey, locales }));
}

/*
* Strapi API call for Global
*/
export async function getStrapiGlobalData(locale: Locale) {
	const url = new URL("/api/global", getStrapiApiBaseUrl());
	url.search = qs.stringify({
		locale: locale,
		populate: {
			global: {
				on: {
					'layout.nav-bar': {
						populate: {
							'logo': {
								populate: "*",
							},
							'cta': {
								populate: "*",
							},
							'social': {
								populate: "*",
							}
						},
					},
					'layout.footer': {
						populate: {
							'logo': {
								populate: "*",
							},
							'generalNavigation': {
								populate: "*",
							},
							'serviceNavigation': {
								populate: "*",
							},
							'externalNavigation': {
								populate: "*",
							},
							'social': {
								populate: "*",
							},
							'cta': {
								populate: "*",
							},
							'legalNavigation': {
								populate: "*",
							}
						},
					},
				},
			},
		},
	});
	const response = await fetch(url.href, getStrapiFetchOptions());
	if (!response.ok) {
		throw new Error(`STRAPI_GLOBAL_ERROR_${response.status}`);
	}
	const data = await response.json();

	return data;
}

/*
* Strapi API call for NavBar Menu
*/
export async function getStrapiNavBarMenuData(locale: Locale) {
	const url = new URL("/api/navbar-menu", getStrapiApiBaseUrl());
	url.search = qs.stringify({
		locale: locale,
		populate: {
			menu: {
				on: {
					"composants.dropdown-link": {
						populate: "*",
					},
					'composants.link': {
						populate: "*",
					},
				}
			},
		},
	});
	const response = await fetch(url.href, getStrapiFetchOptions());
	if (!response.ok) {
		throw new Error(`STRAPI_NAVBAR_ERROR_${response.status}`);
	}
	const data = await response.json();

	return data;
}

/*
* Strapi API call for Contact Detail
*/
export async function getStrapiContactDetailsData(locale: Locale) {
	const url = new URL("/api/contact-information", getStrapiApiBaseUrl());
	url.search = qs.stringify({
		locale: locale,
		populate: "*",
	});
	const response = await fetch(url.href, getStrapiFetchOptions());
	if (!response.ok) {
		throw new Error(`STRAPI_CONTACT_INFORMATION_ERROR_${response.status}`);
	}
	const data = await response.json();
	return data;
}

/*
* Strapi API call for Single Type Page Meta Data (e.g. /api/accueil)
*/
export async function getStrapiMetadata(
	path: string,
	locale: Locale
): Promise<{ title?: string; description?: string }> {
	const url = new URL(path, getStrapiApiBaseUrl());
	url.search = qs.stringify({
		locale: locale,
		fields: ["metaTitle", "metaDescription"],
	});
	try {
		const response = await fetch(url.href, getStrapiFetchOptions());
		if (!response.ok) {
			console.warn(
				`Failed to fetch metadata from ${path} (${locale}): HTTP ${response.status}`
			);
			return {
				title: undefined,
				description: undefined,
			};
		}
		const data = await response.json();
		return {
			title: normalizePageTitle(data?.data?.metaTitle),
			description: data?.data?.metaDescription?.trim() || undefined,
		};
	} catch (error) {
		console.warn(`Failed to fetch metadata from ${path} (${locale}): ${error}`);
		return {
			title: undefined,
			description: undefined,
		};
	}
}

/*
* Strapi API call for Collection Type Subpage Meta Data (/api/pages)
*/
export async function getStrapiPageMetadata(
	segments: string[],
	locale: Locale
): Promise<{ title?: string; description?: string }> {
	const filters = buildPageRouteFilters(segments);
	if (!filters) {
		return {
			title: undefined,
			description: undefined,
		};
	}

	const url = new URL("/api/pages", getStrapiApiBaseUrl());
	url.search = qs.stringify(
		{
			locale,
			filters,
			fields: ["title", "metaTitle", "metaDescription"],
			pagination: {
				pageSize: 1,
			},
		},
		{ encodeValuesOnly: true }
	);

	try {
		const response = await fetch(url.href, getStrapiFetchOptions());
		if (!response.ok) {
			console.warn(
				`Failed to fetch page metadata for /${locale}/${segments.join("/")}: HTTP ${response.status}`
			);
			return {
				title: undefined,
				description: undefined,
			};
		}
		const json = await response.json();
		const entry = json?.data?.[0];
		return {
			title:
				normalizePageTitle(entry?.metaTitle) ??
				normalizePageTitle(entry?.title),
			description: entry?.metaDescription?.trim() || undefined,
		};
	} catch (error) {
		console.warn(
			`Failed to fetch page metadata for /${locale}/${segments.join("/")}: ${error}`
		);
		return {
			title: undefined,
			description: undefined,
		};
	}
}
