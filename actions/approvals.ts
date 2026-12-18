"use server";

// Admin: the approval queue (pending_barcodes) and the master barcode list.
// Every export checks requireAdmin(). Split out of ./collections.ts.

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { BarcodeAlreadyRegisteredError } from "@/lib/errors";
import { requireAdmin } from "@/lib/require-admin";
import { logAdminAction } from "@/lib/admin/log";
import { after } from "next/server";
import { sendPushToUser } from "@/lib/push";
import { isMissingError } from "@/lib/admin/migrations";
import { barcodeMetaPatch, detailsColumns, type CopyDetailsInput } from "@/lib/copy-details";
import { barcodeReleaseMetaSchema } from "@/lib/validation";
import { seasonsField } from "@/lib/seasons";
import { getCollectionIdsContainingBarcode, getCollectionIdsContainingMovie } from "@/actions/collections";
import { findBarcodesByCode } from "@/actions/barcodes";
import type { PendingBarcode, PendingBarcodeCollectionRow } from "@/types/database";

export async function getPendingBarcodes(status: "pending" | "rejected" = "pending"): Promise<PendingBarcode[]> {
  const supabase = await createClient();
  let query = supabase.from("pending_barcodes").select("*").eq("status", status);
  // Rejected: the most recent ones, to restore a mistake.
  if (status === "rejected") query = query.order("submitted_at", { ascending: false }).limit(300);
  const { data, error } = await query;
  if (error) throw error;
  return data as PendingBarcode[];
}

/** Admin: puts rejected submissions back in the queue (e.g. rejected by
 * mistake). They can then be approved as usual; the submitter is notified
 * again by the trigger in approval_notifications.sql. */
