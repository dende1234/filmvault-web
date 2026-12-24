import { listPublicReleaseBarcodes, listPublicTitleIds } from "@/actions/public-releases";
import { serializeSitemap, sitemapEntries, SITEMAP_CACHE_CONTROL, SITEMAP_CONTENT_TYPE } from "@/lib/sitemap";

// Next.js prerenders `/sitemap.xml` and the Vercel adapter then publishes that
// file as a static asset, dropping `revalidate`. New `barcodes` rows would
// stay missing until the next deploy. Render on each request instead, and
// let the CDN cache the XML (`SITEMAP_CACHE_CONTROL`).
export const dynamic = "force-dynamic";

export async function GET() {
  const [releases, titleIds] = await Promise.all([
    listPublicReleaseBarcodes().catch(() => [] as string[]),
    listPublicTitleIds().catch(() => [] as number[]),
  ]);
  return new Response(serializeSitemap(sitemapEntries(releases, titleIds)), {
    headers: {
      "Content-Type": SITEMAP_CONTENT_TYPE,
      "Cache-Control": SITEMAP_CACHE_CONTROL,
    },
  });
}
