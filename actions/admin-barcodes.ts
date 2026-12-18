"use server";

// Admin catalogue of public.barcodes: browse the shared film list and edit
// one row. Writes go through the admin RLS policies. `media_kind` is
// generated and is never selected or updated. Release columns from
// barcode_release_meta.sql are read and written only when they exist.

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/require-admin";
import { logAdminAction } from "@/lib/admin/log";
import { isMissingError } from "@/lib/admin/migrations";
import {
  CATALOG_PAGE_SIZE,
  catalogueTitleIds,
  catalogOrFilter,
  catalogUpdateBody,
  hasReleaseMeta,
  isUuid,
  mergeSeasonOptions,
  mergeTitleIds,
  releaseYear,
  shouldSearchTitles,
  type CatalogQuery,
  type ReleaseMeta,
  type SeasonChoice,
} from "@/lib/admin/barcode-catalog";
import { getLocale } from "@/lib/preferences";
import { getTitleDetail, getTvDetail, searchMovies, searchTv } from "@/lib/tmdb/server";
import { tvToSummary } from "@/types/tmdb";
import { barcodeCatalogUpdateSchema } from "@/lib/validation";
import { getEdities, getMediaTypes } from "@/actions/media-types";

const LIST_COLUMNS = "id, barcode, tmdb_movie_id, type, editie, seasons, is_box, box_name";
const DETAIL_COLUMNS = `${LIST_COLUMNS}, box_group_id, created_at`;
const META_COLUMNS = "cut, label, region, audio_languages, subtitle_languages";

type ListRow = {
  id: string;
  barcode: string;
  tmdb_movie_id: number;
  type: string;
  editie: string;
  seasons: number[] | null;
  is_box: boolean;
  box_name: string | null;
};

type DetailRow = ListRow & {
  box_group_id: string | null;
  created_at: string | null;
  cut?: string | null;
  label?: string | null;
  region?: string | null;
  audio_languages?: string[] | null;
  subtitle_languages?: string[] | null;
};

export type CatalogListItem = ListRow & {
  title: string | null;
  poster: string | null;
  year: string | null;
};

export type CatalogBarcodeDetail = DetailRow & {
  /** Null when cut/label/region/languages are not columns yet. */
  releaseMeta: ReleaseMeta | null;
  title: string | null;
  poster: string | null;
  year: string | null;
  seasonOptions: SeasonChoice[];
};

export type SaveBarcodeResult =
  | { error: null; releaseMetaSaved: boolean }
  | { error: "invalid" | "type" | "editie" | "seasons" | "duplicate" | "not_found" };

function pgCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : null;
}

async function titleIdsForQuery(
  supabase: Awaited<ReturnType<typeof createClient>>,
  q: string,
  locale: string,
): Promise<number[]> {
  if (!shouldSearchTitles(q)) return [];
  const pattern = `%${q.replace(/ /g, "%")}%`;
  // Titles are not stored on barcodes. Copies are private, so the service
  // role is used only to match tmdb ids by movie_title — no member rows
  // are returned. Without the key, TMDB search and pending titles still work.
  const admin = createAdminClient();
  const [movies, shows, pending, copies] = await Promise.all([
    searchMovies(q, 1, locale).catch(() => null),
    searchTv(q, 1, locale).catch(() => null),
    supabase.from("pending_barcodes").select("tmdb_movie_id").ilike("movie_title", pattern).limit(100),
    admin
      ? admin.from("collection_items").select("tmdb_movie_id").ilike("movie_title", pattern).limit(100)
      : Promise.resolve({ data: [] as { tmdb_movie_id: number }[] }),
  ]);
  return mergeTitleIds(
    catalogueTitleIds(movies?.results ?? [], shows?.results ?? []),
    ((pending.data ?? []) as { tmdb_movie_id: number }[]).map((row) => Number(row.tmdb_movie_id)),
    ((copies.data ?? []) as { tmdb_movie_id: number }[]).map((row) => Number(row.tmdb_movie_id)),
  );
}

async function titlesFor(ids: number[], locale: string) {
  const unique = [...new Set(ids)];
  const pairs = await Promise.all(
    unique.map(async (id) => {
      const detail = await getTitleDetail(id, locale).catch(() => null);
      return [id, detail ? { title: detail.title, poster: detail.poster_path, year: releaseYear(detail.release_date) } : null] as const;
    }),
  );
  return new Map(pairs);
}

/** One page of the master barcode list, newest first, with TMDB title,
 * poster and year for the rows on this page. */
export async function listBarcodeCatalog(query: CatalogQuery): Promise<{ items: CatalogListItem[]; total: number; pageSize: number }> {
  await requireAdmin();
  const supabase = await createClient();
  const locale = await getLocale();
  const titleIds = query.q ? await titleIdsForQuery(supabase, query.q, locale) : [];

  let request = supabase
    .from("barcodes")
    .select(LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false });
  if (query.type) request = request.eq("type", query.type);
  if (query.editie) request = request.eq("editie", query.editie);
  if (query.kind === "movie") request = request.gt("tmdb_movie_id", 0);
  if (query.kind === "tv") request = request.lt("tmdb_movie_id", 0);
  const or = catalogOrFilter(query.q, titleIds);
  if (or) request = request.or(or);

  const from = query.page * CATALOG_PAGE_SIZE;
  const { data, error, count } = await request.range(from, from + CATALOG_PAGE_SIZE - 1);
  if (error) throw error;
  const rows = (data ?? []) as ListRow[];
  const titles = await titlesFor(rows.map((row) => row.tmdb_movie_id), locale);
  return {
    pageSize: CATALOG_PAGE_SIZE,
    total: count ?? rows.length,
    items: rows.map((row) => {
      const title = titles.get(row.tmdb_movie_id);
      return { ...row, title: title?.title ?? null, poster: title?.poster ?? null, year: title?.year ?? null };
    }),
  };
}

