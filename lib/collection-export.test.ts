import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { collectionCsv, collectionRows, FILMORY_CSV_HEADER, formatSeasonsCsv, type ExportCopy } from "@/lib/collection-export";
import { detectColumns } from "@/lib/import-mapping";
import { parseSeasons } from "@/lib/seasons";

function copy(overrides: Partial<ExportCopy> = {}): ExportCopy {
  return {
    title: "Dune",
    year: "2021",
    tmdbId: 438631,
    barcode: "5051888270935",
    format: "4K Ultra HD",
    edition: "Steelbook",
    seasons: null,
    purchasePrice: 24.99,
    purchaseDate: "2024-03-02",
    purchaseShop: "Bol.com",
    condition: "Nieuw",
    watched: true,
    loanedTo: null,
    notes: null,
    label: "Warner",
    region: "B",
    cut: null,
    audio: ["en", "de"],
    subtitles: ["nl"],
    rating: 4.5,
    box: null,
    collections: ["Favorieten"],
    tags: [],
    addedAt: "2024-03-02T12:00:00.000Z",
    location: "Kast A",
    ...overrides,
  };
}

describe("formatSeasonsCsv", () => {
  it("writes ranges the importer can read back", () => {
    expect(formatSeasonsCsv([1, 2, 3, 5, 0])).toBe("1-3, 5, specials");
    expect(parseSeasons("1-3, 5, specials")).toEqual([0, 1, 2, 3, 5]);
    expect(formatSeasonsCsv(null)).toBe("");
  });
});

describe("collection CSV", () => {
  it("uses the Filmory header, including year, condition and the collector fields", () => {
    expect(collectionRows([])[0]).toEqual([...FILMORY_CSV_HEADER]);
    expect(FILMORY_CSV_HEADER).toEqual(
      expect.arrayContaining(["Titel", "Jaar", "Soort", "Barcode", "Formaat", "Editie", "Seizoenen", "Aankoopprijs", "Aankoopdatum", "Winkel", "Conditie", "Bekeken", "Uitgeleend aan", "Notitie", "Label", "Regio"]),
    );
  });

  it("round-trips Dutch text, quotes and a comma price", () => {
    const csv = collectionCsv([
      copy({
        title: 'Amélie, "de film"',
        notes: "regel 1\nregel 2",
        purchasePrice: 12.5,
        loanedTo: "Sanne",
        watched: false,
      }),
    ]);
    const table = parseCsv(csv);
    const header = table[0];
    const row = table[1];
    const cell = (name: string) => row[header.indexOf(name)];
    expect(cell("Titel")).toBe('Amélie, "de film"');
    expect(cell("Jaar")).toBe("2021");
    expect(cell("Soort")).toBe("Film");
    expect(cell("Notitie")).toBe("regel 1\nregel 2");
    expect(cell("Aankoopprijs")).toBe("12,50");
    expect(cell("Conditie")).toBe("Nieuw");
    expect(cell("Bekeken")).toBe("nee");
    expect(cell("Uitgeleend aan")).toBe("Sanne");
    expect(cell("Label")).toBe("Warner");
    expect(cell("Regio")).toBe("B");
    expect(cell("Audio")).toBe("EN, DE");
  });

  it("marks a series and leaves an unknown year blank", () => {
    const table = parseCsv(collectionCsv([copy({ title: "Game of Thrones", year: null, tmdbId: -1399, seasons: [1, 2, 3], barcode: "" })]));
    const header = table[0];
    const row = table[1];
    expect(row[header.indexOf("Soort")]).toBe("Serie");
    expect(row[header.indexOf("Seizoenen")]).toBe("1-3");
    expect(row[header.indexOf("Jaar")]).toBe("");
    expect(row[header.indexOf("Barcode")]).toBe("");
  });

  it("is recognised again by the import column detector", () => {
    const header = collectionRows([])[0];
    expect(detectColumns(header)).toMatchObject({
      title: 0,
      year: 1,
      kind: 2,
      seasons: 3,
      barcode: 4,
      format: 5,
      edition: 6,
      label: 8,
      region: 9,
      watched: 12,
      notes: 16,
      condition: 18,
      loanedTo: 19,
      price: 21,
      purchaseDate: 22,
      shop: 23,
    });
  });
});
