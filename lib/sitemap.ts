import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/guides";
import { releasePath } from "@/lib/public-release";
import { sitemapTitleBudget, titleOverviewPath } from "@/lib/public-title";
import { SITE_URL } from "@/lib/site";

/** CDN cache for `/sitemap.xml`. The route is rendered on request so Vercel
 * does not freeze it as a static file; the CDN keeps a copy for an hour and
 * may serve a stale copy for a day while it refreshes. */
export const SITEMAP_CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";

export const SITEMAP_CONTENT_TYPE = "application/xml";

/** Public marketing pages, then every catalogue release and title overview. */
export function sitemapEntries(releases: string[], titleIds: number[]): MetadataRoute.Sitemap {
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/catalogus`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/gids`, changeFrequency: "monthly", priority: 0.8 },
    ...GUIDES.map((g) => ({
      url: `${SITE_URL}/gids/${g.slug}`,
      lastModified: new Date(g.updated),
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...(g.alternate
        ? { alternates: { languages: { [g.lang]: `${SITE_URL}/gids/${g.slug}`, [g.lang === "nl" ? "en" : "nl"]: `${SITE_URL}/gids/${g.alternate}` } } }
        : {}),
    })),
    { url: `${SITE_URL}/voorbeeld`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/register`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
  const releaseEntries: MetadataRoute.Sitemap = releases.map((barcode) => ({
    url: `${SITE_URL}${releasePath(barcode)}`,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));
  const titleEntries: MetadataRoute.Sitemap = titleIds.slice(0, sitemapTitleBudget(releaseEntries.length, staticEntries.length)).flatMap((titleId) => {
    const path = titleOverviewPath(titleId);
    return path ? [{ url: `${SITE_URL}${path}`, changeFrequency: "weekly" as const, priority: 0.7 }] : [];
  });
  return [
    staticEntries[0],
    staticEntries[1],
    ...titleEntries,
    ...releaseEntries,
    ...staticEntries.slice(2),
  ];
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Sitemap XML in the same shape Next.js writes for `app/sitemap.ts`. */
export function serializeSitemap(data: MetadataRoute.Sitemap): string {
  const hasAlternates = data.some((item) => Object.keys(item.alternates ?? {}).length > 0);
  let content = '<?xml version="1.0" encoding="UTF-8"?>\n';
  content += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  content += hasAlternates ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' : ">\n";
  for (const item of data) {
    content += "<url>\n";
    content += `<loc>${xmlEscape(item.url)}</loc>\n`;
    const languages = item.alternates?.languages;
    if (languages && Object.keys(languages).length) {
      for (const [language, href] of Object.entries(languages)) {
        if (typeof href !== "string" || !href) continue;
        content += `<xhtml:link rel="alternate" hreflang="${xmlEscape(language)}" href="${xmlEscape(href)}" />\n`;
      }
    }
    if (item.lastModified) {
      const serializedDate = item.lastModified instanceof Date ? item.lastModified.toISOString() : item.lastModified;
      content += `<lastmod>${xmlEscape(serializedDate)}</lastmod>\n`;
    }
    if (item.changeFrequency) {
      content += `<changefreq>${item.changeFrequency}</changefreq>\n`;
    }
    if (typeof item.priority === "number") {
      content += `<priority>${item.priority}</priority>\n`;
    }
    content += "</url>\n";
  }
  content += "</urlset>\n";
  return content;
}
