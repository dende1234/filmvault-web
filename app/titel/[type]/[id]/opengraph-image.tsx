import { listPublicReleasesForTitle } from "@/actions/public-releases";
import { OG_SIZE, shareOgImage } from "@/lib/brand/og";
import { loadOgPoster, titleShareDetail } from "@/lib/brand/share-card";
import { movieTitleFacts, parseTitleOverview, seriesTitleFacts, type PublicTitleFacts } from "@/lib/public-title";
import { getMovieDetail, getTvDetail } from "@/lib/tmdb/server";
import { posterUrl } from "@/types/tmdb";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Titel op Filmory";

const FALLBACK = { title: "Filmory", detail: "Dvd, Blu-ray en 4K", poster: null };

/** Share card for one film or series: the title, how many physical releases
 * we know, and the TMDB poster when it loads. */
export default async function Image({ params }: { params: Promise<{ type: string; id: string }> }) {
  try {
    const { type, id } = await params;
    const parsed = parseTitleOverview(type, id);
    if (!parsed) return await shareOgImage(FALLBACK);
    const [releases, facts] = await Promise.all([
      listPublicReleasesForTitle(parsed.titleId).catch(() => []),
      loadFacts(parsed.titleId, parsed.kind, parsed.tmdbId),
    ]);
    if (!facts.fromTmdb && releases.length === 0) return await shareOgImage(FALLBACK);
    const poster = await loadOgPoster(posterUrl(facts.posterPath, "w342"));
    return await shareOgImage({
      title: facts.name,
      detail: titleShareDetail(releases.length),
      poster,
    });
  } catch {
    return await shareOgImage(FALLBACK);
  }
}

async function loadFacts(titleId: number, kind: PublicTitleFacts["kind"], tmdbId: number): Promise<PublicTitleFacts> {
  try {
    if (kind === "tv") return seriesTitleFacts(titleId, await getTvDetail(tmdbId, "nl"));
    return movieTitleFacts(titleId, await getMovieDetail(tmdbId, "nl"));
  } catch {
    return kind === "tv" ? seriesTitleFacts(titleId, null) : movieTitleFacts(titleId, null);
  }
}
