import { describe, expect, it } from "vitest";
import { barcodeCatalogUpdateSchema } from "@/lib/validation";
import {
  catalogEditHref,
  catalogHasFilters,
  catalogListHref,
  catalogMetaFallback,
  catalogOrFilter,
  catalogSearchTerm,
  catalogUpdateBody,
  catalogueTitleIds,
  mergeSeasonOptions,
  mergeTitleIds,
  missingReleaseMetaFields,
  missingReleaseMetaFilter,
  parseCatalogQuery,
  releasePageHref,
  releaseYear,
  shouldSearchTitles,
} from "@/lib/admin/barcode-catalog";

const GROUP = "11111111-1111-4111-8111-111111111111";

const film = {
  barcode: "8712345678901",
  tmdb_movie_id: 550,
  type: "Blu-ray",
  editie: "Normaal",
  seasons: [1, 2],
  is_box: false,
  box_name: "Ignored",
  box_group_id: GROUP,
};

describe("barcode catalogue search", () => {
  it("strips characters that would break a PostgREST or() filter", () => {
    expect(catalogSearchTerm(' Lord, of (the) rings.*\\ ')).toBe("Lord of the rings");
  });

  it("looks up titles unless the query is a long barcode", () => {
    expect(shouldSearchTitles("8712345678901")).toBe(false);
    expect(shouldSearchTitles("2001")).toBe(true);
    expect(shouldSearchTitles("Dune")).toBe(true);
    expect(shouldSearchTitles("a")).toBe(false);
  });

  it("stores series search hits as negative title ids", () => {
    expect(catalogueTitleIds([{ id: 550 }, { id: 0 }], [{ id: -1399 }, { id: 1396 }])).toEqual([550, -1399, -1396]);
  });

  it("builds one or() filter for the barcode, the box name and matching titles", () => {
    expect(catalogOrFilter("lord of", [-1399, 550, 550])).toBe(
      "barcode.ilike.*lord*of*,box_name.ilike.*lord*of*,tmdb_movie_id.in.(-1399,550)",
    );
  });

  it("matches a barcode that was typed with spaces or dots", () => {
    expect(catalogOrFilter(catalogSearchTerm("8712 3456"), [])).toBe("barcode.ilike.*8712*3456*,box_name.ilike.*8712*3456*");
    expect(catalogOrFilter(catalogSearchTerm("8712.3456"), [])).toBe("barcode.ilike.*8712*3456*,box_name.ilike.*8712*3456*");
  });

  it("keeps filters in the list and edit links", () => {
    const query = parseCatalogQuery({ q: "Dune", type: "DVD", editie: "Steelbook", kind: "movie", page: "2" });
    expect(query.missingMeta).toBe(false);
    expect(catalogHasFilters(query)).toBe(true);
    expect(catalogListHref(query)).toBe("/admin/manage-films?q=Dune&type=DVD&editie=Steelbook&kind=movie&page=2");
    expect(catalogEditHref("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", query)).toBe(
      "/admin/manage-films/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee?q=Dune&type=DVD&editie=Steelbook&kind=movie&page=2",
    );
    expect(parseCatalogQuery({ kind: "box", page: "-3" })).toMatchObject({ kind: "", page: 0, missingMeta: false });
  });

  it("keeps the missing-metadata filter in the list and edit links", () => {
    const query = parseCatalogQuery({ meta: "missing", q: "Dune", page: "1" });
    expect(query.missingMeta).toBe(true);
    expect(catalogHasFilters(query)).toBe(true);
    expect(catalogListHref(query)).toBe("/admin/manage-films?q=Dune&meta=missing&page=1");
    expect(catalogEditHref("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", query)).toBe(
      "/admin/manage-films/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee?q=Dune&meta=missing&page=1",
    );
    expect(parseCatalogQuery({ meta: "no" }).missingMeta).toBe(false);
    expect(catalogHasFilters(parseCatalogQuery({}))).toBe(false);
  });

  it("links a barcode to its public release page", () => {
    expect(releasePageHref("8712345678901")).toBe("/uitgave/8712345678901");
    expect(releasePageHref(" 8712 3456 ")).toBe("/uitgave/8712%203456");
    expect(releasePageHref("  ")).toBeNull();
    expect(releasePageHref(null)).toBeNull();
  });

  it("reads a four-digit year", () => {
    expect(releaseYear("2010-07-16")).toBe("2010");
    expect(releaseYear(null)).toBeNull();
  });
});

