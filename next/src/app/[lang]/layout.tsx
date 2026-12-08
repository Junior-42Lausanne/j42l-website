import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStrapiGlobalData } from "@/utils/fetchStrapiData";
import { LAST_RESORT_SEO } from "@/utils/seo";
import { getSiteUrl } from "@/utils/utils";
import NavBar from "@/sections/NavBar";
import Footer from "@/sections/Footer";
import { ALLOWED_LOCALES, type Locale } from "@/utils/type";
import HtmlLang from "@/components/HtmlLang";

export async function generateMetadata({
	params,
}: {
	params: Promise<{ lang: string }>;
}): Promise<Metadata> {
	const { lang } = await params;
	const locale: Locale = ALLOWED_LOCALES.includes(lang as Locale)
		? (lang as Locale)
		: "en";

	let globalData = null;
	try {
		globalData = await getStrapiGlobalData(locale);
	} catch (error) {
		console.warn(`Global SEO metadata (${locale}). ${error}`);
	}

	const fallback = LAST_RESORT_SEO[locale];
	const defaultTitle =
		globalData?.data?.defaultMetaTitle?.trim() || fallback.title;
	const defaultDescription =
		globalData?.data?.defaultMetaDescription?.trim() || fallback.description;

	return {
		metadataBase: new URL(getSiteUrl()),
		title: {
			template: "%s - J42L",
			default: defaultTitle,
		},
		description: defaultDescription,
	};
}

export default async function LocaleLayout({
	children,
	params
}: Readonly<{
	children: React.ReactNode
	params: Promise<{lang: string}>;
}>) {
	const { lang } = await params;

	if (!ALLOWED_LOCALES.includes(lang as Locale)) {
		notFound();
	}
	const locale = lang as Locale;

	let global = null;
	let navBar = null;
	let footer = null;
	try {
		const globalData = await getStrapiGlobalData(locale);
		global = globalData?.data?.global ?? null;
		if (Array.isArray(global)) {
			for (let i = 0; i < global.length; i++) {
				if (global[i].__component === 'layout.nav-bar') {
					navBar = global[i];
					continue;
				}
				if (global[i].__component === "layout.footer") {
					footer = global[i];
					continue;
				}
			}
		}
	} catch (error) {
		console.error(`Global data. ${error}`);
	}
	return (
		
		<div>
			<HtmlLang locale={locale} />
			{
				navBar
					? <NavBar locale={locale} blocks={navBar} />
					: null
			}
			<div>{children}</div>
			{
				footer
					? <Footer locale={locale} blocks={footer} />
					: null
			}
		</div>
	);
}
