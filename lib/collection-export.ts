/** One row of the Filmory collection CSV. Same column names as the import,
 * so a member can export and read the file back in. */

import { toCsv } from "@/lib/csv";
import { normalizeSeasons } from "@/lib/seasons";
import { isSeries } from "@/lib/titles";

export const FILMORY_CSV_HEADER = [
  "Titel",
  "Jaar",
  "Soort",
  "Seizoenen",
  "Barcode",
  "Formaat",
  "Editie",
  "Cut",
  "Label",
  "Regio",
  "Audio",
  "Ondertitels",
  "Bekeken",
  "Rating",
  "Box",
  "Collecties",
  "Notitie",
  "Tags",
  "Conditie",
  "Uitgeleend aan",
  "Toegevoegd op",
  "Aankoopprijs",
  "Aankoopdatum",
  "Winkel",
  "Plek",
] as const;

export type ExportCopy = {
  title: string;
  /** Release year when known (TMDB). Blank in the file otherwise. */
  year: string | null;
  tmdbId: number;
  barcode: string | null;
  format: string;
  edition: string;
  seasons: number[] | null;
  purchasePrice: number | null;
  purchaseDate: string | null;
  purchaseShop: string | null;
  condition: string | null;
  watched: boolean;
  loanedTo: string | null;
  notes: string | null;
  label: string | null;
  region: string | null;
  cut: string | null;
  audio: string[] | null;
  subtitles: string[] | null;
  rating: number | null;
  box: string | null;
  collections: string[];
  tags: string[];
  addedAt: string | null;
  location: string | null;
};

/** "1-3, 5, specials" — parseSeasons reads this back. */
export function formatSeasonsCsv(seasons: number[] | null | undefined): string {
  const list = normalizeSeasons(seasons);
  if (list.length === 0) return "";
  const regular = list.filter((s) => s > 0);
  const parts: string[] = [];
  if (regular.length > 0) {
    let start = regular[0];
    let prev = regular[0];
    const flush = () => parts.push(start === prev ? String(start) : `${start}-${prev}`);
    for (let i = 1; i < regular.length; i++) {
      const s = regular[i];
      if (s === prev + 1) prev = s;
      else {
        flush();
        start = prev = s;
      }
    }
    flush();
  }
  if (list.includes(0)) parts.push("specials");
  return parts.join(", ");
}

function csvPrice(value: number | null | undefined): string {
  if (value == null) return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toFixed(2).replace(".", ",");
}

function joined(values: string[] | null | undefined): string {
  return (values ?? []).filter(Boolean).join(", ");
}

export function exportRow(copy: ExportCopy): string[] {
  return [
    copy.title,
    copy.year ?? "",
    isSeries(copy.tmdbId) ? "Serie" : "Film",
    formatSeasonsCsv(copy.seasons),
    copy.barcode ?? "",
    copy.format ?? "",
    copy.edition ?? "",
    copy.cut ?? "",
    copy.label ?? "",
    copy.region ?? "",
    joined(copy.audio?.map((c) => c.toUpperCase())),
    joined(copy.subtitles?.map((c) => c.toUpperCase())),
    copy.watched ? "ja" : "nee",
    copy.rating != null ? String(copy.rating) : "",
    copy.box ?? "",
    copy.collections.join("; "),
    copy.notes ?? "",
    copy.tags.join(", "),
    copy.condition ?? "",
    copy.loanedTo ?? "",
    copy.addedAt ? copy.addedAt.slice(0, 10) : "",
    csvPrice(copy.purchasePrice),
    copy.purchaseDate ?? "",
    copy.purchaseShop ?? "",
    copy.location ?? "",
  ];
}

/** Header plus one row per physical copy. No BOM; the download route adds it. */
export function collectionRows(copies: ExportCopy[]): string[][] {
  return [[...FILMORY_CSV_HEADER], ...copies.map(exportRow)];
}

export function collectionCsv(copies: ExportCopy[]): string {
  return toCsv(collectionRows(copies));
}
