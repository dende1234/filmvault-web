import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, homeJsonLd, jsonLdHtml } from "@/lib/structured-data";

const ORIGIN = "https://www.filmory.nl";

describe("homepage structured data", () => {
  const json = homeJsonLd(ORIGIN, "Jouw collectie.");

  it("describes the site and the organization without a search action", () => {
    expect(json["@graph"][0]).toMatchObject({
      "@type": "WebSite",
      name: "Filmory",
      url: `${ORIGIN}/`,
      publisher: { "@id": `${ORIGIN}/#organization` },
    });
    expect(json["@graph"][1]).toMatchObject({
      "@type": "Organization",
      name: "Filmory",
      url: `${ORIGIN}/`,
      logo: { url: `${ORIGIN}/icon` },
    });
    expect(JSON.stringify(json)).not.toMatch(/SearchAction|search_term_string|\?q=/);
  });
});

describe("breadcrumbs", () => {
  it("numbers the trail and keeps the current page last", () => {
    const json = breadcrumbJsonLd(ORIGIN, [
      { name: "Filmory", path: "/" },
      { name: "Catalogus", path: "/catalogus" },
      { name: "The Matrix", path: "/titel/film/603" },
    ]);
    expect(json.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Filmory", item: `${ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "Catalogus", item: `${ORIGIN}/catalogus` },
      { "@type": "ListItem", position: 3, name: "The Matrix", item: `${ORIGIN}/titel/film/603` },
    ]);
  });

  it("drops a blank crumb and escapes script-breaking characters", () => {
    const json = breadcrumbJsonLd(ORIGIN, [
      { name: "  ", path: "/" },
      { name: "Gids", path: "/gids/dvd" },
    ]);
    expect(json.itemListElement).toHaveLength(1);
    expect(jsonLdHtml({ name: "</script><script>" })).toBe('{"name":"\\u003c/script>\\u003cscript>"}');
  });
});