async function presentTitle(titleId: number, seasons: number[] | null, locale: string) {
  if (titleId < 0) {
    const tv = await getTvDetail(-titleId, locale).catch(() => null);
    const summary = tv ? tvToSummary(tv) : null;
    return {
      title: summary?.title ?? null,
      poster: summary?.poster_path ?? null,
      year: releaseYear(summary?.release_date),
      seasonOptions: mergeSeasonOptions(
        (tv?.seasons ?? []).map((season) => ({ seasonNumber: season.season_number, name: season.name, episodeCount: season.episode_count })),
        seasons,
      ),
    };
  }
  const movie = await getTitleDetail(titleId, locale).catch(() => null);
  return {
    title: movie?.title ?? null,
    poster: movie?.poster_path ?? null,
    year: releaseYear(movie?.release_date),
    seasonOptions: [] as SeasonChoice[],
  };
}

/** One barcode row for the edit screen, or null when the id is unknown. */
export async function getBarcodeCatalogEntry(id: string): Promise<CatalogBarcodeDetail | null> {
  await requireAdmin();
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const withMeta = await supabase.from("barcodes").select(`${DETAIL_COLUMNS}, ${META_COLUMNS}`).eq("id", id).maybeSingle();
  let releaseMetaAvailable = true;
  let data = withMeta.data as DetailRow | null;
  let error = withMeta.error;
  if (error && isMissingError(error)) {
    releaseMetaAvailable = false;
    const plain = await supabase.from("barcodes").select(DETAIL_COLUMNS).eq("id", id).maybeSingle();
    data = plain.data as DetailRow | null;
    error = plain.error;
  }
  if (error) throw error;
  if (!data) return null;

  const locale = await getLocale();
  const presentation = await presentTitle(data.tmdb_movie_id, data.seasons, locale);
  const releaseMeta: ReleaseMeta | null = releaseMetaAvailable
    ? {
        cut: data.cut ?? null,
        label: data.label ?? null,
        region: data.region ?? null,
        audio_languages: data.audio_languages ?? null,
        subtitle_languages: data.subtitle_languages ?? null,
      }
    : null;
  return { ...data, releaseMeta, ...presentation };
}

/** Poster and title for a title id the admin just picked. */
export async function lookupCatalogTitle(titleId: number): Promise<{ title: string; poster: string | null; year: string | null } | null> {
  await requireAdmin();
  if (!Number.isInteger(titleId) || titleId === 0 || Math.abs(titleId) > 2_147_483_647) return null;
  const detail = await getTitleDetail(titleId, await getLocale()).catch(() => null);
  if (!detail) return null;
  return { title: detail.title, poster: detail.poster_path, year: releaseYear(detail.release_date) };
}

/** Saves one barcodes row. Member copies are not moved; that stays on
 * admin_move_barcode. Returns a typed error for validation and conflicts. */
export async function saveBarcodeCatalogRow(id: string, input: unknown): Promise<SaveBarcodeResult> {
  await requireAdmin();
  if (!isUuid(id)) return { error: "not_found" };
  const parsed = barcodeCatalogUpdateSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };

  const wantsMeta = hasReleaseMeta(input as object);
  const groupId = randomUUID();
  const bodyFor = (releaseMeta: boolean) => catalogUpdateBody(parsed.data, { releaseMeta, newBoxGroupId: groupId });
  const body = bodyFor(wantsMeta);
  if (!body.barcode) return { error: "invalid" };
  if ((body.tmdb_movie_id as number) < 0 && !(body.seasons as number[] | null)?.length) return { error: "seasons" };

  const [types, edities] = await Promise.all([getMediaTypes(), getEdities()]);
  if (!types.includes(body.type as string)) return { error: "type" };
  if (!edities.includes(body.editie as string)) return { error: "editie" };

  const supabase = await createClient();
  const write = async (payload: Record<string, unknown>) =>
    supabase.from("barcodes").update(payload).eq("id", id).select("id");

  let releaseMetaSaved = wantsMeta;
  let { data, error } = await write(body);
  if (error && wantsMeta && isMissingError(error)) {
    releaseMetaSaved = false;
    ({ data, error } = await write(bodyFor(false)));
  }
  if (error) {
    const code = pgCode(error);
    if (code === "23505") return { error: "duplicate" };
    if (code === "23514") return { error: "seasons" };
    if (code === "23503") return { error: "type" };
    throw error;
  }
  if (!data?.length) return { error: "not_found" };

  await logAdminAction("barcode_update", { type: "barcode", id }, {
    barcode: body.barcode,
    tmdb_movie_id: body.tmdb_movie_id,
    type: body.type,
    editie: body.editie,
    is_box: body.is_box,
    seasons: body.seasons,
  });
  revalidatePath("/admin/manage-films");
  revalidatePath(`/admin/manage-films/${id}`);
  return { error: null, releaseMetaSaved };
}
