import { format } from "@/lib/i18n/dictionary";
import { gtinProps, releasePath, yearFromDate, type PublicRelease } from "@/lib/public-release";
import { parseTitleId, type TitleKind } from "@/lib/titles";
import { seasonsShort } from "@/lib/seasons";
import { posterUrl } from "@/types/tmdb";

/** Public title pages. `/films` and `/series` stay behind login; these are
 * the canonical, crawlable URLs and follow `/catalogus` and `/uitgave`:
 *   /titel/film/603    a film, positive TMDB movie id
 *   /titel/serie/1399  a series, positive TMDB tv id
 * The stored `tmdb_movie_id` is still negative for a series. The path never
 * carries that sign, so a series and a film cannot share a URL. */

const FILM = "film";
const SERIE = "serie";

export function titleOverviewPath(titleId: number): string | null {
  if (!Number.isInteger(titleId) || titleId === 0) return null;
  const { kind, tmdbId } = parseTitleId(titleId);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  return `/titel/${kind === "tv" ? SERIE : FILM}/${tmdbId}`;
}

/** Null when the segments are not a canonical title URL. */
export function parseTitleOverview(type: string, rawId: string): { titleId: number; kind: TitleKind; tmdbId: number } | null {
  if (type !== FILM && type !== SERIE) return null;
  if (!/^[1-9]\d{0,8}$/.test(rawId)) return null;
  const tmdbId = Number(rawId);
  const kind: TitleKind = type === SERIE ? "tv" : "movie";
  const titleId = kind === "tv" ? -tmdbId : tmdbId;
  return { titleId, kind, tmdbId };
}

/** "Alle 4 uitgaven van The Matrix bekijken", or without a number when this
 * is the only known release (or the count could not be loaded). */
export function allReleasesLabel(name: string, count: number | undefined, plain: string, counted: string): string {
  const clean = name.trim();
  if (typeof count === "number" && count > 1) return format(counted, count, clean);
  return format(plain, clean);
}

/** 4K first, then Blu-ray, DVD, everything else. Standard edition before
 * specials, then the edition name, then the barcode so the order is stable. */
export function formatRank(type: string): number {
  const value = type.toLowerCase();
  if (value.includes("4k") || value.includes("uhd")) return 0;
  if (value.includes("blu")) return 1;
  if (value.includes("dvd")) return 2;
  if (value.includes("vhs")) return 3;
  return 4;
}

export type CatalogTitleLink = {
  titleId: number;
  name: string;
  posterPath: string | null;
  href: string;
};

/** A short row of titles from one catalogue page. Titles with more known
 * releases come first; ties keep the order they first appeared. */
export function popularCatalogTitles(
  releases: { films: { tmdbId: number }[] }[],
  names: ReadonlyMap<number, { name: string; posterPath: string | null }>,
  counts: Readonly<Record<number, number>> = {},
  limit = 6,
): CatalogTitleLink[] {
  const cap = Number.isInteger(limit) && limit > 0 ? limit : 6;
  const seen = new Set<number>();
  const links: (CatalogTitleLink & { order: number })[] = [];
  for (const release of releases) {
    for (const film of release.films) {
      if (seen.has(film.tmdbId)) continue;
      const href = titleOverviewPath(film.tmdbId);
      if (!href) continue;
      seen.add(film.tmdbId);
      const info = names.get(film.tmdbId);
      links.push({
        titleId: film.tmdbId,
        name: info?.name?.trim() || `TMDB #${Math.abs(film.tmdbId)}`,
        posterPath: info?.posterPath ?? null,
        href,
        order: links.length,
      });
    }
  }
  return links
    .sort((a, b) => (counts[b.titleId] ?? 0) - (counts[a.titleId] ?? 0) || a.order - b.order)
    .slice(0, cap)
    .map(({ titleId, name, posterPath, href }) => ({ titleId, name, posterPath, href }));
}

export function sortPublicReleases(releases: PublicRelease[]): PublicRelease[] {
  return [...releases].sort((a, b) => {
    const byFormat = formatRank(a.type) - formatRank(b.type);
    if (byFormat !== 0) return byFormat;
    const byStandard = (a.editie === "Normaal" ? 0 : 1) - (b.editie === "Normaal" ? 0 : 1);
    if (byStandard !== 0) return byStandard;
    const byEdition = a.editie.localeCompare(b.editie, "nl");
    if (byEdition !== 0) return byEdition;
    return a.barcode.localeCompare(b.barcode);
  });
}

export type ReleaseCompareField = "format" | "edition" | "cut" | "label" | "region" | "audio" | "subtitles" | "seasons" | "box";

/** Columns worth showing. Format and edition are always there; the rest only
 * when at least one release has a value. Seasons stay for a series page. */
export function releaseCompareFields(releases: PublicRelease[], series: boolean): ReleaseCompareField[] {
  const fields: ReleaseCompareField[] = ["format", "edition"];
  if (releases.some((release) => !!release.cut?.trim())) fields.push("cut");
  if (releases.some((release) => !!release.label?.trim())) fields.push("label");
  if (releases.some((release) => !!release.region?.trim())) fields.push("region");
  if (releases.some((release) => release.audio.length > 0)) fields.push("audio");
  if (releases.some((release) => release.subtitles.length > 0)) fields.push("subtitles");
  if (series || releases.some((release) => release.films.some((film) => (film.seasons?.length ?? 0) > 0))) fields.push("seasons");
  if (releases.some((release) => release.isBox || !!release.boxName?.trim())) fields.push("box");
  return fields;
}

