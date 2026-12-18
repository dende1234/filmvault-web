import { describe, expect, it } from "vitest";
import { toPublicRelease, type PublicBarcodeRow, type PublicRelease } from "@/lib/public-release";
import {
  allReleasesLabel,
  formatRank,
  isoDuration,
  movieTitleFacts,
  parseTitleOverview,
  popularCatalogTitles,
  releaseCompareFields,
  seriesTitleFacts,
  sitemapTitleBudget,
  sortPublicReleases,
  titleJsonLd,
  titleOverviewPath,
} from "@/lib/public-title";

const row = (over: Partial<PublicBarcodeRow>): PublicBarcodeRow => ({
  id: "1",
  barcode: "8712345678906",
  tmdb_movie_id: 603,
  type: "Blu-ray",
  editie: "Normaal",
  is_box: false,
  box_group_id: null,
  box_name: null,
  ...over,
});

function release(over: Partial<PublicBarcodeRow>): PublicRelease {
  return toPublicRelease([row(over)])!;
}

describe("title overview URLs", () => {
  it("uses a positive id and a Dutch kind segment", () => {
    expect(titleOverviewPath(603)).toBe("/titel/film/603");
    expect(titleOverviewPath(-1399)).toBe("/titel/serie/1399");
    expect(parseTitleOverview("film", "603")).toEqual({ titleId: 603, kind: "movie", tmdbId: 603 });
    expect(parseTitleOverview("serie", "1399")).toEqual({ titleId: -1399, kind: "tv", tmdbId: 1399 });
    expect(titleOverviewPath(0)).toBeNull();
    expect(titleOverviewPath(1.5)).toBeNull();
    expect(parseTitleOverview("movie", "603")).toBeNull();
    expect(parseTitleOverview("serie", "-1399")).toBeNull();
    expect(parseTitleOverview("film", "0")).toBeNull();
    expect(parseTitleOverview("film", "01")).toBeNull();
  });

  it("round-trips a stored title id", () => {
    for (const titleId of [603, -1399]) {
      const path = titleOverviewPath(titleId)!;
      const [, , type, id] = path.split("/");
      expect(parseTitleOverview(type, id)?.titleId).toBe(titleId);
    }
  });
});

describe("release comparison", () => {
  it("sorts 4K before Blu-ray before DVD, and the standard edition first", () => {
    const ordered = sortPublicReleases([
      release({ barcode: "3000000000003", type: "DVD", editie: "Steelbook" }),
      release({ barcode: "2000000000002", type: "Blu-ray", editie: "Steelbook" }),
      release({ barcode: "1000000000001", type: "4K Ultra HD + Blu-ray", editie: "Normaal" }),
      release({ barcode: "2000000000001", type: "Blu-ray", editie: "Normaal" }),
    ]);
    expect(ordered.map((item) => item.barcode)).toEqual(["1000000000001", "2000000000001", "2000000000002", "3000000000003"]);
    expect(formatRank("VHS")).toBeGreaterThan(formatRank("DVD"));
  });

  it("hides empty meta columns and keeps seasons on a series", () => {
    const bare = [release({ type: "DVD" })];
    expect(releaseCompareFields(bare, false)).toEqual(["format", "edition"]);
    const detailed = [
      release({
        cut: "Extended",
        label: "Arrow",
        region: "Regiovrij",
        audio_languages: ["nl"],
        subtitle_languages: ["en"],
        is_box: true,
        box_name: "Trilogie",
        seasons: [1, 2],
      }),
    ];
    expect(releaseCompareFields(detailed, true)).toEqual(["format", "edition", "cut", "label", "region", "audio", "subtitles", "seasons", "box"]);
  });

  it("names the link with a count only when several releases exist", () => {
    expect(allReleasesLabel("The Matrix", 1, "Alle uitgaven van {0} bekijken", "Alle {0} uitgaven van {1} bekijken")).toBe(
      "Alle uitgaven van The Matrix bekijken",
    );
    expect(allReleasesLabel("The Matrix", 4, "Alle uitgaven van {0} bekijken", "Alle {0} uitgaven van {1} bekijken")).toBe(
      "Alle 4 uitgaven van The Matrix bekijken",
    );
    expect(allReleasesLabel("Show", undefined, "View all releases of {0}", "View all {0} releases of {1}")).toBe("View all releases of Show");
  });
});

