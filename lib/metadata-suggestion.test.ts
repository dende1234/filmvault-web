import { describe, expect, it } from "vitest";
import { metadataSuggestionSchema } from "@/lib/validation";
import {
  aggregateCatalogueMeta,
  formMeta,
  metaDiff,
  prepareSuggestion,
  storedMeta,
  suggestionPatch,
  type NormalizedMeta,
} from "@/lib/metadata-suggestion";
import { applyReturnPath, safeReturnPath } from "@/lib/return-path";

const current: NormalizedMeta = {
  cut: "Theatrical",
  label: "Criterion",
  region: "B",
  audio_languages: ["en"],
  subtitle_languages: ["nl"],
};

describe("prepareSuggestion", () => {
  it("stores region free as Regiovrij and treats an unchanged release as a no-op", () => {
    const same = prepareSuggestion(
      { cut: "Theatrical", label: "Criterion", region: "B", audioLanguages: ["en"], subtitleLanguages: ["nl"], note: "   " },
      current,
    );
    expect(same).toMatchObject({ changed: false, note: null, meta: { region: "B" } });

    const free = prepareSuggestion({ ...current, region: "Free", audioLanguages: current.audio_languages, subtitleLanguages: current.subtitle_languages }, current);
    expect(free).toMatchObject({ changed: true, meta: { region: "Regiovrij" } });
    expect(free?.meta.region).not.toBe("Free");
  });

  it("rejects a language that is not a 2-letter code and a region we cannot read", () => {
    expect(prepareSuggestion({ audioLanguages: ["eng"], subtitleLanguages: [] }, current)).toBeNull();
    expect(prepareSuggestion({ region: "nope" }, current)).toBeNull();
    expect(prepareSuggestion({ cut: "x".repeat(61) }, current)).toBeNull();
  });

  it("keeps a legacy region when it is left unchanged and still drops media_kind", () => {
    const legacy = storedMeta({ cut: null, label: null, region: "Benelux", audio_languages: ["EN", "en"], subtitle_languages: null });
    expect(legacy.audio_languages).toEqual(["en"]);
    const kept = prepareSuggestion({ region: "Benelux", audioLanguages: ["en"] }, legacy);
    expect(kept).toMatchObject({ changed: false, meta: { region: "Benelux" } });

    const parsed = metadataSuggestionSchema.parse({
      cut: "Extended",
      region: "Free",
      media_kind: "tv",
      tmdb_movie_id: -12,
    });
    expect(parsed).not.toHaveProperty("media_kind");
    expect(parsed).not.toHaveProperty("tmdb_movie_id");
    const prepared = prepareSuggestion(parsed, legacy);
    expect(prepared?.meta).toMatchObject({ cut: "Extended", region: "Regiovrij" });
    expect(suggestionPatch(prepared!.meta, prepared!.note)).toEqual({
      cut: "Extended",
      label: null,
      region: "Regiovrij",
      audio_languages: null,
      subtitle_languages: null,
      note: null,
    });
    expect(suggestionPatch(prepared!.meta, null)).not.toHaveProperty("media_kind");
  });

  it("shows Regiovrij in the form when the catalogue still says Free", () => {
    const stored = storedMeta({ region: "Free", audio_languages: ["nl"], subtitle_languages: ["de", "nl"] });
    expect(formMeta(stored).region).toBe("Regiovrij");
    const prepared = prepareSuggestion(
      { region: "Regiovrij", audioLanguages: ["nl"], subtitleLanguages: ["de", "nl"] },
      stored,
    );
    expect(prepared?.changed).toBe(true);
    expect(metaDiff(stored, prepared!.meta)).toEqual(["region"]);
  });

  it("flags mixed catalogue rows and keeps the first filled value", () => {
    const aggregate = aggregateCatalogueMeta([
      { label: "Arrow", region: "B", audio_languages: ["en"] },
      { label: "Criterion", region: "B", audio_languages: ["nl"] },
    ]);
    expect(aggregate.mixed).toBe(true);
    expect(aggregate.current).toMatchObject({ label: "Arrow", region: "B", audio_languages: ["en"] });
  });
});

describe("safeReturnPath", () => {
  it("allows a release page and rejects open redirects", () => {
    expect(safeReturnPath("/uitgave/8712345678901")).toBe("/uitgave/8712345678901");
    expect(applyReturnPath("/uitgave/8712345678901?x=1")).toEqual({ pathname: "/uitgave/8712345678901", search: "?x=1" });
    expect(safeReturnPath("//evil.example")).toBeNull();
    expect(safeReturnPath("https://evil.example")).toBeNull();
    expect(safeReturnPath("/\\evil.example")).toBeNull();
    expect(safeReturnPath("/login")).toBeNull();
    expect(applyReturnPath("https://evil.example")).toEqual({ pathname: "/dashboard", search: "" });
  });
});
