import { ownedReleasesReady } from "@/actions/owned-releases";
import { getUserCollections } from "@/actions/collections";
import { getEdities, getMediaTypes } from "@/actions/media-types";
import { CollectionImport } from "@/components/import/collection-import";
import { getOwnCopies } from "@/lib/collection-copies";
import type { OwnedCopyKey } from "@/lib/import-duplicates";

export const metadata = { title: "Importeren" };

export default async function CollectionImportPage() {
  const [collections, mediaTypes, edities, ready, ownedResult] = await Promise.all([
    getUserCollections(),
    getMediaTypes(),
    getEdities(),
    ownedReleasesReady(),
    getOwnCopies(null),
  ]);
  const owned: OwnedCopyKey[] =
    ownedResult && ownedResult !== "not_found"
      ? ownedResult.copies.map((copy) => ({
          barcode: copy.item.barcode ?? "",
          tmdbId: copy.item.tmdb_movie_id,
          title: copy.item.movie_title,
          year: null,
          type: copy.item.type ?? "",
          editie: copy.item.editie ?? "",
        }))
      : [];
  return (
    <div className="mx-auto max-w-4xl">
      <CollectionImport collections={collections} mediaTypes={mediaTypes} edities={edities} ownedReady={ready} owned={owned} />
    </div>
  );
}
