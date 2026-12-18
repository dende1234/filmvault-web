import { describe, expect, it } from "vitest";
import { FILMORY_CSV_HEADER } from "@/lib/collection-export";
import {
  detectColumns,
  detectRatingScale,
  normalizeCondition,
  normalizeEdition,
  normalizeFormat,
  normalizeKind,
  normalizeRating,
  normalizeWatched,
  normalizeYear,
  primaryTitle,
  splitBoxTitle,
} from "@/lib/import-mapping";

const TYPES = ["DVD", "Blu-ray", "4K Ultra HD"];

describe("normalizeFormat / normalizeEdition", () => {
  it("maps free text to known names", () => {
    expect(normalizeFormat("bluray", TYPES)).toBe("Blu-ray");
    expect(normalizeFormat("4K UHD", TYPES)).toBe("4K Ultra HD");
    expect(normalizeFormat("dvd", TYPES)).toBe("DVD");
    expect(normalizeFormat("laserdisc", TYPES)).toBeNull();
    expect(normalizeFormat("", TYPES)).toBeNull();
    expect(normalizeEdition("steelbook", ["Normaal", "Steelbook"])).toBe("Steelbook");
  });
});

describe("detectColumns", () => {
  it("finds purchase columns next to the others", () => {
    expect(detectColumns(["Titel", "Aankoopprijs", "Winkel", "Aankoopdatum", "Datum bekeken", "Barcode"])).toEqual({
      title: 0,
      price: 1,
      shop: 2,
      purchaseDate: 3,
      watchedOn: 4,
      barcode: 5,
    });
  });

  it("reads Filmory's own export, and leaves collection name, tags and added-on unused", () => {
    const mapping = detectColumns([...FILMORY_CSV_HEADER]);
    expect(mapping).toMatchObject({
      title: 0,
      year: 1,
      kind: 2,
      seasons: 3,
      barcode: 4,
      format: 5,
      edition: 6,
      cut: 7,
      label: 8,
      region: 9,
      audio: 10,
      subtitles: 11,
      watched: 12,
      rating: 13,
      box: 14,
      notes: 16,
      condition: 18,
      loanedTo: 19,
      price: 21,
      purchaseDate: 22,
      shop: 23,
      location: 24,
    });
    expect(Object.values(mapping)).not.toContain(FILMORY_CSV_HEADER.indexOf("Collecties"));
    expect(Object.values(mapping)).not.toContain(FILMORY_CSV_HEADER.indexOf("Tags"));
    expect(Object.values(mapping)).not.toContain(FILMORY_CSV_HEADER.indexOf("Toegevoegd op"));
  });

  it("reads a Blu-ray.com filmography export and a collector sheet", () => {
    expect(
      detectColumns(["Title", "Year", "Country", "Rated", "Runtime", "Genre", "IMDB", "Director", "Cast", "Overview", "Blu-ray.com URL"]),
    ).toEqual({ title: 0, year: 1, imdbId: 6 });
    expect(
      detectColumns(["Title", "Year", "Format", "Region", "Barcode", "Studio", "Edition", "Notes", "Condition", "Purchase Price"]),
    ).toEqual({
      title: 0,
      year: 1,
      format: 2,
      region: 3,
      barcode: 4,
      label: 5,
      edition: 6,
      notes: 7,
      condition: 8,
      price: 9,
    });
  });

  it("reads a Letterboxd diary and a My Movies CSV", () => {
    expect(detectColumns(["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"])).toEqual({
      title: 1,
      year: 2,
      rating: 4,
      watchedOn: 7,
    });
    expect(
      detectColumns(["Title", "Original Title", "Year", "Media Type", "Barcode", "Location", "Purchase Date", "Purchase Price", "Notes", "Loaned To"]),
    ).toEqual({
      title: 0,
      year: 2,
      format: 3,
      barcode: 4,
      location: 5,
      purchaseDate: 6,
      price: 7,
      notes: 8,
      loanedTo: 9,
    });
  });

  it("reads a generic Dutch spreadsheet", () => {
    expect(detectColumns(["Film", "Jaar", "EAN", "Drager", "Editie", "Gezien", "Prijs", "Conditie", "Notitie"])).toEqual({
      title: 0,
      year: 1,
      barcode: 2,
      format: 3,
      edition: 4,
      watched: 5,
      price: 6,
      condition: 7,
      notes: 8,
    });
  });
});

describe("cells", () => {
  it("reads kind, watched and year", () => {
    expect(normalizeKind("serie")).toBe("tv");
    expect(normalizeKind("film")).toBe("movie");
    expect(normalizeWatched("ja")).toBe(true);
    expect(normalizeWatched("")).toBe(false);
    expect(normalizeCondition("Nieuw")).toBe("Nieuw");
    expect(normalizeCondition("used")).toBe("Gebruikt");
    expect(normalizeCondition("damaged")).toBe("Beschadigd");
    expect(normalizeCondition("minty")).toBeNull();
    expect(normalizeYear("released 1999-03-31")).toBe("1999");
  });

  it("splits a box written in one cell", () => {
    expect(splitBoxTitle("LOTR • The Fellowship • The Two Towers")).toEqual({
      boxName: "LOTR",
      titles: ["The Fellowship", "The Two Towers"],
    });
    expect(splitBoxTitle("Alien - Director's Cut")).toBeNull();
    expect(primaryTitle("Seven Pounds\nSept Vies")).toBe("Seven Pounds");
  });

  it("detects the rating scale and converts to 0-5", () => {
    expect(detectRatingScale(["4", "5", "3.5"])).toBe(5);
    expect(detectRatingScale(["8", "10"])).toBe(10);
    expect(normalizeRating("8", 10)).toBe(4);
  });
});
