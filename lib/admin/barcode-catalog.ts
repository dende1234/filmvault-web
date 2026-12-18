import type { BarcodeCatalogUpdate } from "@/lib/validation";
import { isMissingError } from "@/lib/admin/migrations";
import { normalizeBarcode } from "@/lib/barcode";
import { cleanLanguages } from "@/lib/copy-details";
import { normalizeSeasons } from "@/lib/seasons";

/** One page of the admin barcode catalogue. ~877 rows today; keep each
 * request well under PostgREST's 1000-row cap. */
export const CATALOG_PAGE_SIZE = 24;

export type CatalogKind = "" | "movie" | "tv";

export type CatalogQuery = {
  q: string;
  type: string;
  editie: string;
  kind: CatalogKind;
  /** Rows missing label, region, audio or subtitles. */
  missingMeta: boolean;
  page: number;
};

/** Release fields the "Mist metadata" filter treats as required. `cut` stays optional. */
export const MISSING_META_FIELDS = ["label", "region", "audio_languages", "subtitle_languages"] as const;

export type MissingMetaField = (typeof MISSING_META_FIELDS)[number];

/** Columns an admin may write on `public.barcodes`. `media_kind` is generated
 * from `tmdb_movie_id` and must never be sent. Release columns are included
 * only when that migration is present. */
const BASE_COLUMNS = ["barcode", "tmdb_movie_id", "type", "editie", "seasons", "is_box", "box_name", "box_group_id"] as const;
export const RELEASE_META_COLUMNS = ["cut", "label", "region", "audio_languages", "subtitle_languages"] as const;

export type ReleaseMetaColumn = (typeof RELEASE_META_COLUMNS)[number];

export type ReleaseMeta = {
  cut: string | null;
  label: string | null;
  region: string | null;
  audio_languages: string[] | null;
  subtitle_languages: string[] | null;
};

