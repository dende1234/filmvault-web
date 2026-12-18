import { getPublicRelease } from "@/actions/public-releases";
import { OG_SIZE, shareOgImage } from "@/lib/brand/og";
import { loadOgPoster, releaseShareDetail } from "@/lib/brand/share-card";
import type { PublicRelease } from "@/lib/public-release";
import { getTitleDetail } from "@/lib/tmdb/server";
import { posterUrl } from "@/types/tmdb";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Uitgave op Filmory";

const FALLBACK = { title: "Filmory", detail: "Dvd, Blu-ray en 4K", poster: null };

/** Share card for one physical release. A missing or broken poster still
 * leaves the title, format and filmory.nl mark. */
export default async function Image({ params }: { params: Promise<{ barcode: string }> }) {
  try {
    const release = await getPublicRelease(decodeURIComponent((await params).barcode));
    if (!release) return await shareOgImage(FALLBACK);
    const face = await releaseFace(release);
    return await shareOgImage({
      title: face.name,
      detail: releaseShareDetail(release.type, release.editie),
      poster: face.poster,
    });
  } catch {
    return await shareOgImage(FALLBACK);
  }
}

async function releaseFace(release: PublicRelease): Promise<{ name: string; poster: string | null }> {
  const fallback = release.isBox ? (release.boxName ?? release.barcode) : release.barcode;
  for (const film of release.films.slice(0, 3)) {
    try {
      const detail = await getTitleDetail(film.tmdbId, "nl");
      const poster = await loadOgPoster(posterUrl(detail.poster_path, "w342"));
      const name = (release.isBox ? release.boxName : null) ?? detail.title?.trim();
      if (name || poster) return { name: name || fallback, poster };
    } catch {
      continue;
    }
  }
  return { name: fallback, poster: null };
}
