import { SITE_NAME } from "@/lib/site";

export type BreadcrumbItem = { name: string; path: string };

/** Homepage WebSite + Organization graph. No SearchAction: `/catalogus`
 * only paginates with `?pagina=` and has no `?q=` results page, so a
 * sitelinks search box would point nowhere. */
export function homeJsonLd(siteUrl: string, description: string) {
  const origin = siteUrl.replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: SITE_NAME,
        url: `${origin}/`,
        description,
        inLanguage: ["nl-NL", "en"],
        publisher: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: SITE_NAME,
        url: `${origin}/`,
        logo: { "@type": "ImageObject", url: `${origin}/icon` },
      },
    ],
  };
}

export function breadcrumbJsonLd(siteUrl: string, items: BreadcrumbItem[]) {
  const origin = siteUrl.replace(/\/$/, "");
  const crumbs = items.filter((item) => item.name.trim() && item.path.startsWith("/"));
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name.trim(),
      item: `${origin}${item.path}`,
    })),
  };
}

/** JSON-LD safe to drop into a script tag. `<` cannot close the element. */
export function jsonLdHtml(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
