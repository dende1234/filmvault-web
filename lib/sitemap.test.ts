import { describe, expect, it } from "vitest";
import { GUIDES } from "@/lib/guides";
import { SITE_URL } from "@/lib/site";
import { serializeSitemap, sitemapEntries, SITEMAP_CACHE_CONTROL } from "@/lib/sitemap";

describe("sitemapEntries", () => {
  it("lists static pages, title overviews and release URLs", () => {
    const entries = sitemapEntries(["8712345678906"], [603, -1399]);
    const urls = entries.map((entry) => entry.url);
    expect(urls[0]).toBe(`${SITE_URL}/`);
    expect(urls[1]).toBe(`${SITE_URL}/catalogus`);
    expect(urls).toContain(`${SITE_URL}/titel/film/603`);
    expect(urls).toContain(`${SITE_URL}/titel/serie/1399`);
    expect(urls).toContain(`${SITE_URL}/uitgave/8712345678906`);
    expect(urls).toContain(`${SITE_URL}/gids`);
    expect(urls).toContain(`${SITE_URL}/privacy`);
    expect(urls.filter((url) => url.includes("/gids/")).length).toBe(GUIDES.length);
  });

  it("still emits the static catalogue when the barcode list is empty", () => {
    const urls = sitemapEntries([], []).map((entry) => entry.url);
    expect(urls).toContain(`${SITE_URL}/catalogus`);
    expect(urls.some((url) => url.includes("/uitgave/"))).toBe(false);
    expect(urls.some((url) => url.includes("/titel/"))).toBe(false);
  });
});

describe("serializeSitemap", () => {
  it("writes a urlset with hreflang alternates for translated guides", () => {
    const xml = serializeSitemap(sitemapEntries(["8712345678906"], [603]));
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">');
    expect(xml).toContain(`<loc>${SITE_URL}/uitgave/8712345678906</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}/titel/film/603</loc>`);
    expect(xml).toContain('hreflang="nl"');
    expect(xml).toContain('hreflang="en"');
    expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
  });

  it("escapes XML in URLs", () => {
    const xml = serializeSitemap([{ url: `${SITE_URL}/zoek?q=a&b=1` }]);
    expect(xml).toContain(`<loc>${SITE_URL}/zoek?q=a&amp;b=1</loc>`);
    expect(xml).not.toContain("q=a&b=1");
  });
});

describe("SITEMAP_CACHE_CONTROL", () => {
  it("lets the CDN keep a copy and refresh it without a redeploy", () => {
    expect(SITEMAP_CACHE_CONTROL).toBe("public, s-maxage=3600, stale-while-revalidate=86400");
  });
});
