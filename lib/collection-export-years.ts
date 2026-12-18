import "server-only";
import { getTitleDetail } from "@/lib/tmdb/server";

const DEADLINE_MS = 8000;
const PER_TITLE_MS = 2500;
const WORKERS = 5;

/** Release years for a CSV export. A slow or missing TMDB answer leaves the
 * year blank; the download still finishes. */
export async function releaseYears(titleIds: number[]): Promise<Map<number, string>> {
  const years = new Map<number, string>();
  if (!process.env.TMDB_API_KEY) return years;
  const ids = [...new Set(titleIds)];
  if (ids.length === 0) return years;
  const deadline = Date.now() + DEADLINE_MS;
  let cursor = 0;

  async function one(id: number): Promise<string | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const detail = await Promise.race([
        getTitleDetail(id, "en"),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), PER_TITLE_MS);
        }),
      ]);
      const year = detail.release_date?.slice(0, 4) ?? "";
      return /^\d{4}$/.test(year) ? year : null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function worker() {
    while (Date.now() < deadline) {
      const id = ids[cursor++];
      if (id === undefined) return;
      const year = await one(id);
      if (year) years.set(id, year);
    }
  }

  await Promise.all(Array.from({ length: Math.min(WORKERS, ids.length) }, () => worker()));
  return years;
}
