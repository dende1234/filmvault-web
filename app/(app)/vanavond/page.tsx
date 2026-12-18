import { getCollectionItemsForCollections, getUserCollections } from "@/actions/collections";
import { getMediaTypes } from "@/actions/media-types";
import { WatchTonight } from "@/components/watch-tonight";
import { PageHeader } from "@/components/page-header";
import { getDictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";
import { getGenres, getTvGenres } from "@/lib/tmdb/server";
import { shelfFormatOptions, type WatchCopy } from "@/lib/watch-picker";
import type { CollectionItem } from "@/types/database";

export const metadata = { title: "Wat kijken we vanavond?" };

function toCopy(item: CollectionItem): WatchCopy {
  return {
    id: item.id,
    collectionId: item.collection_id,
    itemGroupId: item.item_group_id,
    tmdbMovieId: item.tmdb_movie_id,
    title: item.movie_title,
    poster: item.movie_poster,
    customCoverPath: item.custom_cover_path ?? null,
    format: item.type,
    edition: item.editie ?? "",
    watched: item.watched === true,
    loanedTo: item.loaned_to,
    runtime: null,
    year: null,
    genreIds: [],
  };
}

export default async function WatchTonightPage() {
  const locale = await getLocale();
  const dict = getDictionary(locale);
  // Own collections only. Friends and public shelves stay out of this picker.
  const collections = await getUserCollections();
  const [items, mediaTypes, movieGenres, tvGenres] = await Promise.all([
    getCollectionItemsForCollections(collections.map((collection) => collection.id)),
    getMediaTypes().catch(() => [] as string[]),
    getGenres(locale).catch(() => []),
    getTvGenres(locale).catch(() => []),
  ]);
  const copies = items.map(toCopy);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={dict.tonight_title} description={dict.tonight_subtitle} />
      <WatchTonight copies={copies} formats={shelfFormatOptions(mediaTypes, copies)} movieGenres={movieGenres} tvGenres={tvGenres} />
    </div>
  );
}
