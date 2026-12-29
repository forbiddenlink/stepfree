import type { MetadataRoute } from "next";

const SITE_URL = "https://stepfree-alpha.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // The confirm/stop links are single-use and rider-specific; keep crawlers out of them.
      // Trip pages are noindex and one exists per station pair, so crawling them only spends the data quota.
      disallow: ["/watch", "/trip"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