export type PublicTitleFacts = {
  titleId: number;
  kind: TitleKind;
  name: string;
  overview: string | null;
  year: string | null;
  /** Minutes. For a series this is a typical episode, not the whole show. */
  runtime: number | null;
  seasonCount: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  /** Absolute poster URL for Open Graph and JSON-LD. */
  image: string | null;
  /** False when TMDB did not answer: the page still lists the releases. */
  fromTmdb: boolean;
};

type MovieFactsInput = {
  title?: string | null;
  overview?: string | null;
  release_date?: string | null;
  runtime?: number | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
} | null;

type SeriesFactsInput = {
  name?: string | null;
  overview?: string | null;
  first_air_date?: string | null;
  episode_run_time?: number[] | null;
  number_of_seasons?: number | null;
  seasons?: { season_number: number }[] | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
} | null;

function cleanText(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function fallbackName(titleId: number): string {
  return `TMDB #${Math.abs(titleId)}`;
}

function positiveMinutes(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

export function movieTitleFacts(titleId: number, movie: MovieFactsInput): PublicTitleFacts {
  const name = cleanText(movie?.title);
  return {
    titleId,
    kind: "movie",
    name: name ?? fallbackName(titleId),
    overview: cleanText(movie?.overview),
    year: yearFromDate(movie?.release_date),
    runtime: positiveMinutes(movie?.runtime),
    seasonCount: null,
    posterPath: movie?.poster_path ?? null,
    backdropPath: movie?.backdrop_path ?? null,
    image: posterUrl(movie?.poster_path ?? null, "w500"),
    fromTmdb: !!name,
  };
}

export function seriesTitleFacts(titleId: number, tv: SeriesFactsInput): PublicTitleFacts {
  const name = cleanText(tv?.name);
  const regular = (tv?.seasons ?? []).filter((season) => season.season_number > 0).length;
  const reported = tv?.number_of_seasons;
  const seasonCount = regular > 0 ? regular : typeof reported === "number" && reported > 0 ? reported : null;
  const runtime = positiveMinutes((tv?.episode_run_time ?? []).find((minutes) => minutes > 0));
  return {
    titleId,
    kind: "tv",
    name: name ?? fallbackName(titleId),
    overview: cleanText(tv?.overview),
    year: yearFromDate(tv?.first_air_date),
    runtime,
    seasonCount,
    posterPath: tv?.poster_path ?? null,
    backdropPath: tv?.backdrop_path ?? null,
    image: posterUrl(tv?.poster_path ?? null, "w500"),
    fromTmdb: !!name,
  };
}

/** ISO 8601 duration for schema.org. Minutes only; null when unknown. */
export function isoDuration(minutes: number | null | undefined): string | null {
  const total = positiveMinutes(minutes);
  if (!total) return null;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours && rest) return `PT${hours}H${rest}M`;
  if (hours) return `PT${hours}H`;
  return `PT${rest}M`;
}

function property(name: string, value: string) {
  return { "@type": "PropertyValue" as const, name, value };
}

/** Movie or TVSeries for the title, plus one Product per physical release.
 * The product links to `/uitgave` through `url`. No Offer: Filmory doesn't
 * sell, and an Offer without price and availability is invalid markup. */
export function titleJsonLd(facts: PublicTitleFacts, releases: PublicRelease[], canonical: string) {
  const origin = new URL(canonical).origin;
  const workId = `${canonical}#work`;
  const products = releases.map((release) => {
    const url = `${origin}${releasePath(release.barcode)}`;
    const edition = release.editie && release.editie !== "Normaal" ? `, ${release.editie}` : "";
    const film = release.films.find((item) => item.tmdbId === facts.titleId) ?? release.films[0];
    const seasons = seasonsShort(film?.seasons)?.label;
    const specs = [
      property("Format", release.type),
      release.editie && release.editie !== "Normaal" ? property("Edition", release.editie) : null,
      release.region ? property("Region", release.region) : null,
      release.cut ? property("Cut", release.cut) : null,
      release.label ? property("Label", release.label) : null,
      release.audio.length ? property("Audio languages", release.audio.join(", ")) : null,
      release.subtitles.length ? property("Subtitles", release.subtitles.join(", ")) : null,
      seasons ? property("Seasons", seasons) : null,
      release.boxName ? property("Box", release.boxName) : null,
    ].filter((item) => item !== null);
    return {
      "@type": "Product",
      "@id": `${url}#product`,
      name: `${facts.name} (${release.type}${edition})`,
      sku: release.barcode,
      category: release.type,
      url,
      isRelatedTo: { "@id": workId },
      ...(facts.image ? { image: facts.image } : {}),
      ...(release.label ? { brand: { "@type": "Brand", name: release.label } } : {}),
      ...gtinProps(release.barcode),
      ...(specs.length ? { additionalProperty: specs } : {}),
    };
  });
  const work = {
    "@type": facts.kind === "tv" ? "TVSeries" : "Movie",
    "@id": workId,
    name: facts.name,
    url: canonical,
    ...(facts.overview ? { description: facts.overview } : {}),
    ...(facts.year ? { datePublished: facts.year } : {}),
    ...(facts.image ? { image: facts.image } : {}),
    ...(facts.kind === "movie" && facts.runtime ? { duration: isoDuration(facts.runtime) } : {}),
    ...(facts.kind === "tv" && facts.seasonCount ? { numberOfSeasons: facts.seasonCount } : {}),
    ...(products.length ? { workExample: products.map((product) => ({ "@id": product["@id"] })) } : {}),
  };
  return {
    "@context": "https://schema.org",
    "@graph": [work, ...products],
  };
}

/** Google allows 50_000 URLs in one sitemap. Title pages use whatever room
 * the static pages and the per-barcode pages leave. */
export function sitemapTitleBudget(releaseCount: number, staticCount: number, limit = 49000): number {
  return Math.max(0, limit - releaseCount - staticCount);
}
