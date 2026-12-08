import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
	getHomeBlocksQuery,
	getPublishedHomeLocales,
	getStrapiData,
	getStrapiMetadata,
} from "@/utils/fetchStrapiData";
import { blockRenderer, type Block } from "@/utils/render";
import { ALLOWED_LOCALES, type LangParams } from "@/utils/type";

export const dynamicParams = true;

const path = "/api/accueil";

export async function generateStaticParams() {
	return await getPublishedHomeLocales();
}

export async function generateMetadata({
	params,
}: {
	params: LangParams;
}): Promise<Metadata> {
	const { lang: locale } = await params;
	if (!ALLOWED_LOCALES.includes(locale)) {
		return {};
	}

	const metadata = await getStrapiMetadata(path, locale);
	return {
		...(metadata.title ? { title: metadata.title } : {}),
		...(metadata.description ? { description: metadata.description } : {}),
	};
}

/*
* The logic:
* API call for current page
* loop through the blocks to call corresponse section component
*/
export default async function Home({
	params,
}: {
	params: LangParams;
}) {
	const { lang: locale } = await params;
	if (!ALLOWED_LOCALES.includes(locale)) {
		notFound();
	}

	let strapiData;
	try {
		strapiData = await getStrapiData(path, getHomeBlocksQuery(locale));
	} catch (error) {
		console.error(`Page Home. ${error}`);
		throw error;
	}

	if (strapiData.type === "NOT_FOUND") {
		notFound();
	}

	const { blocks } = strapiData.data?.data ?? {};
	if (!Array.isArray(blocks) || blocks.length === 0) {
		notFound();
	}

	return (
		<div>
			{blocks.map((block: Block) => blockRenderer(block, locale))}
		</div>
	);
}
