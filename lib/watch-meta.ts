import "server-only";
import { getTitleDetail } from "@/lib/tmdb/server";
import { yearFromReleaseDate, type TitleWatchMeta } from "@/lib/watch-picker";

const CONCURRENCY = 6;

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      const item = items[index];
      if (item === undefined) return;
      results[index] = await fn(item);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

/** Runtime, year and genres for title ids the caller already checked the
 * user owns. TMDB responses are cached by getTitleDetail (one hour). A
 * failure becomes an empty record so the picker can move on. */
export async function loadTitleWatchMeta(titleIds: number[], language: string): Promise<TitleWatchMeta[]> {
  const unique = [...new Set(titleIds)];
  return mapPool(unique, CONCURRENCY, async (tmdbMovieId) => {
    try {
      const detail = await getTitleDetail(tmdbMovieId, language);
      const runtime = detail.runtime != null && detail.runtime > 0 ? detail.runtime : null;
      return {
        tmdbMovieId,
        runtime,
        year: yearFromReleaseDate(detail.release_date),
        genreIds: (detail.genres ?? []).map((genre) => genre.id).filter((id) => Number.isInteger(id)),
      };
    } catch {
      return { tmdbMovieId, runtime: null, year: null, genreIds: [] };
    }
  });
}
