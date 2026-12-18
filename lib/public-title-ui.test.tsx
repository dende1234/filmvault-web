import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TitleReleases } from "@/components/title-releases";
import { getDictionary } from "@/lib/i18n/dictionary";
import { toPublicRelease, type PublicBarcodeRow } from "@/lib/public-release";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const row = (over: Partial<PublicBarcodeRow>): PublicBarcodeRow => ({
  id: "1",
  barcode: "8712345678906",
  tmdb_movie_id: -1399,
  type: "Blu-ray",
  editie: "Normaal",
  is_box: false,
  box_group_id: null,
  box_name: null,
  ...over,
});

describe("title release comparison", () => {
  const releases = [
    toPublicRelease([
      row({ barcode: "8712345678907", type: "DVD", editie: "Steelbook", region: "B", seasons: [1] }),
    ])!,
    toPublicRelease([
      row({
        barcode: "8712345678906",
        type: "4K Ultra HD",
        editie: "Normaal",
        region: "Regiovrij",
        audio_languages: ["nl", "en"],
        subtitle_languages: ["nl"],
        seasons: [1, 2, 3],
        label: "Warner",
      }),
    ])!,
  ];

  it("renders a Dutch comparison with the 4K release first and a link per barcode", () => {
    const html = renderToStaticMarkup(
      <TitleReleases releases={releases} titleId={-1399} series locale="nl" dict={getDictionary("nl")} caption="Bekende fysieke uitgaven" />,
    );
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    expect(table.indexOf("8712345678906")).toBeLessThan(table.indexOf("8712345678907"));
    expect(html).toContain('href="/uitgave/8712345678906"');
    expect(html).toContain('href="/uitgave/8712345678907"');
    expect(html).toContain("Regiovrij");
    expect(html).toContain("Regio B");
    expect(html).toContain("S1–3");
    expect(html).toContain("Nederlands");
    expect(html).toContain("Warner");
    expect(html).toContain("Bekijk uitgave");
    expect(html).not.toContain("media_kind");
    expect(html).toContain("<h3");
  });

  it("uses the English names for region free and the standard edition", () => {
    const html = renderToStaticMarkup(
      <TitleReleases releases={releases} titleId={-1399} series locale="en" dict={getDictionary("en")} caption="Known physical releases" />,
    );
    expect(html).toContain("Region free");
    expect(html).toContain("Standard");
    expect(html).toContain("View release");
    expect(html).toContain("Dutch");
  });
});
