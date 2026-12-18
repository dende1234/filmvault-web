import { isValidEanUpc } from "@/lib/barcode";
import { isSeries } from "@/lib/titles";

/** Columns a public visitor may read from `barcodes`. No member data lives here. */
export const PUBLIC_BARCODE_COLUMNS = [
  "id",
  "barcode",
  "tmdb_movie_id",
  "type",
  "editie",
  "seasons",
  "is_box",
  "box_group_id",
  "box_name",
  "created_at",
  "cut",
  "label",
  "region",
  "audio_languages",
  "subtitle_languages",
] as const;

/** Same list without barcode_release_meta.sql columns, for the fallback select. */
export const PUBLIC_BARCODE_COLUMNS_BASE = PUBLIC_BARCODE_COLUMNS.filter(
  (column) => !["cut", "label", "region", "audio_languages", "subtitle_languages"].includes(column),
);

export function publicBarcodeSelect(withMeta: boolean): string {
  return (withMeta ? PUBLIC_BARCODE_COLUMNS : PUBLIC_BARCODE_COLUMNS_BASE).join(", ");
}

/** `/uitgave/8712345678901` — one EAN, including a box whose films share it. */
export function releasePath(barcode: string): string {
  return `/uitgave/${encodeURIComponent(barcode)}`;
}

export function isReleaseBarcode(code: string): boolean {
  return /^[0-9A-Za-z]{4,32}$/.test(code);
}

export type PublicBarcodeRow = {
  id: string;
  barcode: string;
  tmdb_movie_id: number;
  type: string;
  editie: string;
  seasons?: number[] | null;
  is_box: boolean;
  box_group_id: string | null;
  box_name: string | null;
  created_at?: string | null;
  cut?: string | null;
  label?: string | null;
  region?: string | null;
  audio_languages?: string[] | null;
  subtitle_languages?: string[] | null;
};

export type PublicFilm = { tmdbId: number; seasons: number[] | null };

/** One physical release. Several rows share an EAN when it is a box. */
export type PublicRelease = {
  barcode: string;
  type: string;
  editie: string;
  isBox: boolean;
  boxName: string | null;
  boxGroupId: string | null;
  cut: string | null;
  label: string | null;
  region: string | null;
  audio: string[];
  subtitles: string[];
  films: PublicFilm[];
};

function firstText(values: (string | null | undefined)[]): string | null {
  return values.find((value) => !!value?.trim())?.trim() ?? null;
}

function firstList(values: (string[] | null | undefined)[]): string[] {
  return values.find((value) => (value?.length ?? 0) > 0) ?? [];
}

export function toPublicRelease(rows: PublicBarcodeRow[]): PublicRelease | null {
  if (rows.length === 0) return null;
  const films = new Map<number, PublicFilm>();
  for (const row of rows) {
    if (!films.has(row.tmdb_movie_id)) {
      films.set(row.tmdb_movie_id, { tmdbId: row.tmdb_movie_id, seasons: row.seasons?.length ? [...row.seasons] : null });
    }
  }
  const first = rows[0];
  return {
    barcode: first.barcode,
    type: first.type,
    editie: first.editie,
    isBox: rows.some((row) => row.is_box) || films.size > 1,
    boxName: firstText(rows.map((row) => row.box_name)),
    boxGroupId: rows.find((row) => row.box_group_id)?.box_group_id ?? null,
    cut: firstText(rows.map((row) => row.cut)),
    label: firstText(rows.map((row) => row.label)),
    region: firstText(rows.map((row) => row.region)),
    audio: firstList(rows.map((row) => row.audio_languages)),
    subtitles: firstList(rows.map((row) => row.subtitle_languages)),
    films: Array.from(films.values()),
  };
}

/** Keeps the first-seen barcode order (catalogue paging relies on it). */
export function groupPublicReleases(rows: PublicBarcodeRow[]): PublicRelease[] {
  const grouped = new Map<string, PublicBarcodeRow[]>();
  const order: string[] = [];
  for (const row of rows) {
    if (!grouped.has(row.barcode)) {
      grouped.set(row.barcode, []);
      order.push(row.barcode);
    }
    grouped.get(row.barcode)!.push(row);
  }
  return order.flatMap((code) => {
    const release = toPublicRelease(grouped.get(code) ?? []);
    return release ? [release] : [];
  });
}

export type ReleaseTitleInfo = {
  tmdbId: number;
  name: string;
  overview: string | null;
  year: string | null;
  /** Absolute poster URL for Open Graph and JSON-LD. */
  image: string | null;
  /** TMDB poster path for the in-app Poster component. */
  posterPath: string | null;
};

/** True when the public release has no label, region, audio or subtitles.
 * Cut is separate: a known cut does not fill in those four. */
export function releaseDetailsMissing(release: Pick<PublicRelease, "label" | "region" | "audio" | "subtitles">): boolean {
  return !release.label?.trim() && !release.region?.trim() && release.audio.length === 0 && release.subtitles.length === 0;
}

export function gtinProps(code: string): Record<string, string> {
  if (!isValidEanUpc(code)) return {};
  if (code.length === 13) return { gtin13: code };
  if (code.length === 12) return { gtin12: code };
  if (code.length === 8) return { gtin8: code };
  return {};
}

function property(name: string, value: string) {
  return { "@type": "PropertyValue", name, value };
}

/** Schema.org Product for one EAN, linked to Movie or TVSeries. */
export function releaseJsonLd(release: PublicRelease, titles: ReleaseTitleInfo[], canonical: string) {
  const creative = titles.map((title) => {
    const film = release.films.find((item) => item.tmdbId === title.tmdbId);
    const seasons = (film?.seasons ?? []).filter((season) => season > 0);
    return {
      "@type": isSeries(title.tmdbId) ? "TVSeries" : "Movie",
      name: title.name,
      ...(title.overview ? { description: title.overview } : {}),
      ...(title.year ? { datePublished: title.year } : {}),
      ...(title.image ? { image: title.image } : {}),
      ...(isSeries(title.tmdbId) && seasons.length > 0 ? { numberOfSeasons: seasons.length } : {}),
    };
  });
  const joined = titles.map((title) => title.name).filter(Boolean).join(" + ");
  const headline = release.isBox ? (release.boxName ?? (joined || release.barcode)) : (titles[0]?.name ?? release.barcode);
  const specs = [
    property("Format", release.type),
    release.editie && release.editie !== "Normaal" ? property("Edition", release.editie) : null,
    release.region ? property("Region", release.region) : null,
    release.cut ? property("Cut", release.cut) : null,
    release.audio.length ? property("Audio languages", release.audio.join(", ")) : null,
    release.subtitles.length ? property("Subtitles", release.subtitles.join(", ")) : null,
  ].filter((item) => item !== null);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${headline} (${release.type})`,
    sku: release.barcode,
    category: release.type,
    url: canonical,
    ...(titles[0]?.image ? { image: titles[0].image } : {}),
    ...(release.label ? { brand: { "@type": "Brand", name: release.label } } : {}),
    ...gtinProps(release.barcode),
    ...(specs.length ? { additionalProperty: specs } : {}),
    ...(creative.length === 1 ? { isRelatedTo: creative[0] } : {}),
    ...(creative.length > 1 ? { isRelatedTo: creative } : {}),
  };
}

export function clipText(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function yearFromDate(date: string | null | undefined): string | null {
  const year = date?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? year : null;
}
