import { describe, expect, it } from "vitest";
import { findDuplicates, type ImportIdentity, type OwnedCopyKey } from "@/lib/import-duplicates";

function owned(overrides: Partial<OwnedCopyKey> = {}): OwnedCopyKey {
  return {
    barcode: "5051888270935",
    tmdbId: 438631,
    title: "Dune",
    year: "2021",
    type: "4K Ultra HD",
    editie: "Steelbook",
    ...overrides,
  };
}

function row(overrides: Partial<ImportIdentity> = {}): ImportIdentity {
  return {
    ref: "r1",
    barcode: null,
    tmdbId: null,
    title: "Dune",
    year: "2021",
    type: "4K Ultra HD",
    editie: "Steelbook",
    physical: true,
    ...overrides,
  };
}

describe("findDuplicates", () => {
  it("matches an owned barcode before the title", () => {
    const result = findDuplicates([row({ ref: "a", barcode: "5051888270935", title: "Something else", tmdbId: 1 })], [owned()]);
    expect(result.get("a")).toBe("barcode");
  });

  it("keeps a different pressing of the same film", () => {
    const result = findDuplicates(
      [row({ barcode: "8712626050162", tmdbId: 438631, type: "Blu-ray", editie: "Normaal" })],
      [owned()],
    );
    expect(result.size).toBe(0);
  });

  it("flags the same TMDB release when the row has no barcode", () => {
    expect(findDuplicates([row({ tmdbId: 438631 })], [owned()]).get("r1")).toBe("release");
    expect(findDuplicates([row({ tmdbId: 438631, type: "DVD", editie: "Normaal" })], [owned()]).size).toBe(0);
  });

  it("flags title and year when there is no id, and keeps a remake apart", () => {
    const shelf = [owned({ barcode: "", tmdbId: 0, year: "2021" })];
    expect(findDuplicates([row()], shelf).get("r1")).toBe("title");
    expect(findDuplicates([row({ year: "1984", type: "DVD" })], shelf).size).toBe(0);
  });

  it("does not treat a bare title without year or format as a duplicate", () => {
    const shelf = [owned({ barcode: "", year: null, type: "", editie: "" })];
    expect(findDuplicates([row({ year: null, type: "", editie: "" })], shelf).size).toBe(0);
  });

  it("flags a repeated row in the file and leaves a box alone", () => {
    const twice = findDuplicates(
      [row({ ref: "a", barcode: "111" }), row({ ref: "b", barcode: "111" })],
      [],
    );
    expect(twice.get("a")).toBeUndefined();
    expect(twice.get("b")).toBe("file");

    const box = findDuplicates(
      [
        row({ ref: "a", barcode: "222", title: "The Fellowship" }),
        row({ ref: "b", barcode: "222", title: "The Two Towers" }),
      ],
      [],
    );
    expect(box.size).toBe(0);
  });

  it("ignores Letterboxd rows, which are not copies", () => {
    expect(findDuplicates([row({ barcode: "5051888270935", physical: false })], [owned()]).size).toBe(0);
  });

  it("does not match two empty barcodes", () => {
    expect(findDuplicates([row({ barcode: "" })], [owned({ barcode: "" })]).get("r1")).not.toBe("barcode");
  });
});
