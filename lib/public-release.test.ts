import { describe, expect, it } from "vitest";
import { catalogReleaseColumns, catalogReleaseDetails } from "@/lib/copy-details";
import {
  gtinProps,
  groupPublicReleases,
  isReleaseBarcode,
  publicBarcodeSelect,
  releaseDetailsMissing,
  releaseJsonLd,
  releasePath,
  toPublicRelease,
  type PublicBarcodeRow,
} from "@/lib/public-release";

const row = (over: Partial<PublicBarcodeRow>): PublicBarcodeRow => ({
  id: "1",
  barcode: "8712345678906",
  tmdb_movie_id: 1,
  type: "Blu-ray",
  editie: "Normaal",
  is_box: false,
  box_group_id: null,
  box_name: null,
  ...over,
});

describe("catalogue release details", () => {
  it("copies only the fields a known barcode actually has", () => {
    expect(catalogReleaseColumns({ label: "Criterion", region: "B", audio_languages: ["nl", "EN"], subtitle_languages: [] })).toEqual({
      label: "Criterion",
      region: "B",
      audio_languages: ["nl", "en"],
    });
    expect(catalogReleaseDetails({ cut: "  ", label: null })).toBeNull();
  });
});

describe("public releases", () => {
  it("keeps the public column list free of member data", () => {
    const columns = publicBarcodeSelect(true);
    expect(columns).toContain("label");
    expect(columns).toContain("subtitle_languages");
    for (const banned of ["user_id", "personal_note", "loaned_to", "submitted_by", "email", "collection_id", "media_kind"]) {
      expect(columns.split(", ")).not.toContain(banned);
    }
    expect(publicBarcodeSelect(false)).not.toContain("label");
  });

  it("groups one EAN that covers several films into a single box release", () => {
    const release = toPublicRelease([
      row({ tmdb_movie_id: 11, is_box: true, box_group_id: "box", box_name: "Double", label: "Arrow", region: "B" }),
      row({ id: "2", tmdb_movie_id: -1399, is_box: true, box_group_id: "box", box_name: "Double", seasons: [1, 2], audio_languages: ["en"], subtitle_languages: ["nl"] }),
    ]);
    expect(release).toMatchObject({
      isBox: true,
      boxName: "Double",
      label: "Arrow",
      region: "B",
      audio: ["en"],
      subtitles: ["nl"],
      films: [
        { tmdbId: 11, seasons: null },
        { tmdbId: -1399, seasons: [1, 2] },
      ],
    });
  });

  it("keeps barcode order when grouping a catalogue page", () => {
    const releases = groupPublicReleases([
      row({ barcode: "2222", tmdb_movie_id: 2 }),
      row({ barcode: "1111", tmdb_movie_id: 1 }),
      row({ barcode: "1111", id: "2", tmdb_movie_id: 3, is_box: true }),
    ]);
    expect(releases.map((item) => item.barcode)).toEqual(["2222", "1111"]);
    expect(releases[1].isBox).toBe(true);
  });

  it("builds Product JSON-LD with gtin13 for a film and TVSeries for a negative id", () => {
    const release = toPublicRelease([row({ editie: "Steelbook", label: "Criterion", region: "Regiovrij", subtitle_languages: ["nl"] })])!;
    const json = releaseJsonLd(
      release,
      [{ tmdbId: 1, name: "Voorbeeld", overview: "Een film.", year: "2010", image: "https://image.tmdb.org/t/p/w500/x.jpg", posterPath: "/x.jpg" }],
      "https://www.filmory.nl/uitgave/8712345678906",
    );
    expect(json).toMatchObject({
      "@type": "Product",
      gtin13: "8712345678906",
      sku: "8712345678906",
      brand: { name: "Criterion" },
      isRelatedTo: { "@type": "Movie", name: "Voorbeeld", datePublished: "2010" },
    });
    expect(JSON.stringify(json)).not.toMatch(/personal_note|user_id|collection_id/);

    const series = toPublicRelease([row({ tmdb_movie_id: -5, seasons: [1, 2, 0] })])!;
    const seriesJson = releaseJsonLd(series, [{ tmdbId: -5, name: "Show", overview: null, year: "2019", image: null, posterPath: null }], "https://www.filmory.nl/uitgave/8712345678906");
    expect(seriesJson.isRelatedTo).toMatchObject({ "@type": "TVSeries", numberOfSeasons: 2 });
    expect(gtinProps("123")).toEqual({});
    expect(releasePath("8712345678906")).toBe("/uitgave/8712345678906");
    expect(isReleaseBarcode("12")).toBe(false);
  });

  it("treats label, region and languages as missing together, even when a cut is known", () => {
    const bare = toPublicRelease([row({ cut: "Extended" })])!;
    expect(releaseDetailsMissing(bare)).toBe(true);
    const labeled = toPublicRelease([row({ label: "Arrow" })])!;
    expect(releaseDetailsMissing(labeled)).toBe(false);
    const spoken = toPublicRelease([row({ audio_languages: ["nl"] })])!;
    expect(releaseDetailsMissing(spoken)).toBe(false);
  });
});
