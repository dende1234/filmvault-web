import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n/locale-provider";
import { nl } from "@/lib/i18n/nl";
import { emptyMeta, type NormalizedMeta } from "@/lib/metadata-suggestion";
import { ReleaseSuggestForm } from "@/components/release-suggest-form";
import { MetadataSuggestionsClient } from "@/components/admin/metadata-suggestions-client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, replace() {} }) }));
vi.mock("sonner", () => ({ toast: { success() {}, error() {} } }));
vi.mock("@/actions/metadata-suggestions", () => ({
  submitMetadataSuggestion: vi.fn(),
  reviewMetadataSuggestion: vi.fn(),
}));

const current: NormalizedMeta = {
  cut: null,
  label: "Criterion",
  region: "B",
  audio_languages: ["nl"],
  subtitle_languages: [],
};

function page(signedIn: boolean, meta: NormalizedMeta = current) {
  return renderToStaticMarkup(
    <LocaleProvider dict={nl} locale="nl">
      <ReleaseSuggestForm signedIn={signedIn} barcode="8712345678901" format="Blu-ray" current={meta} pending={null} />
    </LocaleProvider>,
  );
}

describe("release suggestion form", () => {
  it("sends signed-out visitors to login with the release as the return path", () => {
    const html = page(false);
    expect(html).toContain("Vul aan of meld een fout");
    expect(html).toContain('href="/login?next=%2Fuitgave%2F8712345678901"');
    expect(html).toContain("Inloggen om aan te vullen");
    expect(html).not.toContain("Voorstel versturen");
  });

  it("prefills the catalogue and keeps an unchanged suggestion from being sent", () => {
    const html = page(true);
    expect(html).toContain("Criterion");
    expect(html).toContain("disabled");
    expect(html).toContain("Voorstel versturen");
    expect(html).toContain("Pas minstens één veld aan");
  });

  it("shows the admin the current catalogue value beside the suggestion", () => {
    const html = renderToStaticMarkup(
      <LocaleProvider dict={nl} locale="nl">
        <MetadataSuggestionsClient
          items={[{
            id: "20000000-0000-4000-8000-000000000009",
            barcode: "8712345678901",
            note: "Belgische uitgave",
            createdAt: "2026-12-18T12:00:00.000Z",
            authorName: "Sam",
            current: { ...emptyMeta(), region: "Free", label: "Old" },
            proposed: { ...emptyMeta(), region: "Regiovrij", label: "Criterion", audio_languages: ["nl"] },
            changed: ["region", "label", "audio_languages"],
            mixed: false,
          }]}
        />
      </LocaleProvider>,
    );
    expect(html).toContain("Nu in de catalogus");
    expect(html).toContain("Voorstel");
    expect(html).toContain("Free");
    expect(html).toContain("Regiovrij");
    expect(html).toContain("Goedkeuren");
    expect(html).toContain("Afwijzen");
    expect(html).toContain("Belgische uitgave");
    expect(html).toContain('href="/uitgave/8712345678901"');
  });
});
