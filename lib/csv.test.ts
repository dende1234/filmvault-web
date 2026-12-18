import { describe, expect, it } from "vitest";
import { detectDelimiter, parseCsv, toCsv, toCsvFile, UTF8_BOM } from "@/lib/csv";

describe("toCsv", () => {
  it("leaves plain text and Dutch characters unquoted", () => {
    expect(toCsv([["Amélie", "één", "café"]])).toBe("Amélie,één,café");
  });

  it("quotes commas, semicolons, quotes and newlines", () => {
    expect(toCsv([['Zeg "hoi", vriend', "a;b", "regel 1\nregel 2"]])).toBe(
      '"Zeg ""hoi"", vriend","a;b","regel 1\nregel 2"',
    );
  });

  it("writes empty cells for null and undefined", () => {
    expect(toCsv([["A", null, undefined]])).toBe("A,,");
  });
});

describe("toCsvFile", () => {
  it("starts with a UTF-8 BOM", () => {
    expect(toCsvFile([["Titel"]]).startsWith(UTF8_BOM)).toBe(true);
    expect(toCsvFile([["Titel"]]).slice(1)).toBe("Titel");
  });
});

describe("parseCsv", () => {
  it("round-trips quoted cells, Dutch text and a BOM", () => {
    const rows = [
      ["Titel", "Notitie", "Prijs"],
      ['Amélie, "de film"', "regel 1\nregel 2", "12,50"],
      ["Naïef", "één; twee", ""],
    ];
    expect(parseCsv(toCsvFile(rows))).toEqual(rows);
  });

  it("reads semicolon files from Dutch Excel and strips a BOM", () => {
    const text = `${UTF8_BOM}Titel;Jaar;Notitie\r\nAmélie;2001;"Zeg ""hoi"""\r\n`;
    expect(detectDelimiter(text)).toBe(";");
    expect(parseCsv(text)).toEqual([
      ["Titel", "Jaar", "Notitie"],
      ["Amélie", "2001", 'Zeg "hoi"'],
    ]);
  });

  it("reads tabs and quotes that contain the delimiter", () => {
    expect(parseCsv('Titel\tJaar\n"Dune,\tPart"\t2024')).toEqual([
      ["Titel", "Jaar"],
      ["Dune,\tPart", "2024"],
    ]);
  });
});
