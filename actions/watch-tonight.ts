"use server";

import { getUserCollections } from "@/actions/collections";
import { createClient } from "@/lib/supabase/server";
import { getLocale } from "@/lib/preferences";
import { withinLimit } from "@/lib/rate-limit";
import { loadTitleWatchMeta } from "@/lib/watch-meta";
import type { TitleWatchMeta } from "@/lib/watch-picker";

const MAX_IDS = 80;

/** Runtime, year and genres for titles on the signed-in member's own shelf.
 * Ids that are not in their collections are ignored, so this cannot be used
 * to read someone else's copies or as an open TMDB proxy. */
export async function loadOwnedTitleMeta(titleIds: number[]): Promise<{ limited: boolean; meta: TitleWatchMeta[] }> {
  const collections = await getUserCollections();
  const requested = [...new Set(titleIds.filter((id) => Number.isInteger(id) && id !== 0))].slice(0, MAX_IDS);
  if (requested.length === 0 || collections.length === 0) return { limited: false, meta: [] };
  if (!(await withinLimit("watch_picker"))) return { limited: true, meta: [] };

  const localePromise = getLocale();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("collection_items")
    .select("tmdb_movie_id")
    .in(
      "collection_id",
      collections.map((collection) => collection.id),
    )
    .in("tmdb_movie_id", requested);
  if (error) throw error;

  const owned = [...new Set((data ?? []).map((row: { tmdb_movie_id: number }) => row.tmdb_movie_id))];
  const locale = await localePromise;
  return { limited: false, meta: await loadTitleWatchMeta(owned, locale) };
}