describe("catalogue title row", () => {
  it("prefers titles with more releases and skips a repeated id", () => {
    const names = new Map([
      [603, { name: "The Matrix", posterPath: "/m.jpg" }],
      [-1399, { name: "Show", posterPath: null }],
    ]);
    const links = popularCatalogTitles(
      [{ films: [{ tmdbId: 603 }, { tmdbId: 603 }] }, { films: [{ tmdbId: -1399 }] }, { films: [{ tmdbId: 0 }] }],
      names,
      { 603: 1, [-1399]: 4 },
      6,
    );
    expect(links.map((link) => link.titleId)).toEqual([-1399, 603]);
    expect(links[1]).toMatchObject({ href: "/titel/film/603", name: "The Matrix", posterPath: "/m.jpg" });
    expect(links[0].href).toBe("/titel/serie/1399");
  });
});

describe("title facts and JSON-LD", () => {
  it("keeps a film page usable when TMDB does not answer", () => {
    expect(movieTitleFacts(603, null)).toMatchObject({ name: "TMDB #603", fromTmdb: false, kind: "movie", runtime: null, image: null });
    const facts = movieTitleFacts(603, {
      title: "The Matrix",
      overview: "  Een keuze. ",
      release_date: "1999-03-31",
      runtime: 136,
      poster_path: "/matrix.jpg",
      backdrop_path: "/matrix-bg.jpg",
    });
    expect(facts).toMatchObject({
      name: "The Matrix",
      overview: "Een keuze.",
      year: "1999",
      runtime: 136,
      fromTmdb: true,
      image: "https://image.tmdb.org/t/p/w500/matrix.jpg",
    });
  });

  it("counts regular seasons and uses the episode runtime for a series", () => {
    const facts = seriesTitleFacts(-1399, {
      name: "Game of Thrones",
      first_air_date: "2011-04-17",
      episode_run_time: [0, 57],
      number_of_seasons: 9,
      seasons: [
        { season_number: 0 },
        { season_number: 1 },
        { season_number: 2 },
      ],
      poster_path: null,
      backdrop_path: null,
    });
    expect(facts).toMatchObject({ kind: "tv", titleId: -1399, year: "2011", runtime: 57, seasonCount: 2, fromTmdb: true });
    expect(seriesTitleFacts(-5, null).name).toBe("TMDB #5");
  });

  it("describes a film as Movie and a series as TVSeries, with a product per release and no offer", () => {
    const film = movieTitleFacts(603, { title: "The Matrix", overview: "Een keuze.", release_date: "1999-03-31", runtime: 136, poster_path: "/m.jpg" });
    const releases = sortPublicReleases([
      release({ barcode: "8712345678906", type: "Blu-ray", editie: "Steelbook", label: "Warner", region: "Regiovrij", subtitle_languages: ["nl"] }),
      release({ barcode: "8712345678907", type: "DVD" }),
    ]);
    const json = titleJsonLd(film, releases, "https://www.filmory.nl/titel/film/603");
    expect(json["@graph"][0]).toMatchObject({ "@type": "Movie", name: "The Matrix", datePublished: "1999", duration: "PT2H16M" });
    expect(json["@graph"][1]).toMatchObject({
      "@type": "Product",
      gtin13: "8712345678906",
      brand: { name: "Warner" },
      url: "https://www.filmory.nl/uitgave/8712345678906",
    });
    expect(JSON.stringify(json)).not.toMatch(/media_kind|personal_note|user_id|collection_id|"Offer"/);
    expect(json["@graph"][1]).not.toHaveProperty("offers");

    const series = seriesTitleFacts(-1399, { name: "Show", number_of_seasons: 8, episode_run_time: [55] });
    const seriesJson = titleJsonLd(series, [release({ tmdb_movie_id: -1399, seasons: [1, 2, 3] })], "https://www.filmory.nl/titel/serie/1399");
    expect(seriesJson["@graph"][0]).toMatchObject({ "@type": "TVSeries", numberOfSeasons: 8 });
    expect(seriesJson["@graph"][0]).not.toHaveProperty("duration");
    expect(JSON.stringify(seriesJson["@graph"][1])).toContain("S1–3");
    expect(isoDuration(120)).toBe("PT2H");
    expect(isoDuration(0)).toBeNull();
    expect(sitemapTitleBudget(45000, 30)).toBe(3970);
    expect(sitemapTitleBudget(100, 20)).toBe(48880);
  });
});
