import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrintCollection } from "@/components/print-collection";
import { getDictionary } from "@/lib/i18n/dictionary";
import { LocaleProvider } from "@/lib/i18n/locale-provider";
import { nl } from "@/lib/i18n/nl";
import type { OwnCopy } from "@/lib/collection-copies";
import type { CollectionItem } from "@/types/database";

function copy(partial: Partial<CollectionItem> & Pick<CollectionItem, "id" | "item_group_id" | "movie_title" | "type">): OwnCopy {
  const item: CollectionItem = {
    collection_id: "c1",
    tmdb_movie_id: 1,
    movie_poster: null,
    barcode: "5051888270935",
    added_at: "2024-03-02T00:00:00.000Z",
    rating: null,
    watched: true,
    editie: "Normaal",
    is_box: false,
    box_group_id: null,
    box_name: null,
    personal_note: null,
    loaned_to: null,
    loaned_at: null,
    is_favorite: false,
    tags: [],
    condition: "Nieuw",
    purchase_price: null,
    purchase_date: null,
    region: "B",
    ...partial,
  };
  return { item, collections: ["Favorieten"], collectionIds: ["c1"] };
}

describe("printable insurance report", () => {
  it("shows the backup heading, format counts, total value and the item", () => {
    const html = renderToStaticMarkup(
      <LocaleProvider dict={nl} locale="nl">
        <PrintCollection
          copies={[
            copy({ id: "1", item_group_id: "a", movie_title: "Dune", type: "4K Ultra HD", purchase_price: 24.5, purchase_date: "2024-03-02" }),
            copy({ id: "2", item_group_id: "b", movie_title: "Drive", type: "Blu-ray", barcode: "5060105721625", purchase_price: 10 }),
          ]}
          names={new Map([["c1", "Favorieten"]])}
          collection="c1"
          ownerName="Sanne"
          dict={getDictionary("nl")}
          locale="nl"
        />
      </LocaleProvider>,
    );
    expect(html).toContain("Back-up en inboedelverzekering");
    expect(html).toContain("Collectie-overzicht");
    expect(html).toContain("Aantal per formaat");
    expect(html).toContain("4K Ultra HD");
    expect(html).toContain("Blu-ray");
    expect(html).toContain("Dune");
    expect(html).toContain("Totale aankoopwaarde");
    expect(html).toContain("€");
    expect(html).toContain("34,50");
  });
});
