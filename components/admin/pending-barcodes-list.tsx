"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/locale-provider";
import { approvePendingBarcode, approvePendingBox, rejectPendingBarcode } from "@/actions/approvals";
import { adminApprovePendingWithChanges, adminSetPendingSeasons } from "@/actions/admin";
import { getSeriesSeasons, type SeasonOption } from "@/actions/series";
import { getEdities, getMediaTypes } from "@/actions/media-types";
import type { PendingBarcode, PendingBarcodeCardItem } from "@/types/database";
import { posterUrl, type MovieSummaryDto } from "@/types/tmdb";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MovieSearchPickerDialog } from "@/components/movie-search-picker-dialog";
import { MediaTypeEditieSelects } from "@/components/admin/media-type-editie-selects";
import { isSeries, titleHref } from "@/lib/titles";
import { cn } from "@/lib/utils";
import { AlertTriangle, ListChecks, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { SeasonsPicker, useSeasonsLabel } from "@/components/seasons-picker";

function matches(card: PendingBarcodeCardItem, query: string): boolean {
  const q = query.toLowerCase();
  if (card.kind === "single") return card.item.pending.movie_title.toLowerCase().includes(q);
  return card.boxName.toLowerCase().includes(q) || card.items.some((i) => i.pending.movie_title.toLowerCase().includes(q));
}

/** A submitted series needs its seasons before it can be approved (series_seasons.sql). */
const needsSeasons = (p: PendingBarcode) => isSeries(p.tmdb_movie_id) && !p.seasons?.length;

/** Seasons of a series' TMDB entry, loaded when a dialog opens. */
function useSeasonOptions(titleId: number | null) {
  const [options, setOptions] = useState<SeasonOption[]>([]);
  useEffect(() => {
    if (titleId === null || !isSeries(titleId)) return;
    let cancelled = false;
    getSeriesSeasons(titleId)
      .then((o) => !cancelled && setOptions(o))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [titleId]);
  return titleId !== null && isSeries(titleId) ? options : [];
}

/** Set or correct the seasons of one submitted series (also inside a box). */
function PendingSeasonsDialog({
  pending,
  onOpenChange,
  onSaved,
}: {
  pending: PendingBarcode | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (pendingId: string, seasons: number[]) => void;
}) {
  const { t } = useT();
  // Remounted per submission (key={pending.id}).
  const [seasons, setSeasons] = useState<number[]>(pending?.seasons ?? []);
  const [saving, setSaving] = useState(false);
  const options = useSeasonOptions(pending?.tmdb_movie_id ?? null);

  async function save() {
    if (!pending || seasons.length === 0) return;
    setSaving(true);
    const r = await adminSetPendingSeasons(pending.id, seasons).catch(() => ({ error: "failed" as const }));
    setSaving(false);
    if (r.error) {
      toast.error(t(r.error === "not_ready" ? "pending_seasons_not_ready" : "pending_barcodes_error_action"));
      return;
    }
    toast.success(t("pending_seasons_saved"));
    onSaved(pending.id, seasons);
  }

  return (
    <Dialog open={pending !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("pending_seasons_title", pending?.movie_title ?? "")}</DialogTitle>
        </DialogHeader>
        {pending && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t("pending_seasons_hint")}</p>
            <SeasonsPicker seasons={options} value={seasons} onChange={setSeasons} />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
                {t("action_cancel")}
              </Button>
              <Button className="flex-1" disabled={seasons.length === 0 || saving} onClick={save}>
                {t("action_save")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Correct film/type/editie (and a series' seasons) of a single submission, then approve it. */
function PendingEditDialog({
  pending,
  onOpenChange,
  onApproved,
}: {
  pending: PendingBarcode | null;
  onOpenChange: (open: boolean) => void;
  onApproved: (pendingId: string) => void;
}) {
  const { t } = useT();
  const [mediaTypes, setMediaTypes] = useState<string[]>([]);
  const [edities, setEdities] = useState<string[]>([]);
  // Remounted per submission (key={pending.id}), so props seed the state once.
  const [movie, setMovie] = useState<Pick<MovieSummaryDto, "id" | "title"> | null>(
    pending ? { id: pending.tmdb_movie_id, title: pending.movie_title } : null,
  );
  const [type, setType] = useState(pending?.type ?? "DVD");
  const [editie, setEditie] = useState(pending?.editie ?? "Normaal");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [seasons, setSeasons] = useState<number[]>(pending?.seasons ?? []);
  const seriesSeasons = useSeasonOptions(movie?.id ?? null);
  const series = !!movie && isSeries(movie.id);

  useEffect(() => {
    if (!pending) return;
    Promise.all([getMediaTypes(), getEdities()]).then(([types, eds]) => {
      setMediaTypes(types);
      setEdities(eds);
    });
  }, [pending]);

  async function save() {
    if (!pending || !movie) return;
    setIsSaving(true);
    try {
      await adminApprovePendingWithChanges(pending.id, movie.id, type, editie, series ? seasons : undefined);
      onApproved(pending.id);
    } catch {
      toast.error(t("pending_barcodes_error_action"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <Dialog open={pending !== null} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("pending_edit_title")}</DialogTitle>
          </DialogHeader>
          {pending && (
            <div className="flex flex-col gap-3">
              <p className="font-mono text-sm">{pending.barcode}</p>
              <Button variant="outline" className="justify-start" onClick={() => setPickerOpen(true)}>
                {movie?.title ?? t("pending_edit_change_movie")}
              </Button>
              <MediaTypeEditieSelects
                mediaTypes={mediaTypes.length ? mediaTypes : [type]}
                edities={edities.length ? edities : [editie]}
                type={type}
                editie={editie}
                onTypeChange={setType}
                onEditieChange={setEditie}
              />
              {series && (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs text-muted-foreground">{t("series_pick_seasons")}</p>
                  <SeasonsPicker seasons={seriesSeasons} value={seasons} onChange={setSeasons} />
                </div>
              )}
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>
                  {t("action_cancel")}
                </Button>
                <Button className="flex-1" disabled={!movie || isSaving || (series && seasons.length === 0)} onClick={save}>
                  {t("action_accept")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <MovieSearchPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={(m) => {
          setMovie(m);
          setSeasons([]);
          setPickerOpen(false);
        }}
      />
    </>
  );
}

/** Pending-approval list — shared by /admin/pending-barcodes and the
 * barcode station's "Te keuren" tab. */
export function PendingBarcodesList({ cards: initialCards }: { cards: PendingBarcodeCardItem[] }) {
  const { t, locale } = useT();
  const submittedAt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "nl-NL", { dateStyle: "medium", timeStyle: "short" });
  const router = useRouter();
  const [cards, setCards] = useState(initialCards);
  const [query, setQuery] = useState("");
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<PendingBarcode | null>(null);
  const [seasonsFor, setSeasonsFor] = useState<PendingBarcode | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const seasonsLabel = useSeasonsLabel();

  // Server re-renders (router.refresh / revalidatePath) hand us fresh cards —
  // adopt them during render rather than in an effect.
  const [prevInitialCards, setPrevInitialCards] = useState(initialCards);
  if (initialCards !== prevInitialCards) {
    setPrevInitialCards(initialCards);
    setCards(initialCards);
  }

  const filtered = useMemo(() => (query.trim() ? cards.filter((c) => matches(c, query.trim())) : cards), [cards, query]);

  const cardPendings = (card: PendingBarcodeCardItem) => (card.kind === "single" ? [card.item.pending] : card.items.map((i) => i.pending));
  const missingSeasons = (card: PendingBarcodeCardItem) => cardPendings(card).some(needsSeasons);

  function seasonsSaved(pendingId: string, seasons: number[]) {
    setSeasonsFor(null);
    const patch = (p: PendingBarcode) => (p.id === pendingId ? { ...p, seasons } : p);
    setCards((prev) =>
      prev.map((c) =>
        c.kind === "single"
          ? { ...c, item: { ...c.item, pending: patch(c.item.pending) } }
          : { ...c, items: c.items.map((i) => ({ ...i, pending: patch(i.pending) })) },
      ),
    );
  }

  async function approve(card: PendingBarcodeCardItem) {
    if (missingSeasons(card)) {
      toast.error(t("pending_seasons_required"));
      return;
    }
    setProcessingIds((prev) => new Set([...prev, ...card.pendingIds]));
    try {
      if (card.kind === "single") await approvePendingBarcode(card.item.pending);
      else await approvePendingBox(card.items.map((i) => i.pending));
      setCards((prev) => prev.filter((c) => c.id !== card.id));
      router.refresh();
    } catch {
      toast.error(t("pending_barcodes_error_action"));
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        card.pendingIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  }

  async function reject(card: PendingBarcodeCardItem) {
    setProcessingIds((prev) => new Set([...prev, ...card.pendingIds]));
    try {
      for (const id of card.pendingIds) await rejectPendingBarcode(id);
      setCards((prev) => prev.filter((c) => c.id !== card.id));
      router.refresh();
    } catch {
      toast.error(t("pending_barcodes_error_action"));
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        card.pendingIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  }

  // With a selection: only the selected cards; otherwise everything shown.
  const targets = () => (selected.size > 0 ? filtered.filter((c) => selected.has(c.id)) : filtered);

  async function approveAll() {
    const all = targets();
    // Series without seasons wait: those need a choice per card.
    const ready = all.filter((c) => !missingSeasons(c));
    for (const card of ready) await approve(card);
    if (ready.length < all.length) toast.warning(t("pending_seasons_skipped", all.length - ready.length));
    setSelected(new Set());
  }

  async function rejectAll() {
    for (const card of targets()) await reject(card);
    setSelected(new Set());
  }

  function toggleSelected(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {cards.length > 0 && (
        <>
          <SearchInput placeholder={t("pending_barcodes_search_label")} value={query} onValueChange={setQuery} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={approveAll} disabled={filtered.length === 0}>
              {selected.size > 0 ? t("pending_approve_selected", selected.size) : t("pending_barcodes_approve_all_button")}
            </Button>
            <Button variant="outline" size="sm" onClick={rejectAll} disabled={filtered.length === 0}>
              {selected.size > 0 ? t("pending_reject_selected", selected.size) : t("pending_barcodes_reject_all_button")}
            </Button>
            {selected.size > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                {t("pending_select_none")}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(filtered.map((c) => c.id)))}>
                {t("pending_select_all")}
              </Button>
            )}
          </div>
        </>
      )}

      {cards.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("pending_barcodes_empty")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((card) => {
            const isProcessing = card.pendingIds.some((id) => processingIds.has(id));
            const first = card.kind === "single" ? card.item.pending : card.items[0].pending;
            const poster = posterUrl(first.movie_poster, "w200");
            const targetCollectionNames = card.kind === "single" ? card.item.targetCollectionNames : card.items[0].targetCollectionNames;
            const submitter = card.kind === "single" ? card.item.submitter : card.items[0].submitter;
            const stats = card.kind === "single" ? card.item.submitterStats : card.items[0].submitterStats;
            const conflicts = card.kind === "single" ? (card.item.conflicts ?? []) : [];
            return (
              <Card key={card.id} className={cn(selected.has(card.id) && "border-primary/60")}>
                <CardContent className="flex gap-3 pt-5">
                  <Checkbox
                    checked={selected.has(card.id)}
                    onCheckedChange={(v) => toggleSelected(card.id, v === true)}
                    aria-label={t("pending_select_card")}
                    className="mt-1"
                  />
                  <div className="relative h-20 w-14 flex-none overflow-hidden rounded-md bg-muted">
                    {poster && <Image src={poster} alt="" fill className="object-cover" />}
                  </div>
                  <div className="flex-1">
                    {card.kind === "box" ? (
                      <p className="font-medium">{t("pending_box_title", card.boxName, card.items.length)}</p>
                    ) : (
                      <p className="font-medium">{card.item.pending.movie_title}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {t("barcode_type_editie_line", first.barcode, first.type ?? "DVD", first.editie ?? "Normaal")}
                      {isSeries(first.tmdb_movie_id) && ` · ${t("picker_kind_series")} · ${seasonsLabel(first.seasons)}`}
                    </p>
                    {(first.cut || first.label || first.region || first.audio_languages?.length || first.subtitle_languages?.length) && (
                      // Details from the submitter. Approval stores them on the copy and on the master barcode.
                      <p className="text-xs text-muted-foreground">
                        {[
                          first.cut,
                          first.label,
                          first.region ? `${t("details_region")}: ${first.region}` : null,
                          first.audio_languages?.length ? `${t("details_audio")}: ${first.audio_languages.map((c) => c.toUpperCase()).join(", ")}` : null,
                          first.subtitle_languages?.length
                            ? `${t("details_subtitles")}: ${first.subtitle_languages.map((c) => c.toUpperCase()).join(", ")}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    {card.kind === "box" &&
                      card.items.map((i) => (
                        <p key={i.pending.id} className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          <span>
                            {i.pending.movie_title}
                            {isSeries(i.pending.tmdb_movie_id) && ` · ${seasonsLabel(i.pending.seasons)}`}
                          </span>
                          {isSeries(i.pending.tmdb_movie_id) && (
                            <button
                              type="button"
                              className="font-medium text-primary hover:underline"
                              onClick={() => setSeasonsFor(i.pending)}
                            >
                              {t(needsSeasons(i.pending) ? "pending_seasons_choose" : "pending_seasons_change")}
                            </button>
                          )}
                        </p>
                      ))}
                    {(submitter || first.submitted_at) && (
                      <p className="text-xs text-muted-foreground">
                        {submitter ? (
                          <>
                            {t("pending_barcode_submitted_by")}{" "}
                            <Link href={`/u/${submitter.id}`} className="font-medium text-foreground hover:underline">
                              {submitter.name || submitter.email || t("pending_barcode_submitter_unknown")}
                            </Link>
                            {submitter.name && submitter.email && <span> ({submitter.email})</span>}
                          </>
                        ) : (
                          t("pending_barcode_submitter_unknown")
                        )}
                        {first.submitted_at && <> · {submittedAt.format(new Date(first.submitted_at))}</>}
                        {stats && (
                          <span className="ml-1.5 inline-flex items-center gap-1.5 align-middle">
                            {stats.trusted && (
                              <Badge variant="success" className="gap-1">
                                <ShieldCheck className="size-3" aria-hidden />
                                {t("pending_trusted")}
                              </Badge>
                            )}
                            <span>{t("pending_submitter_stats", stats.approved, stats.rejected)}</span>
                          </span>
                        )}
                      </p>
                    )}
                    {conflicts.length > 0 && (
                      <p className="mt-1 flex items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1 text-xs text-warning">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span>
                          {t("pending_conflict")}{" "}
                          {conflicts.map((id, i) => (
                            <span key={id}>
                              {i > 0 && ", "}
                              <Link href={titleHref(id)} className="underline" target="_blank">
                                {isSeries(id) ? t("picker_kind_series") : "TMDB"} #{Math.abs(id)}
                              </Link>
                            </span>
                          ))}
                        </span>
                      </p>
                    )}
                    {targetCollectionNames.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {t("pending_barcode_target_collections", targetCollectionNames.join(", "))}
                      </p>
                    )}
                    {missingSeasons(card) && (
                      <p className="mt-1 flex items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1 text-xs text-warning">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span>{t("pending_seasons_required")}</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" disabled={isProcessing || missingSeasons(card)} onClick={() => approve(card)}>
                        {t("action_accept")}
                      </Button>
                      {card.kind === "single" && isSeries(card.item.pending.tmdb_movie_id) && (
                        <Button
                          size="sm"
                          variant={needsSeasons(card.item.pending) ? "default" : "outline"}
                          disabled={isProcessing}
                          onClick={() => setSeasonsFor(card.item.pending)}
                        >
                          <ListChecks className="size-4" aria-hidden />
                          {t(needsSeasons(card.item.pending) ? "pending_seasons_choose" : "pending_seasons_change")}
                        </Button>
                      )}
                      <Button size="sm" variant="outline" disabled={isProcessing} onClick={() => reject(card)}>
                        {t("action_reject")}
                      </Button>
                      {card.kind === "single" && (
                        <Button size="sm" variant="outline" disabled={isProcessing} onClick={() => setEditing(card.item.pending)}>
                          {t("pending_edit_approve_button")}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <PendingSeasonsDialog
        key={`seasons-${seasonsFor?.id ?? "none"}`}
        pending={seasonsFor}
        onOpenChange={(open) => !open && setSeasonsFor(null)}
        onSaved={seasonsSaved}
      />

      <PendingEditDialog
        key={editing?.id ?? "none"}
        pending={editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onApproved={(pendingId) => {
          setEditing(null);
          setCards((prev) => prev.filter((c) => !c.pendingIds.includes(pendingId)));
          router.refresh();
        }}
      />
    </div>
  );
}
