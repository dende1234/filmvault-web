"use server";

import { createPublicClient } from "@/lib/supabase/public";
import { isMissingError } from "@/lib/admin/migrations";
import { normalizeBarcode } from "@/lib/barcode";
import { fetchAll } from "@/lib/supabase/fetch-all";
import {
  groupPublicReleases,
  isReleaseBarcode,
  publicBarcodeSelect,
  toPublicRelease,
  type PublicBarcodeRow,
  type PublicRelease,
} from "@/lib/public-release";
import { sortPublicReleases } from "@/lib/public-title";

const PAGE = 24;
const SITEMAP_CAP = 45000;

type BarcodeQuery = { data: unknown; error: { code?: string } | null };

/** Selects catalogue columns, and retries without the release-meta columns
 * when barcode_release_meta.sql has not been applied yet. */
async function queryBarcodes(build: (columns: string) => PromiseLike<BarcodeQuery>): Promise<PublicBarcodeRow[]> {
  const full = await build(publicBarcodeSelect(true));
  if (!full.error) return (full.data ?? []) as PublicBarcodeRow[];
  if (!isMissingError(full.error)) return [];
  const basic = await build(publicBarcodeSelect(false));
  if (basic.error) return [];
  return (basic.data ?? []) as PublicBarcodeRow[];
}

/** One EAN from the shared catalogue. Null when it is unknown or unreadable. */
export async function getPublicRelease(raw: string): Promise<PublicRelease | null> {
  const barcode = normalizeBarcode(raw);
  if (!isReleaseBarcode(barcode)) return null;
  const supabase = createPublicClient();
  if (!supabase) return null;
  try {
    const rows = await queryBarcodes((columns) => supabase.from("barcodes").select(columns).eq("barcode", barcode).order("tmdb_movie_id"));
    return toPublicRelease(rows);
  } catch {
    return null;
  }
}

/** A page of releases, one card per EAN, in barcode order. */
export async function listPublicReleases(page: number): Promise<{ releases: PublicRelease[]; hasMore: boolean }> {
  const safePage = Number.isInteger(page) && page > 0 ? page : 0;
  const supabase = createPublicClient();
  if (!supabase) return { releases: [], hasMore: false };
  const codes: string[] = [];
  const seen = new Set<string>();
  const need = (safePage + 1) * PAGE + 1;
  let from = 0;
  while (codes.length < need && from < 20000) {
    const { data, error } = await supabase.from("barcodes").select("barcode").order("barcode").range(from, from + 999);
    if (error || !data?.length) break;
    for (const row of data as { barcode: string }[]) {
      if (!row.barcode || seen.has(row.barcode)) continue;
      seen.add(row.barcode);
      codes.push(row.barcode);
    }
    if (data.length < 1000) break;
    from += 1000;
  }
  const slice = codes.slice(safePage * PAGE, (safePage + 1) * PAGE);
  if (slice.length === 0) return { releases: [], hasMore: false };
  const rows = await queryBarcodes((columns) =>
    supabase.from("barcodes").select(columns).in("barcode", slice).order("barcode").order("tmdb_movie_id"),
  );
  const byCode = new Map(groupPublicReleases(rows).map((release) => [release.barcode, release]));
  return {
    releases: slice.flatMap((code) => {
      const release = byCode.get(code);
      return release ? [release] : [];
    }),
    hasMore: codes.length > (safePage + 1) * PAGE,
  };
}

/** Every known physical release of one stored title id (negative for a series).
 * Empty when the title is unknown, the id is unusable, or the catalogue cannot
 * be read. Missing release-meta columns fall back inside queryBarcodes. */
export async function listPublicReleasesForTitle(titleId: number): Promise<PublicRelease[]> {
  if (!Number.isInteger(titleId) || titleId === 0) return [];
  const supabase = createPublicClient();
  if (!supabase) return [];
  try {
    const rows = await queryBarcodes((columns) => supabase.from("barcodes").select(columns).eq("tmdb_movie_id", titleId).order("barcode"));
    return sortPublicReleases(groupPublicReleases(rows));
  } catch {
    return [];
  }
}

/** Distinct barcode counts for the title links on the catalogue and a release
 * page. An empty object means the count could not be loaded; callers still
 * link, they just omit the number. */
export async function countPublicReleasesByTitle(titleIds: number[]): Promise<Record<number, number>> {
  const ids = Array.from(new Set(titleIds.filter((id) => Number.isInteger(id) && id !== 0)));
  if (ids.length === 0) return {};
  const supabase = createPublicClient();
  if (!supabase) return {};
  try {
    const rows = await fetchAll<{ barcode: string; tmdb_movie_id: number }>(
      (from, to) =>
        supabase.from("barcodes").select("barcode, tmdb_movie_id").in("tmdb_movie_id", ids).order("tmdb_movie_id").order("barcode").range(from, to),
      20000,
    );
    const seen = new Map<number, Set<string>>();
    for (const row of rows) {
      if (!row.barcode || !Number.isInteger(row.tmdb_movie_id)) continue;
      const codes = seen.get(row.tmdb_movie_id) ?? new Set<string>();
      codes.add(row.barcode);
      seen.set(row.tmdb_movie_id, codes);
    }
    const counts: Record<number, number> = {};
    for (const [id, codes] of seen) counts[id] = codes.size;
    return counts;
  } catch {
    return {};
  }
}

/** Distinct stored title ids for the sitemap. Empty when the catalogue cannot be read. */
export async function listPublicTitleIds(): Promise<number[]> {
  const supabase = createPublicClient();
  if (!supabase) return [];
  try {
    const rows = await fetchAll<{ tmdb_movie_id: number }>(
      (from, to) => supabase.from("barcodes").select("tmdb_movie_id").order("tmdb_movie_id").range(from, to),
      SITEMAP_CAP,
    );
    return Array.from(new Set(rows.map((row) => row.tmdb_movie_id).filter((id) => Number.isInteger(id) && id !== 0))).slice(0, SITEMAP_CAP);
  } catch {
    return [];
  }
}

/** Unique EANs for the sitemap. Empty when the catalogue cannot be read. */
export async function listPublicReleaseBarcodes(): Promise<string[]> {
  const supabase = createPublicClient();
  if (!supabase) return [];
  try {
    const rows = await fetchAll<{ barcode: string }>(
      (from, to) => supabase.from("barcodes").select("barcode").order("barcode").range(from, to),
      SITEMAP_CAP,
    );
    return Array.from(new Set(rows.map((row) => row.barcode).filter((code) => isReleaseBarcode(code)))).slice(0, SITEMAP_CAP);
  } catch {
    return [];
  }
}
