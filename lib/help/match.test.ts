import { describe, expect, it } from "vitest";
import { HELP_ENTRIES } from "@/lib/help/faq";
import { matchHelp, tokenize } from "@/lib/help/match";

describe("tokenize", () => {
  it("lowercases, strips accents and maps synonyms", () => {
    // "Blu-ray" is folded into the synonym "format".
    expect(tokenize("Héé, Blu-ray!")).toEqual(["hee", "format"]);
  });
});

describe("matchHelp", () => {
  it("answers common questions from the knowledge base", () => {
    for (const q of ["Hoe exporteer ik mijn collectie?", "how do I export my collection", "barcode scannen"]) {
      expect(matchHelp(q, HELP_ENTRIES).length, q).toBeGreaterThan(0);
    }
  });

  it("answers questions about the newer features", () => {
    const cases: [string, string][] = [
      ["Waar kan ik deze film streamen?", "streaming"],
      ["kan ik mijn verlanglijst delen", "wishlist-share"],
      ["aankoopprijs bijhouden voor de verzekering", "value"],
      ["collectie vergelijken met een vriend", "compare-friend"],
      ["werkt de winkelmodus offline", "shop-offline"],
      ["welke 4k releases komen eraan", "release-calendar"],
      ["kan ik pushmeldingen krijgen", "email-notifications"],
      ["films te ruil aanbieden", "trade"],
      ["statistieken van mijn collectie", "statistics"],
      ["waar staat deze film in de kast", "shelf-location"],
      ["meerdere films tegelijk aanpassen", "bulk-edit"],
      ["hoe maak ik een slimme collectie", "smart-collections"],
      ["barcode uit een foto lezen", "barcode-photo"],
      ["kan ik mijn my movies xml importeren", "import-csv"],
      ["per ongeluk verwijderd, ongedaan maken", "delete-copy"],
      ["al mijn gegevens downloaden", "data-download"],
      ["kan ik later een barcode toevoegen aan een film", "barcode-later"],
      ["wat zullen we vanavond kijken", "tonight"],
      ["fout in het label van een uitgave melden", "release-metadata"],
      ["titelpagina met alle fysieke uitgaven", "title-releases"],
    ];
    for (const [q, id] of cases) expect(matchHelp(q, HELP_ENTRIES)[0]?.entry.id, q).toBe(id);
  });

  it("tolerates a small typo", () => {
    expect(matchHelp("exporteeren", HELP_ENTRIES).length).toBeGreaterThan(0);
  });

  it("finds nothing for unrelated text", () => {
    expect(matchHelp("xyzzy plugh", HELP_ENTRIES)).toEqual([]);
  });

  it("every entry has both languages", () => {
    for (const e of HELP_ENTRIES) {
      expect(e.q.nl && e.q.en && e.a.nl && e.a.en, e.id).toBeTruthy();
    }
  });
});
