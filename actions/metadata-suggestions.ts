"use server";

// Suggestions from /uitgave/[barcode]: a member fills a gap or reports a
// correction. Nothing is written onto barcodes until an admin approves,
// and that write goes through approve_barcode_metadata_suggestion, which
// never touches media_kind or tmdb_movie_id.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getPublicRelease } from "@/actions/public-releases";
import { logAdminAction } from "@/lib/admin/log";
import { isMissingError } from "@/lib/admin/migrations";
import { isUuid } from "@/lib/admin/barcode-catalog";
import { normalizeBarcode } from "@/lib/barcode";
import { isReleaseBarcode, releasePath } from "@/lib/public-release";
import { withinLimit } from "@/lib/rate-limit";
import { metadataSuggestionSchema } from "@/lib/validation";
import {
  aggregateCatalogueMeta,
  formMeta,
  metaDiff,
  prepareSuggestion,
  storedMeta,
  suggestionPatch,
  type CatalogueMetaRow,
  type MetadataSuggestionReview,
  type MyMetadataSuggestion,
  type NormalizedMeta,
} from "@/lib/metadata-suggestion";
import { requireAdmin } from "@/lib/require-admin";

export type SuggestionSubmitResult = "ok" | "not_ready" | "unchanged" | "invalid" | "not_found" | "rate";
export type SuggestionReviewResult = "ok" | "not_ready" | "missing" | "gone" | "invalid";

type SuggestionRow = {
  id: string;
  user_id: string;
  barcode: string;
  cut: string | null;
  label: string | null;
  region: string | null;
  audio_languages: string[] | null;
  subtitle_languages: string[] | null;
  note: string | null;
  created_at: string;
};

function currentFromRelease(release: { cut: string | null; label: string | null; region: string | null; audio: string[]; subtitles: string[] }): NormalizedMeta {
  return storedMeta({
    cut: release.cut,
    label: release.label,
    region: release.region,
    audio_languages: release.audio,
    subtitle_languages: release.subtitles,
  });
}

/** The signed-in member's open suggestion, or null when there is none or the
 * table does not exist yet. Never throws: the public release page must keep
 * rendering before the migration has run. */
export async function getMyMetadataSuggestion(rawBarcode: string): Promise<MyMetadataSuggestion | null> {
  try {
    const barcode = normalizeBarcode(rawBarcode);
    if (!isReleaseBarcode(barcode)) return null;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase
      .from("barcode_metadata_suggestions")
      .select("cut, label, region, audio_languages, subtitle_languages, note")
      .eq("user_id", user.id)
      .eq("barcode", barcode)
      .eq("status", "pending")
      .maybeSingle();
    if (error) {
      if (!isMissingError(error)) console.error("metadata suggestion", error);
      return null;
    }
    if (!data) return null;
    const row = data as Omit<SuggestionRow, "id" | "user_id" | "barcode" | "created_at">;
    return { meta: formMeta(storedMeta(row)), note: row.note?.trim() || null };
  } catch (error) {
    console.error("metadata suggestion", error);
    return null;
  }
}

export async function submitMetadataSuggestion(rawBarcode: string, input: unknown): Promise<SuggestionSubmitResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "invalid";

  const barcode = normalizeBarcode(rawBarcode);
  if (!isReleaseBarcode(barcode)) return "not_found";
  const parsed = metadataSuggestionSchema.safeParse(input);
  if (!parsed.success) return "invalid";

  const release = await getPublicRelease(barcode);
  if (!release) return "not_found";
  const prepared = prepareSuggestion(parsed.data, currentFromRelease(release));
  if (!prepared) return "invalid";
  if (!prepared.changed) return "unchanged";
  if (!(await withinLimit("metadata_suggestion"))) return "rate";

  const patch = suggestionPatch(prepared.meta, prepared.note);
  const { data: existing, error: readError } = await supabase
    .from("barcode_metadata_suggestions")
    .select("id")
    .eq("user_id", user.id)
    .eq("barcode", barcode)
    .eq("status", "pending")
    .maybeSingle();
  if (readError) {
    if (isMissingError(readError)) return "not_ready";
    throw readError;
  }

  const write = existing
    ? await supabase.from("barcode_metadata_suggestions").update(patch).eq("id", existing.id).eq("user_id", user.id).eq("status", "pending")
    : await supabase.from("barcode_metadata_suggestions").insert({ ...patch, user_id: user.id, barcode, status: "pending" });
  if (write.error) {
    if (isMissingError(write.error)) return "not_ready";
    if (write.error.code === "23505" && !existing) {
      const { error: retryError } = await supabase
        .from("barcode_metadata_suggestions")
        .update(patch)
        .eq("user_id", user.id)
        .eq("barcode", barcode)
        .eq("status", "pending");
      if (retryError) {
        if (isMissingError(retryError)) return "not_ready";
        throw retryError;
      }
    } else {
      throw write.error;
    }
  }

  revalidatePath(releasePath(barcode));
  revalidatePath("/admin/metadata-suggestions");
  return "ok";
}

