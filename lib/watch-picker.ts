import { formatParts, matchesFormat, singleFormats } from "@/lib/formats";
import { isSeries } from "@/lib/titles";

/** Runtime buckets for "what to watch tonight".
 * short < 100, standard 100–130 inclusive, long > 130.
 * Unknown or non-positive runtimes match no bucket. */
export type RuntimeBucket = "short" | "standard" | "long";

export type WatchKind = "all" | "movie" | "tv";

/** TMDB facts for one stored title id (film or series). */
export type TitleWatchMeta = {
  tmdbMovieId: number;
  /** Minutes. For a series this is a typical episode length. */
  runtime: number | null;
  year: number | null;
  genreIds: number[];
};

/** One physical copy, as the picker sees it. `watched` is collection_items.watched
 * (mirrored from film_logs). `loanedTo` is collection_items.loaned_to. */
export type WatchCopy = {
  id: string;
  collectionId: string;
  itemGroupId: string;
  tmdbMovieId: number;
  title: string;
  poster: string | null;
  customCoverPath: string | null;
  /** collection_items.type, e.g. "Blu-ray" or "4K Ultra HD + Blu-ray". */
  format: string;
  edition: string;
  watched: boolean;
  loanedTo: string | null;
  runtime: number | null;
  year: number | null;
  genreIds: number[];
};

export type WatchFilters = {
  unwatchedOnly: boolean;
  /** null = any length. */
  runtime: RuntimeBucket | null;
  /** null or empty = any genre. A title matches when it has any of these ids. */
  genreIds: number[] | null;
  /** null = any format. A combo release matches each of its parts. */
  format: string | null;
  kind: WatchKind;
};

export type ShelfPick = {
  /** Copies you can watch tonight: one row per disc that is at home. */
  available: WatchCopy[];
  /** Discs left out only because they are loaned out (and otherwise matched). */
  loanedSkipped: number;
};

export type GenreChoice = { name: string; ids: number[] };

/** A non-empty loaned_to means the disc is at someone else's house. */
export function isLoanedOut(loanedTo: string | null | undefined): boolean {
  return typeof loanedTo === "string" && loanedTo.trim().length > 0;
}

export function runtimeBucket(minutes: number | null | undefined): RuntimeBucket | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 100) return "short";
  if (minutes <= 130) return "standard";
  return "long";
}

/** "2010-07-16" or a series first-air date → 2010. */
export function yearFromReleaseDate(date: string | null | undefined): number | null {
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return Number.isInteger(year) && year >= 1888 && year <= 2100 ? year : null;
}

export function withTitleMeta(copy: WatchCopy, meta: TitleWatchMeta | undefined): WatchCopy {
  if (!meta) return copy;
  return { ...copy, runtime: meta.runtime, year: meta.year, genreIds: meta.genreIds };
}

export function matchesWatchFilters(copy: WatchCopy, filters: WatchFilters): boolean {
  if (filters.unwatchedOnly && copy.watched) return false;
  if (filters.format && !matchesFormat(copy.format, filters.format)) return false;
  if (filters.kind === "movie" && isSeries(copy.tmdbMovieId)) return false;
  if (filters.kind === "tv" && !isSeries(copy.tmdbMovieId)) return false;
  if (filters.runtime && runtimeBucket(copy.runtime) !== filters.runtime) return false;
  if (filters.genreIds && filters.genreIds.length > 0) {
    const want = new Set(filters.genreIds);
    if (!copy.genreIds.some((id) => want.has(id))) return false;
  }
  return true;
}

function groupCopies(copies: WatchCopy[]): Map<string, WatchCopy[]> {
  const groups = new Map<string, WatchCopy[]>();
  for (const copy of copies) {
    const list = groups.get(copy.itemGroupId);
    if (list) list.push(copy);
    else groups.set(copy.itemGroupId, [copy]);
  }
  return groups;
}

/** The row we would open: a copy that is at home, stable when the same disc
 * sits in more than one collection. */
function homeRow(rows: WatchCopy[]): WatchCopy | null {
  const home = rows.filter((row) => !isLoanedOut(row.loanedTo));
  if (home.length === 0) return null;
  home.sort((a, b) => a.id.localeCompare(b.id));
  return home[0] ?? null;
}