export type SeasonChoice = { seasonNumber: number; name: string; episodeCount: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** PostgREST's `or()` uses `, ( ) * \` as syntax. Spaces become `*` so
 * "lord of" matches "lord of the rings" without breaking the filter. */
export function catalogSearchTerm(raw: string): string {
  return raw.replace(/[,()*%\\.:"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function catalogPage(raw: string | undefined): number {
  const page = Number(raw);
  if (!Number.isInteger(page) || page < 0) return 0;
  return Math.min(page, 10_000);
}

export function parseCatalogQuery(sp: {
  q?: string;
  type?: string;
  editie?: string;
  kind?: string;
  meta?: string;
  page?: string;
}): CatalogQuery {
  const kind: CatalogKind = sp.kind === "movie" || sp.kind === "tv" ? sp.kind : "";
  return {
    q: catalogSearchTerm(sp.q ?? ""),
    type: (sp.type ?? "").trim().slice(0, 80),
    editie: (sp.editie ?? "").trim().slice(0, 120),
    kind,
    missingMeta: sp.meta === "missing",
    page: catalogPage(sp.page),
  };
}

export function catalogHasFilters(query: CatalogQuery): boolean {
  return Boolean(query.q || query.type || query.editie || query.kind || query.missingMeta);
}

export function catalogListHref(query: CatalogQuery): string {
  const sp = new URLSearchParams();
  if (query.q) sp.set("q", query.q);
  if (query.type) sp.set("type", query.type);
  if (query.editie) sp.set("editie", query.editie);
  if (query.kind) sp.set("kind", query.kind);
  if (query.missingMeta) sp.set("meta", "missing");
  if (query.page > 0) sp.set("page", String(query.page));
  const s = sp.toString();
  return s ? `/admin/manage-films?${s}` : "/admin/manage-films";
}

/** Public release page for one EAN. Null when the row has no barcode yet. */
export function releasePageHref(barcode: string | null | undefined): string | null {
  const code = barcode?.trim() ?? "";
  if (!code) return null;
  return `/uitgave/${encodeURIComponent(code)}`;
}

export function catalogEditHref(id: string, query: CatalogQuery): string {
  const list = catalogListHref(query);
  const search = list.split("?")[1];
  return search ? `/admin/manage-films/${id}?${search}` : `/admin/manage-films/${id}`;
}

/** A long digit string is a barcode, not a title. Anything else with at
 * least two characters is also looked up as a film or series title. */
export function shouldSearchTitles(q: string): boolean {
  if (q.length < 2) return false;
  return !/^\d{8,}$/.test(q.replace(/ /g, ""));
}

/** Movie results are positive TMDB ids. Series results may already be the
 * stored negative title id (`tvToSummary`) or a raw positive tv id. */
export function catalogueTitleIds(movies: { id: number }[], shows: { id: number }[]): number[] {
  const ids = new Set<number>();
  for (const movie of movies) {
    if (Number.isInteger(movie.id) && movie.id > 0) ids.add(movie.id);
  }
  for (const show of shows) {
    if (!Number.isInteger(show.id) || show.id === 0) continue;
    ids.add(show.id < 0 ? show.id : -show.id);
  }
  return [...ids];
}

export function mergeTitleIds(...groups: number[][]): number[] {
  const ids = new Set<number>();
  for (const group of groups) {
    for (const id of group) {
      if (Number.isInteger(id) && id !== 0) ids.add(id);
    }
  }
  return [...ids].slice(0, 200);
}

function likeValue(term: string): string {
  return `*${term.replace(/ /g, "*")}*`;
}

/** `or()` fragment for a catalogue search. Null when there is nothing to match. */
export function catalogOrFilter(q: string, titleIds: number[]): string | null {
  const parts: string[] = [];
  if (q) {
    const like = likeValue(q);
    parts.push(`barcode.ilike.${like}`, `box_name.ilike.${like}`);
    const code = normalizeBarcode(q).replace(/[,()*%\\.:"]/g, "").slice(0, 64);
    if (/^\d{4,}$/.test(code) && !q.replace(/ /g, "").includes(code)) parts.push(`barcode.ilike.*${code}*`);
  }
  const ids = mergeTitleIds(titleIds);
  if (ids.length) parts.push(`tmdb_movie_id.in.(${ids.join(",")})`);
  return parts.length ? parts.join(",") : null;
}

export function releaseYear(date: string | null | undefined): string | null {
  const year = date?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? year : null;
}

function blankText(value: string | null | undefined): boolean {
  return !value?.trim();
}

function blankLanguages(value: string[] | null | undefined): boolean {
  return !value?.some((item) => item.trim());
}

/** Which of label, region, audio and subtitles are null or empty.
 * Whitespace-only text and language lists of blank codes count as empty.
 * `cut` is not included. */
export function missingReleaseMetaFields(row: {
  label?: string | null;
  region?: string | null;
  audio_languages?: string[] | null;
  subtitle_languages?: string[] | null;
}): MissingMetaField[] {
  const missing: MissingMetaField[] = [];
  if (blankText(row.label)) missing.push("label");
  if (blankText(row.region)) missing.push("region");
  if (blankLanguages(row.audio_languages)) missing.push("audio_languages");
  if (blankLanguages(row.subtitle_languages)) missing.push("subtitle_languages");
  return missing;
}

/** PostgREST `or` filter: a row is incomplete when any required release field
 * is null or empty. Text uses `is.null` and `eq.` (empty string). Language
 * arrays use `is.null` and `eq.{}`. Saves already store blanks as null, so
 * this matches `missingReleaseMetaFields` for rows the catalogue writes. */
export function missingReleaseMetaFilter(): string {
  return [
    "label.is.null",
    "label.eq.",
    "region.is.null",
    "region.eq.",
    "audio_languages.is.null",
    "audio_languages.eq.{}",
    "subtitle_languages.is.null",
    "subtitle_languages.eq.{}",
  ].join(",");
}

/** The missing-metadata query touches columns from barcode_release_meta.sql.
 * A missing column is the "migration not applied" state, not a crash.
 * Any other error is thrown. */
export function catalogMetaFallback(error: { code?: string } | null | undefined): "ok" | "unavailable" | "throw" {
  if (!error) return "ok";
  return isMissingError(error) ? "unavailable" : "throw";
}

export function hasReleaseMeta(input: object): boolean {
  return RELEASE_META_COLUMNS.some((key) => Object.prototype.hasOwnProperty.call(input, key));
}

function blank(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

/** The exact object passed to `.update()`. Films always clear `seasons`
 * (the check constraint rejects seasons on a positive id). A box without
 * a group id gets `newBoxGroupId`. */
export function catalogUpdateBody(
  input: BarcodeCatalogUpdate,
  options: { releaseMeta: boolean; newBoxGroupId: string },
): Record<string, unknown> {
  const series = input.tmdb_movie_id < 0;
  const seasons = series ? normalizeSeasons(input.seasons) : [];
  const body: Record<string, unknown> = {
    barcode: normalizeBarcode(input.barcode),
    tmdb_movie_id: input.tmdb_movie_id,
    type: input.type,
    editie: input.editie,
    seasons: seasons.length ? seasons : null,
    is_box: input.is_box,
    box_name: input.is_box ? blank(input.box_name) : null,
    box_group_id: input.is_box ? (input.box_group_id ?? options.newBoxGroupId) : null,
  };
  if (options.releaseMeta) {
    body.cut = blank(input.cut);
    body.label = blank(input.label);
    body.region = blank(input.region);
    body.audio_languages = cleanLanguages(input.audio_languages);
    body.subtitle_languages = cleanLanguages(input.subtitle_languages);
  }
  for (const key of Object.keys(body)) {
    if (!BASE_COLUMNS.includes(key as (typeof BASE_COLUMNS)[number]) && !RELEASE_META_COLUMNS.includes(key as ReleaseMetaColumn)) {
      delete body[key];
    }
  }
  return body;
}

/** TMDB seasons plus any numbers already stored, so a season TMDB no longer
 * lists stays visible and selected. Specials (0) stay last. */
export function mergeSeasonOptions(fromTmdb: SeasonChoice[], stored: number[] | null | undefined): SeasonChoice[] {
  const byNumber = new Map<number, SeasonChoice>();
  for (const season of fromTmdb) {
    if (Number.isInteger(season.seasonNumber) && season.seasonNumber >= 0) byNumber.set(season.seasonNumber, season);
  }
  for (const season of normalizeSeasons(stored)) {
    if (!byNumber.has(season)) {
      byNumber.set(season, { seasonNumber: season, name: season === 0 ? "Specials" : `S${season}`, episodeCount: 0 });
    }
  }
  return [...byNumber.values()].sort((a, b) => (a.seasonNumber === 0 ? 1 : b.seasonNumber === 0 ? -1 : a.seasonNumber - b.seasonNumber));
}
