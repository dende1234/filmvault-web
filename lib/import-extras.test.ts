import { describe, expect, it } from "vitest";
import { collectionItemExtras } from "@/lib/import-extras";

describe("collectionItemExtras", () => {
  it("writes only the member's own copy columns", () => {
    const cols = collectionItemExtras({
      note: "  Slipcover ",
      loanedTo: "Sanne",
      condition: "Gebruikt",
      watched: true,
      watchedExplicit: true,
    });
    expect(cols).toEqual({
      personal_note: "Slipcover",
      loaned_to: "Sanne",
      condition: "Gebruikt",
      watched: true,
    });
    expect(cols).not.toHaveProperty("media_kind");
    expect(cols).not.toHaveProperty("barcode");
    expect(cols).not.toHaveProperty("tmdb_movie_id");
  });

  it("omits empty cells and ignores an unknown condition", () => {
    expect(collectionItemExtras({ note: "  ", condition: "minty", watched: false, watchedExplicit: false })).toEqual({});
    expect(collectionItemExtras({ watched: false, watchedExplicit: true })).toEqual({ watched: false });
  });
});