/** null = barcode_metadata_suggestions.sql has not run. */
export async function listMetadataSuggestions(): Promise<MetadataSuggestionReview[] | null> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("barcode_metadata_suggestions")
    .select("id, user_id, barcode, cut, label, region, audio_languages, subtitle_languages, note, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(100);
  if (isMissingError(error)) return null;
  if (error) throw error;
  const suggestions = (data ?? []) as SuggestionRow[];
  if (suggestions.length === 0) return [];

  const codes = Array.from(new Set(suggestions.map((row) => row.barcode)));
  const { data: barcodeRows, error: barcodeError } = await supabase
    .from("barcodes")
    .select("barcode, tmdb_movie_id, cut, label, region, audio_languages, subtitle_languages")
    .in("barcode", codes)
    .order("tmdb_movie_id", { ascending: true });
  const catalogue = new Map<string, { current: NormalizedMeta; mixed: boolean }>();
  if (!barcodeError) {
    const grouped = new Map<string, CatalogueMetaRow[]>();
    for (const row of (barcodeRows ?? []) as (CatalogueMetaRow & { barcode: string })[]) {
      const list = grouped.get(row.barcode) ?? [];
      list.push(row);
      grouped.set(row.barcode, list);
    }
    for (const [code, rows] of grouped) catalogue.set(code, aggregateCatalogueMeta(rows));
  } else if (!isMissingError(barcodeError)) {
    throw barcodeError;
  }

  const userIds = Array.from(new Set(suggestions.map((row) => row.user_id)));
  const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", userIds);
  const names = new Map(((profiles ?? []) as { id: string; name: string | null }[]).map((profile) => [profile.id, profile.name]));

  return suggestions.map((row) => {
    const proposed = storedMeta(row);
    const current = catalogue.get(row.barcode)?.current ?? emptyCurrent();
    return {
      id: row.id,
      barcode: row.barcode,
      note: row.note?.trim() || null,
      createdAt: row.created_at,
      authorName: names.get(row.user_id)?.trim() || null,
      current,
      proposed,
      changed: metaDiff(current, proposed),
      mixed: catalogue.get(row.barcode)?.mixed ?? false,
    };
  });
}

function emptyCurrent(): NormalizedMeta {
  return storedMeta(null);
}

export async function reviewMetadataSuggestion(id: string, decision: "approve" | "reject"): Promise<SuggestionReviewResult> {
  await requireAdmin();
  if (!isUuid(id) || (decision !== "approve" && decision !== "reject")) return "invalid";
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("barcode_metadata_suggestions")
    .select("barcode")
    .eq("id", id)
    .maybeSingle();
  if (isMissingError(readError)) return "not_ready";
  if (readError) throw readError;

  const fn = decision === "approve" ? "approve_barcode_metadata_suggestion" : "reject_barcode_metadata_suggestion";
  const { error } = await supabase.rpc(fn, { p_id: id });
  if (isMissingError(error)) return "not_ready";
  if (error) {
    const message = error.message ?? "";
    if (message.includes("barcode_missing")) return "missing";
    if (message.includes("not_pending")) return "gone";
    throw error;
  }

  const barcode = (existing as { barcode?: string } | null)?.barcode;
  await logAdminAction(
    decision === "approve" ? "metadata_suggestion_approve" : "metadata_suggestion_reject",
    { type: "barcode_metadata_suggestion", id },
    barcode ? { barcode } : {},
  );
  revalidatePath("/admin/metadata-suggestions");
  revalidatePath("/catalogus");
  if (barcode) revalidatePath(releasePath(barcode));
  return "ok";
}