export async function restoreRejectedBarcodes(ids: string[]): Promise<void> {
  await requireAdmin();
  if (ids.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.from("pending_barcodes").update({ status: "pending" }).in("id", ids).eq("status", "rejected");
  if (error) throw error;
  await logAdminAction("barcode_restore", { type: "pending_barcode", id: ids.join(",") }, { count: ids.length });
  revalidatePath("/admin/pending-barcodes");
  revalidatePath("/admin/add-film");
}

export async function getPendingBarcodeCollectionLinks(pendingBarcodeIds: string[]): Promise<PendingBarcodeCollectionRow[]> {
  if (pendingBarcodeIds.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pending_barcode_collections")
    .select("*")
    .in("pending_barcode_id", pendingBarcodeIds);
  if (error) throw error;
  return data as PendingBarcodeCollectionRow[];
}

/** Admin-only shortcut: registers a barcode straight into the master
 * `barcodes` list — skips pending-approval entirely AND does not add it to
 * any collection. Deliberately separate from addBarcodesToCollections/
 * addNewBarcodesAsPending, which stay unchanged for the normal
 * add-to-collection flow. */
export async function adminRegisterBarcode(
  tmdbMovieId: number,
  barcode: string,
  type: string,
  editie: string,
  seasons?: number[] | null,
  meta?: CopyDetailsInput | null,
): Promise<string> {
  await requireAdmin();
  const existing = await findBarcodesByCode(barcode);
  if (existing.length > 0) throw new BarcodeAlreadyRegisteredError(existing[0].tmdb_movie_id);

  const supabase = await createClient();
  const release = meta ? barcodeMetaPatch(barcodeReleaseMetaSchema.parse(meta)) : null;
  // seasonsField's `{}` | `{ seasons }` union only type-checks when it is
  // spread straight into the insert, same as the other barcode writes.
  let { data, error } = release
    ? await supabase.from("barcodes").insert({
        tmdb_movie_id: tmdbMovieId,
        barcode,
        type,
        editie,
        ...seasonsField(tmdbMovieId < 0 ? seasons : null),
        cut: release.cut,
        label: release.label,
        region: release.region,
        audio_languages: release.audio_languages,
        subtitle_languages: release.subtitle_languages,
      }).select("id").single()
    : await supabase.from("barcodes").insert({
        tmdb_movie_id: tmdbMovieId,
        barcode,
        type,
        editie,
        ...seasonsField(tmdbMovieId < 0 ? seasons : null),
      }).select("id").single();
  // barcode_release_meta.sql not applied yet: register the barcode without those columns.
  if (error && isMissingError(error) && release) {
    ({ data, error } = await supabase
      .from("barcodes")
      .insert({ tmdb_movie_id: tmdbMovieId, barcode, type, editie, ...seasonsField(tmdbMovieId < 0 ? seasons : null) })
      .select("id")
      .single());
  }
  if (error) {
    // 23505 = unique_violation (barcodes_unique.sql): another insert won the
    // race between the findBarcodesByCode check above and this insert.
    if (error.code === "23505") {
      const winner = await findBarcodesByCode(barcode);
      throw new BarcodeAlreadyRegisteredError(winner[0]?.tmdb_movie_id ?? tmdbMovieId);
    }
    throw error;
  }
  if (!data) throw new Error("barcode_register_failed");
  await logAdminAction("barcode_register", { type: "barcode", id: barcode }, { tmdbMovieId, type, editie });
  return data.id as string;
}

/** Admin-only: corrects an existing master film-list entry (e.g. a wrongly
 * registered type/editie), or removes it entirely. Relies on the
 * admin-only barcodes UPDATE/DELETE RLS policies in admin_tools.sql. */
export async function updateBarcodeDetails(
  barcodeId: string,
  type: string,
  editie: string,
  meta?: CopyDetailsInput | null,
): Promise<"ok" | "not_ready"> {
  await requireAdmin();
  const supabase = await createClient();
  const release = meta === undefined ? null : barcodeMetaPatch(barcodeReleaseMetaSchema.parse(meta));
  const { error } = await supabase.from("barcodes").update({ type, editie, ...(release ?? {}) }).eq("id", barcodeId);
  if (error && release && isMissingError(error)) {
    const { error: basicError } = await supabase.from("barcodes").update({ type, editie }).eq("id", barcodeId);
    if (basicError) throw basicError;
    await logAdminAction("barcode_update", { type: "barcode", id: barcodeId }, { type, editie });
    return "not_ready";
  }
  if (error) throw error;
  await logAdminAction("barcode_update", { type: "barcode", id: barcodeId }, { type, editie, ...(release ?? {}) });
  return "ok";
}

export async function deleteBarcode(barcodeId: string): Promise<void> {
  await requireAdmin();
  const supabase = await createClient();
  const { data: gone } = await supabase.from("barcodes").select("barcode, tmdb_movie_id, type, editie").eq("id", barcodeId).maybeSingle();
  const { error } = await supabase.from("barcodes").delete().eq("id", barcodeId);
  if (error) throw error;
  await logAdminAction("barcode_delete", { type: "barcode", id: barcodeId }, gone ?? {});
  revalidatePath("/admin/manage-films");
}

async function getPendingBarcodeById(supabase: Awaited<ReturnType<typeof createClient>>, id: string): Promise<PendingBarcode> {
  const { data, error } = await supabase.from("pending_barcodes").select("*").eq("id", id).eq("status", "pending").single();
  if (error) throw error;
  return data as PendingBarcode;
}

async function barcodeAlreadyExists(supabase: Awaited<ReturnType<typeof createClient>>, tmdbMovieId: number, barcode: string) {
  const { data } = await supabase.from("barcodes").select("id").eq("tmdb_movie_id", tmdbMovieId).eq("barcode", barcode);
  return (data ?? []).length > 0;
}

function pendingReleaseColumns(pending: PendingBarcode) {
  return detailsColumns({
    cut: pending.cut,
    region: pending.region,
    label: pending.label,
    audioLanguages: pending.audio_languages,
    subtitleLanguages: pending.subtitle_languages,
  });
}

/** Writes submitted release details onto an existing catalogue row, but only
 * into columns that are still null. A missing column (migration not run) is ignored. */
async function fillBarcodeReleaseGaps(supabase: Awaited<ReturnType<typeof createClient>>, pending: PendingBarcode) {
  const patch = pendingReleaseColumns(pending);
  if (Object.keys(patch).length === 0) return;
  const { data, error } = await supabase
    .from("barcodes")
    .select("id, cut, label, region, audio_languages, subtitle_languages")
    .eq("tmdb_movie_id", pending.tmdb_movie_id)
    .eq("barcode", pending.barcode)
    .maybeSingle();
  if (isMissingError(error) || error || !data) return;
  const row = data as { id: string; cut: string | null; label: string | null; region: string | null; audio_languages: string[] | null; subtitle_languages: string[] | null };
  const update: Record<string, unknown> = {};
  for (const key of ["cut", "label", "region", "audio_languages", "subtitle_languages"] as const) {
    if (row[key] == null && patch[key] != null) update[key] = patch[key];
  }
  if (Object.keys(update).length === 0) return;
  const { error: updateError } = await supabase.from("barcodes").update(update).eq("id", row.id);
  if (updateError && !isMissingError(updateError)) throw updateError;
}

/** Push to the submitter(s) once the review is done (lib/push.ts). Runs
 * after the response, so a slow push service never delays the admin. */
async function notifySubmitters(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[], approved: boolean) {
  const { data } = await supabase.from("pending_barcodes").select("submitted_by, movie_title, is_box, box_name").in("id", ids);
  const rows = (data ?? []) as { submitted_by: string; movie_title: string; is_box: boolean; box_name: string | null }[];
  const first = rows[0];
  if (!first?.submitted_by) return;
  const title = first.is_box ? (first.box_name ?? first.movie_title) : first.movie_title;
  after(() =>
    sendPushToUser(first.submitted_by, {
      nl: approved
        ? { title: "Barcode goedgekeurd", body: `${title} staat nu in je collectie.` }
        : { title: "Barcode niet goedgekeurd", body: `Je inzending voor ${title} is niet goedgekeurd.` },
      en: approved
        ? { title: "Barcode approved", body: `${title} is now in your collection.` }
        : { title: "Barcode not approved", body: `Your submission for ${title} was not approved.` },
      url: "/meldingen",
    }, "barcode"),
  );
}

function afterApproval() {
  revalidatePath("/admin/pending-barcodes");
  revalidatePath("/admin/add-film");
}

// The submitter's "approved / rejected" notification is made by the database
// (trigger in approval_notifications.sql), so a review from any client,
// the Android app included, notifies once.

/** Approves in one transaction via approve_pending_barcode()
 * (supabase/sql/approve_pending.sql). Until that has run: the old step-by-
 * step version below, which guards against duplicating a barcode that a
 * near-simultaneous approval already registered for this film. */
/** A series is only approved with its seasons (series_seasons.sql): read
 * from the database, never trusted from the client. */
async function assertSeasonsKnown(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const { data } = await supabase.from("pending_barcodes").select("tmdb_movie_id, seasons").in("id", ids);
  const missing = ((data ?? []) as { tmdb_movie_id: number; seasons: number[] | null }[]).some(
    (r) => r.tmdb_movie_id < 0 && !(r.seasons?.length),
  );
  if (missing) throw new Error("seasons_required");
}

export async function approvePendingBarcode(pendingFromClient: PendingBarcode): Promise<void> {
  await requireAdmin();
  const supabase = await createClient();
  await assertSeasonsKnown(supabase, [pendingFromClient.id]);
  const { error: rpcError } = await supabase.rpc("approve_pending_barcode", { p_id: pendingFromClient.id });
  if (!rpcError) {
    await notifySubmitters(supabase, [pendingFromClient.id], true);
    await logAdminAction("barcode_approve", { type: "pending_barcode", id: pendingFromClient.id }, { barcode: pendingFromClient.barcode, title: pendingFromClient.movie_title });
    return afterApproval();
  }
  if (!isMissingError(rpcError)) throw rpcError;

  // Only the id is trusted from the client — the row's contents are re-read.
  const pending = await getPendingBarcodeById(supabase, pendingFromClient.id);
  const { error: statusError } = await supabase
    .from("pending_barcodes")
    .update({ status: "approved" })
    .eq("id", pending.id);
  if (statusError) throw statusError;

  if (!(await barcodeAlreadyExists(supabase, pending.tmdb_movie_id, pending.barcode))) {
    const release = pendingReleaseColumns(pending);
    let { error } = await supabase.from("barcodes").insert({
      tmdb_movie_id: pending.tmdb_movie_id,
      barcode: pending.barcode,
      type: pending.type ?? "DVD",
      editie: pending.editie ?? "Normaal",
      ...seasonsField(pending.seasons),
      ...release,
    });
    if (error && isMissingError(error)) {
      ({ error } = await supabase.from("barcodes").insert({
        tmdb_movie_id: pending.tmdb_movie_id,
        barcode: pending.barcode,
        type: pending.type ?? "DVD",
        editie: pending.editie ?? "Normaal",
        ...seasonsField(pending.seasons),
      }));
    }
    if (error) throw error;
  } else {
    await fillBarcodeReleaseGaps(supabase, pending);
  }

  const links = await getPendingBarcodeCollectionLinks([pending.id]);
  const targetCollectionIds = links.length > 0 ? links.map((l) => l.collection_id) : [pending.collection_id];
  const alreadyContaining = await getCollectionIdsContainingBarcode(pending.barcode, targetCollectionIds);
  const eligibleCollectionIds = targetCollectionIds.filter((id) => !alreadyContaining.has(id));

  if (eligibleCollectionIds.length > 0) {
    const itemGroupId = randomUUID();
    const { error } = await supabase.from("collection_items").insert(
      eligibleCollectionIds.map((collectionId) => ({
        collection_id: collectionId,
        item_group_id: itemGroupId,
        tmdb_movie_id: pending.tmdb_movie_id,
        movie_title: pending.movie_title,
        movie_poster: pending.movie_poster,
        barcode: pending.barcode,
        type: pending.type ?? "DVD",
        editie: pending.editie ?? "Normaal",
        ...seasonsField(pending.seasons),
        // Details submitted with the barcode (e.g. from a CSV import).
        ...detailsColumns({
          cut: pending.cut,
          region: pending.region,
          label: pending.label,
          audioLanguages: pending.audio_languages,
          subtitleLanguages: pending.subtitle_languages,
        }),
      })),
    );
    if (error) throw error;
  }
  await notifySubmitters(supabase, [pending.id], true);
  await logAdminAction("barcode_approve", { type: "pending_barcode", id: pending.id }, { barcode: pending.barcode, title: pending.movie_title });
  revalidatePath("/admin/pending-barcodes");
  revalidatePath("/admin/add-film");
}

export async function rejectPendingBarcode(id: string): Promise<void> {
  await requireAdmin();
  const supabase = await createClient();
  await getPendingBarcodeById(supabase, id); // must still be pending
  const { error } = await supabase.from("pending_barcodes").update({ status: "rejected" }).eq("id", id);
  if (error) throw error;
  await notifySubmitters(supabase, [id], false);
  await logAdminAction("barcode_reject", { type: "pending_barcode", id });
  revalidatePath("/admin/pending-barcodes");
  revalidatePath("/admin/add-film");
}

/** Box variant of approvePendingBarcode — pendingRows must all share the
 * same box_group_id (one film per row). Approves every row, upserts each
 * film into barcodes (tagged with the shared box_group_id/box_name), then
 * inserts one collection_items row per (film x eligible collection); a
 * collection is skipped if it already contains ANY film from this box.
 * One transaction via approve_pending_box(); same fallback as above. */
export async function approvePendingBox(pendingRowsFromClient: PendingBarcode[]): Promise<void> {
  await requireAdmin();
  const supabase = await createClient();
  await assertSeasonsKnown(supabase, pendingRowsFromClient.map((r) => r.id));
  const { error: rpcError } = await supabase.rpc("approve_pending_box", { p_ids: pendingRowsFromClient.map((r) => r.id) });
  if (!rpcError) {
    await notifySubmitters(supabase, pendingRowsFromClient.map((r) => r.id), true);
    await logAdminAction("box_approve", { type: "pending_barcode", id: pendingRowsFromClient.map((r) => r.id).join(",") }, { barcode: pendingRowsFromClient[0]?.barcode, box: pendingRowsFromClient[0]?.box_name });
    return afterApproval();
  }
  if (!isMissingError(rpcError)) throw rpcError;

  // Only the ids are trusted from the client — the rows' contents are re-read.
  const pendingRows = await Promise.all(pendingRowsFromClient.map((row) => getPendingBarcodeById(supabase, row.id)));
  const first = pendingRows[0];
  const boxGroupId = first.box_group_id;
  if (!boxGroupId) throw new Error("approvePendingBox requires rows with a box_group_id");
  const boxName = first.box_name;

  for (const row of pendingRows) {
    const { error } = await supabase.from("pending_barcodes").update({ status: "approved" }).eq("id", row.id);
    if (error) throw error;
  }

  for (const row of pendingRows) {
    if (!(await barcodeAlreadyExists(supabase, row.tmdb_movie_id, row.barcode))) {
      const release = pendingReleaseColumns(row);
      let { error } = await supabase.from("barcodes").insert({
        tmdb_movie_id: row.tmdb_movie_id,
        barcode: row.barcode,
        type: row.type ?? "DVD",
        editie: row.editie ?? "Normaal",
        is_box: true,
        box_group_id: boxGroupId,
        box_name: boxName,
        ...release,
      });
      if (error && isMissingError(error)) {
        ({ error } = await supabase.from("barcodes").insert({
          tmdb_movie_id: row.tmdb_movie_id,
          barcode: row.barcode,
          type: row.type ?? "DVD",
          editie: row.editie ?? "Normaal",
          is_box: true,
          box_group_id: boxGroupId,
          box_name: boxName,
        }));
      }
      if (error) throw error;
    } else {
      await fillBarcodeReleaseGaps(supabase, row);
    }
  }

  const links = await getPendingBarcodeCollectionLinks([first.id]);
  const targetCollectionIds = links.length > 0 ? links.map((l) => l.collection_id) : [first.collection_id];
  const alreadyContainingLists = await Promise.all(
    pendingRows.map((row) => getCollectionIdsContainingMovie(row.tmdb_movie_id, targetCollectionIds)),
  );
  const alreadyContaining = new Set(alreadyContainingLists.flatMap((s) => Array.from(s)));
  const eligibleCollectionIds = targetCollectionIds.filter((id) => !alreadyContaining.has(id));

  if (eligibleCollectionIds.length > 0) {
    const inserts = pendingRows.flatMap((row) => {
      const itemGroupId = randomUUID();
      return eligibleCollectionIds.map((collectionId) => ({
        collection_id: collectionId,
        item_group_id: itemGroupId,
        tmdb_movie_id: row.tmdb_movie_id,
        movie_title: row.movie_title,
        movie_poster: row.movie_poster,
        barcode: row.barcode,
        type: row.type ?? "DVD",
        editie: row.editie ?? "Normaal",
        is_box: true,
        box_group_id: boxGroupId,
        box_name: boxName,
        ...detailsColumns({
          cut: row.cut,
          region: row.region,
          label: row.label,
          audioLanguages: row.audio_languages,
          subtitleLanguages: row.subtitle_languages,
        }),
      }));
    });
    const { error } = await supabase.from("collection_items").insert(inserts);
    if (error) throw error;
  }
  await notifySubmitters(supabase, pendingRows.map((r) => r.id), true);
  await logAdminAction("box_approve", { type: "pending_barcode", id: pendingRows.map((r) => r.id).join(",") }, { barcode: first.barcode, box: boxName });
  revalidatePath("/admin/pending-barcodes");
  revalidatePath("/admin/add-film");
}