/**
 * One suggestion per physical disc (item_group_id). A disc in several
 * collections counts once. A disc with loaned_to set is never suggested;
 * when every row of that disc is loaned and the filters would otherwise
 * match, it is counted in loanedSkipped.
 */
export function shelfForTonight(copies: WatchCopy[], filters: WatchFilters): ShelfPick {
  const available: WatchCopy[] = [];
  let loanedSkipped = 0;
  for (const rows of groupCopies(copies).values()) {
    const home = homeRow(rows);
    if (!home) {
      if (rows.some((row) => matchesWatchFilters(row, filters))) loanedSkipped += 1;
      continue;
    }
    if (matchesWatchFilters(home, filters)) available.push(home);
  }
  available.sort((a, b) => a.title.localeCompare(b.title, "nl") || a.id.localeCompare(b.id));
  return { available, loanedSkipped };
}

/** Title ids of discs that match the shelf filters (format, kind, watched),
 * including discs that are loaned out, so runtime and genre can be resolved
 * before those filters decide. */
export function titleIdsMatchingShelf(copies: WatchCopy[], filters: WatchFilters): number[] {
  const loose: WatchFilters = { ...filters, runtime: null, genreIds: null };
  const ids = new Set<number>();
  for (const rows of groupCopies(copies).values()) {
    if (rows.some((row) => matchesWatchFilters(row, loose))) ids.add(rows[0]!.tmdbMovieId);
  }
  return [...ids].sort((a, b) => a - b);
}

function randomUnit(random: () => number): number {
  const value = random();
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1 - Number.EPSILON;
  return value;
}

/** Index into `length` items. When `avoid` is a real index and there is
 * another option, the result is never `avoid` (the "Nog een keer" re-roll). */
export function pickRandomIndex(length: number, random: () => number = Math.random, avoid?: number): number | null {
  if (length <= 0) return null;
  if (length === 1) return 0;
  const skip = avoid != null && avoid >= 0 && avoid < length ? avoid : null;
  if (skip == null) {
    return Math.min(length - 1, Math.floor(randomUnit(random) * length));
  }
  const span = length - 1;
  const slot = Math.min(span - 1, Math.floor(randomUnit(random) * span));
  return slot >= skip ? slot + 1 : slot;
}

export function pickRandom<T>(items: readonly T[], random: () => number = Math.random, avoidIndex?: number): T | null {
  const index = pickRandomIndex(items.length, random, avoidIndex);
  return index == null ? null : (items[index] ?? null);
}

/** Movie and TV genre lists share a name in one language but not an id.
 * One choice carries every id, so "Actie" matches a film and a series. */
export function mergeGenreChoices(lists: { id: number; name: string }[][]): GenreChoice[] {
  const byName = new Map<string, GenreChoice>();
  for (const list of lists) {
    for (const genre of list) {
      const name = genre.name.trim();
      if (!name || !Number.isInteger(genre.id)) continue;
      const key = name.toLocaleLowerCase("nl");
      const existing = byName.get(key);
      if (!existing) {
        byName.set(key, { name, ids: [genre.id] });
      } else if (!existing.ids.includes(genre.id)) {
        existing.ids.push(genre.id);
        existing.ids.sort((a, b) => a - b);
      }
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

export function genresForKind(
  kind: WatchKind,
  movies: { id: number; name: string }[],
  tv: { id: number; name: string }[],
): GenreChoice[] {
  if (kind === "movie") return mergeGenreChoices([movies]);
  if (kind === "tv") return mergeGenreChoices([tv]);
  return mergeGenreChoices([movies, tv]);
}

export function genreChoiceKey(ids: number[]): string {
  return [...ids].sort((a, b) => a - b).join(",");
}

/** Formats for the dropdown. Known media types win (combos left out, because
 * filtering on "Blu-ray" already includes "4K Ultra HD + Blu-ray"). Without
 * that list, the parts actually on the shelf are used. */
export function shelfFormatOptions(known: string[], copies: { format: string }[]): string[] {
  const singles = singleFormats(known);
  if (singles.length > 0) return singles;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const copy of copies) {
    for (const part of formatParts(copy.format)) {
      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(part);
    }
  }
  return out;
}
