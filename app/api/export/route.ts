import { getOwnCopies } from "@/lib/collection-copies";
import { collectionRows, type ExportCopy } from "@/lib/collection-export";
import { releaseYears } from "@/lib/collection-export-years";
import { toCsvFile } from "@/lib/csv";
import type { CollectionItem } from "@/types/database";

/** CSV export of your own collections: ?collection=<id> for one, nothing for
 * all. One row per physical copy (item_group_id). Same column names as the
 * import, so the file can be read back in. UTF-8 with a BOM for Excel. */
export async function GET(request: Request) {
  const only = new URL(request.url).searchParams.get("collection");
  let result: Awaited<ReturnType<typeof getOwnCopies>>;
  try {
    result = await getOwnCopies(only);
  } catch {
    return new Response("Export failed", { status: 500 });
  }
  if (result === null) return new Response("Unauthorized", { status: 401 });
  if (result === "not_found") return new Response("Not found", { status: 404 });
  const { copies, names } = result;

  let years = new Map<number, string>();
  try {
    years = await releaseYears(copies.map((copy) => copy.item.tmdb_movie_id));
  } catch {
    years = new Map();
  }

  const rows = collectionRows(copies.map((copy) => toExportCopy(copy.item, copy.collections, years.get(copy.item.tmdb_movie_id) ?? null)));
  const label = only ? (names.get(only) ?? "collectie") : "alles";
  const slug = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "collectie";
  return new Response(toCsvFile(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="filmory-${slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

function toExportCopy(item: CollectionItem, collections: string[], year: string | null): ExportCopy {
  return {
    title: item.movie_title,
    year,
    tmdbId: item.tmdb_movie_id,
    barcode: item.barcode ?? "",
    format: item.type ?? "",
    edition: item.editie ?? "",
    seasons: item.seasons ?? null,
    purchasePrice: item.purchase_price ?? null,
    purchaseDate: item.purchase_date ?? null,
    purchaseShop: item.purchase_shop ?? null,
    condition: item.condition ?? null,
    watched: item.watched,
    loanedTo: item.loaned_to,
    notes: item.personal_note,
    label: item.label ?? null,
    region: item.region ?? null,
    cut: item.cut ?? null,
    audio: item.audio_languages ?? null,
    subtitles: item.subtitle_languages ?? null,
    rating: item.rating,
    box: item.is_box ? (item.box_name ?? "") : "",
    collections,
    tags: item.tags ?? [],
    addedAt: item.added_at,
    location: item.shelf_location ?? null,
  };
}
