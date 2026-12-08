/*
* get the canonical site domain based on env or default production URL
*/
export function getSiteUrl(): string {
	const raw = (
		process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
		process.env.SITE_URL?.trim() ||
		"https://j42l.ch"
	).replace(/\/+$/, "");

	try {
		new URL(raw);
		return raw;
	} catch {
		return "https://j42l.ch";
	}
}

/*
* get the correct Strapi domain based on dev or prod
*/
export function getStrapiURL(): string {
	const base = process.env.NEXT_PUBLIC_STRAPI_URL;
	if (!base) {
		throw new Error("Missing NEXT_PUBLIC_STRAPI_URL");
	}
	return base;
}

/*
* get the correct Strapi media url
* param1: media path
*/
export function getStrapiMedia(url: string): string {
	if (url.startsWith("data:"))
		return url;
	if (url.startsWith("http") || url.startsWith("//"))
		return url;
	return `${getStrapiURL()}${url}`;
}
