import type { MetadataRoute } from "next";
import { listPublicReleaseBarcodes, listPublicTitleIds } from "@/actions/public-releases";
import { GUIDES } from "@/lib/guides";
import { releasePath } from "@/lib/public-release";
import { sitemapTitleBudget, titleOverviewPath } from "@/lib/public-title";
import { SITE_URL } from "@/lib/site";

export const revalidate = 86400;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [releases, titleIds] = await Promise.all([
    listPublicReleaseBarcodes().catch(() => [] as string[]),
    listPublicTitleIds().catch(() => [] as number[]),
  ]);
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
