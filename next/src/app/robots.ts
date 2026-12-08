import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/utils/utils";

export const revalidate = 3600;

export default function robots(): MetadataRoute.Robots {
	if (process.env.STAGING === "true") {
		return {
			rules: {
				userAgent: "*",
				disallow: "/",
			},
		};
	}

	const siteUrl = getSiteUrl();
	return {
		rules: {
			userAgent: "*",
			allow: "/",
		},
		sitemap: `${siteUrl}/sitemap.xml`,
	};
}
