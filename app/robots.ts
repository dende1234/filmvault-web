import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Public marketing pages and the physical-release catalogue are meant for
// search engines. Shared collections (/c/…) stay reachable by link but out
// of search results (privacy), also via their noindex meta. Everything else
// needs a session.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/gids", "/voorbeeld", "/register", "/privacy", "/catalogus", "/uitgave"],
      disallow: "/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