describe("barcode catalogue update", () => {
  it("drops generated and unknown columns", () => {
    const parsed = barcodeCatalogUpdateSchema.parse({ ...film, media_kind: "movie", created_at: "now" });
    expect(parsed).not.toHaveProperty("media_kind");
    expect(parsed).not.toHaveProperty("created_at");
  });

  it("clears seasons and box fields on a film that is not a box", () => {
    const body = catalogUpdateBody(barcodeCatalogUpdateSchema.parse(film), { releaseMeta: false, newBoxGroupId: GROUP });
    expect(body).toEqual({
      barcode: "8712345678901",
      tmdb_movie_id: 550,
      type: "Blu-ray",
      editie: "Normaal",
      seasons: null,
      is_box: false,
      box_name: null,
      box_group_id: null,
    });
    expect(body).not.toHaveProperty("media_kind");
    expect(body).not.toHaveProperty("cut");
  });

  it("keeps seasons on a series and writes release fields only when they exist", () => {
    const input = barcodeCatalogUpdateSchema.parse({
      ...film,
      barcode: " 123 456 ",
      tmdb_movie_id: -1399,
      seasons: [3, 1, 1, 0],
      is_box: true,
      box_name: "  The box ",
      box_group_id: null,
      cut: "",
      label: "Criterion",
      region: "B",
      audio_languages: ["nl", "nope", "en"],
      subtitle_languages: [],
    });
    const body = catalogUpdateBody(input, { releaseMeta: true, newBoxGroupId: GROUP });
    expect(body.barcode).toBe("123456");
    expect(body.seasons).toEqual([0, 1, 3]);
    expect(barcodeCatalogUpdateSchema.safeParse({ ...film, seasons: [1, -1] }).success).toBe(false);
    expect(body.box_name).toBe("The box");
    expect(body.box_group_id).toBe(GROUP);
    expect(body.cut).toBeNull();
    expect(body.label).toBe("Criterion");
    expect(body.audio_languages).toEqual(["nl", "en"]);
    expect(body.subtitle_languages).toBeNull();
    expect(body).not.toHaveProperty("media_kind");
  });

  it("keeps stored seasons that TMDB does not list", () => {
    expect(mergeSeasonOptions([{ seasonNumber: 1, name: "Season 1", episodeCount: 10 }], [1, 4, 0]).map((s) => s.seasonNumber)).toEqual([
      1, 4, 0,
    ]);
  });

  it("caps merged title ids", () => {
    expect(mergeTitleIds([1, 1], [0, -5]).length).toBe(2);
  });
});

const complete = {
  label: "Criterion",
  region: "B",
  audio_languages: ["en", "nl"],
  subtitle_languages: ["nl"],
};

describe("missing release metadata", () => {
  it("builds an or() filter for null and empty label, region and languages", () => {
    expect(missingReleaseMetaFilter()).toBe(
      "label.is.null,label.eq.,region.is.null,region.eq.,audio_languages.is.null,audio_languages.eq.{},subtitle_languages.is.null,subtitle_languages.eq.{}",
    );
    expect(missingReleaseMetaFilter()).not.toContain("cut");
  });

  it("lists every required field that is null, blank or an empty language list", () => {
    expect(missingReleaseMetaFields(complete)).toEqual([]);
    expect(missingReleaseMetaFields({})).toEqual(["label", "region", "audio_languages", "subtitle_languages"]);
    expect(
      missingReleaseMetaFields({
        label: "  ",
        region: null,
        audio_languages: [],
        subtitle_languages: ["", "  "],
      }),
    ).toEqual(["label", "region", "audio_languages", "subtitle_languages"]);
    expect(missingReleaseMetaFields({ ...complete, region: "" })).toEqual(["region"]);
    expect(missingReleaseMetaFields({ ...complete, audio_languages: null })).toEqual(["audio_languages"]);
    expect(missingReleaseMetaFields({ ...complete, subtitle_languages: [] })).toEqual(["subtitle_languages"]);
  });

  it("treats a missing release-metadata column as unavailable and other errors as thrown", () => {
    expect(catalogMetaFallback(null)).toBe("ok");
    expect(catalogMetaFallback(undefined)).toBe("ok");
    expect(catalogMetaFallback({ code: "PGRST204" })).toBe("unavailable");
    expect(catalogMetaFallback({ code: "42703" })).toBe("unavailable");
    expect(catalogMetaFallback({ code: "PGRST205" })).toBe("unavailable");
    expect(catalogMetaFallback({ code: "23505" })).toBe("throw");
    expect(catalogMetaFallback({ code: "PGRST100" })).toBe("throw");
    expect(catalogMetaFallback({})).toBe("throw");
  });
});
