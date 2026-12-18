"use client";

import { useEffect, useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";
import { deleteBarcode } from "@/actions/approvals";
import { lookupCatalogTitle, saveBarcodeCatalogRow, type CatalogBarcodeDetail, type SaveBarcodeResult } from "@/actions/admin-barcodes";
import { getSeriesSeasons } from "@/actions/series";
import { MovieSearchPickerDialog } from "@/components/movie-search-picker-dialog";
import { Poster } from "@/components/movie/poster";
import { SeasonsPicker } from "@/components/seasons-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { mergeSeasonOptions, type ReleaseMeta, type SeasonChoice } from "@/lib/admin/barcode-catalog";
import { CUTS, LABELS, LANGUAGES, REGION_FREE, languageName, regionsFor } from "@/lib/copy-details";
import { editionLabel } from "@/lib/edition-label";
import { useT } from "@/lib/i18n/locale-provider";
import { parseSeasons } from "@/lib/seasons";
import { titleHref } from "@/lib/titles";
import type { MovieSummaryDto } from "@/types/tmdb";

const NONE = "__none";
const OTHER = "__other";

const SAVE_ERROR = {
  invalid: "admin_manage_films_error_invalid",
  type: "admin_manage_films_error_type",
  editie: "admin_manage_films_error_editie",
  seasons: "admin_manage_films_error_seasons",
  duplicate: "admin_manage_films_error_duplicate",
  not_found: "admin_manage_films_error_not_found",
} as const satisfies Record<Exclude<SaveBarcodeResult["error"], null>, string>;

function LanguagePicker({ id, label, value, onChange }: { id: string; label: string; value: string[]; onChange: (next: string[]) => void }) {
  const { t, locale } = useT();
  const options = useMemo(
    () =>
      LANGUAGES.filter((code) => !value.includes(code))
        .map((code) => ({ code, name: languageName(code, locale) }))
        .sort((a, b) => a.name.localeCompare(b.name, locale)),
    [value, locale],
  );
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((code) => (
            <li key={code}>
              <span className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-xs ring-1 ring-inset ring-border">
                {languageName(code, locale)}
                <button
                  type="button"
                  onClick={() => onChange(value.filter((item) => item !== code))}
                  className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label={t("details_remove_language", languageName(code, locale))}
                >
                  <X className="size-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Select key={value.join(",")} onValueChange={(code) => onChange([...value, code])}>
        <SelectTrigger id={id} className="w-full sm:w-64">
          <SelectValue placeholder={t("details_add_language")} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.code} value={option.code}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function withCurrent(options: string[], current: string): string[] {
  return options.includes(current) ? options : [current, ...options];
}

/** Edit one `public.barcodes` row. The generated kind is shown from the
 * title id and is not part of the save. */
export function AdminBarcodeEditClient({
  row,
  mediaTypes,
  edities,
  backHref,
}: {
  row: CatalogBarcodeDetail;
  mediaTypes: string[];
  edities: string[];
  backHref: string;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const baseId = useId();
  const [preview, setPreview] = useState({ title: row.title, poster: row.poster, year: row.year });
  const [barcode, setBarcode] = useState(row.barcode);
  const [tmdbId, setTmdbId] = useState(row.tmdb_movie_id);
  const [tmdbText, setTmdbText] = useState(String(row.tmdb_movie_id));
  const [type, setType] = useState(row.type);
  const [editie, setEditie] = useState(row.editie);
  const [seasons, setSeasons] = useState<number[]>(row.seasons ?? []);
  const [seasonsText, setSeasonsText] = useState((row.seasons ?? []).join(", "));
  const [seasonOptions, setSeasonOptions] = useState<SeasonChoice[]>(row.seasonOptions);
  const [isBox, setIsBox] = useState(row.is_box);
  const [boxName, setBoxName] = useState(row.box_name ?? "");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const initialCut = row.releaseMeta?.cut ?? "";
  const knownCut = (CUTS as readonly string[]).includes(initialCut);
  const [cutChoice, setCutChoice] = useState(initialCut ? (knownCut ? initialCut : OTHER) : NONE);
  const [cutOther, setCutOther] = useState(knownCut ? "" : initialCut);
  const [label, setLabel] = useState(row.releaseMeta?.label ?? "");
  const initialRegion = row.releaseMeta?.region ?? "";
  const [region, setRegion] = useState(initialRegion || NONE);
  const [audio, setAudio] = useState<string[]>(row.releaseMeta?.audio_languages ?? []);
  const [subs, setSubs] = useState<string[]>(row.releaseMeta?.subtitle_languages ?? []);

  useEffect(() => {
    if (tmdbId >= 0) return;
    let cancelled = false;
    getSeriesSeasons(tmdbId).then((list) => {
      if (!cancelled) setSeasonOptions(mergeSeasonOptions(list, tmdbId === row.tmdb_movie_id ? row.seasons : []));
    });
    return () => {
      cancelled = true;
    };
  }, [tmdbId, row.tmdb_movie_id, row.seasons]);

  useEffect(() => {
    if (tmdbId === row.tmdb_movie_id) return;
    let cancelled = false;
    lookupCatalogTitle(tmdbId).then((found) => {
      if (!cancelled && found) setPreview(found);
    });
    return () => {
      cancelled = true;
    };
  }, [tmdbId, row.tmdb_movie_id]);

  function commitTitleId(next: number, nextPreview?: { title: string; poster: string | null; year: string | null }) {
    setTmdbText(String(next));
    if (nextPreview) setPreview(nextPreview);
    if (next === tmdbId) return;
    setTmdbId(next);
    setSeasons(next === row.tmdb_movie_id ? (row.seasons ?? []) : []);
    setSeasonsText(next === row.tmdb_movie_id ? (row.seasons ?? []).join(", ") : "");
    if (next >= 0) setSeasonOptions([]);
  }

  function onPick(movie: MovieSummaryDto) {
    const year = movie.release_date?.slice(0, 4);
    commitTitleId(movie.id, {
      title: movie.title,
      poster: movie.poster_path,
      year: year && /^\d{4}$/.test(year) ? year : null,
    });
    setPickerOpen(false);
  }

  function releasePayload(): ReleaseMeta {
    const cut = cutChoice === NONE ? null : cutChoice === OTHER ? cutOther.trim() || null : cutChoice;
    return {
      cut,
      label: label.trim() || null,
      region: region === NONE ? null : region,
      audio_languages: audio,
      subtitle_languages: subs,
    };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const text = tmdbText.trim();
    if (!/^-?\d+$/.test(text)) {
      toast.error(t("admin_manage_films_error_invalid"));
      return;
    }
    const titleId = Number(text);
    if (titleId === 0 || Math.abs(titleId) > 2_147_483_647) {
      toast.error(t("admin_manage_films_error_invalid"));
      return;
    }
    const series = titleId < 0;
    const seasonValue = !series ? null : titleId === tmdbId && seasonOptions.length > 0 ? seasons : parseSeasons(seasonsText);
    setSaving(true);
    try {
      const result = await saveBarcodeCatalogRow(row.id, {
        barcode,
        tmdb_movie_id: titleId,
        type,
        editie,
        seasons: seasonValue,
        is_box: isBox,
        box_name: isBox ? boxName : null,
        box_group_id: isBox ? row.box_group_id : null,
        ...(row.releaseMeta ? releasePayload() : {}),
      });
      if (result.error) {
        toast.error(t(SAVE_ERROR[result.error]));
        if (result.error === "not_found") router.push(backHref);
        return;
      }
      toast.success(t("admin_manage_films_saved"));
      if (row.releaseMeta && !result.releaseMetaSaved) toast.warning(t("admin_manage_films_release_skipped"));
      if (titleId !== tmdbId) commitTitleId(titleId);
      router.refresh();
    } catch {
      toast.error(t("admin_manage_films_error_action"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteBarcode(row.id);
      router.push(backHref);
      router.refresh();
    } catch {
      toast.error(t("admin_manage_films_error_action"));
      setDeleting(false);
    }
  }

  const name = preview.title ?? t("admin_manage_films_title_unknown");
  const added = row.created_at
    ? t("admin_manage_films_field_added", new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "nl-NL", { dateStyle: "medium" }).format(new Date(row.created_at)))
    : null;
  const regionOptions = Array.from(new Set([...regionsFor(type), ...(initialRegion ? [initialRegion] : [])]));
  const showRelease = row.releaseMeta !== null;

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <div className="flex gap-4">
        <span aria-hidden className="shrink-0">
          <Poster path={preview.poster} title={name} size="sm" className="w-24" />
        </span>
        <div className="min-w-0 flex flex-col gap-1">
          <Link href={titleHref(tmdbId)} className="font-display text-2xl font-semibold tracking-tight hover:text-primary">
            {name}
            {preview.year ? <span className="ml-2 text-lg font-normal text-muted-foreground">{preview.year}</span> : null}
          </Link>
          <p className="text-sm text-muted-foreground">
            {tmdbId < 0 ? t("admin_manage_films_field_kind_tv") : t("admin_manage_films_field_kind_movie")}
            {added ? ` · ${added}` : ""}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor={`${baseId}-barcode`}>{t("label_barcode")}</Label>
          <Input id={`${baseId}-barcode`} value={barcode} onChange={(event) => setBarcode(event.target.value)} maxLength={64} required className="font-mono" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${baseId}-tmdb`}>{t("admin_manage_films_field_tmdb")}</Label>
          <Input
            id={`${baseId}-tmdb`}
            inputMode="numeric"
            value={tmdbText}
            onChange={(event) => {
              const text = event.target.value;
              setTmdbText(text);
              if (/^-?\d+$/.test(text)) {
                const next = Number(text);
                if (next !== 0 && Math.abs(next) <= 2_147_483_647) commitTitleId(next);
              }
            }}
          />
          <p className="text-xs text-muted-foreground">{t("admin_manage_films_field_tmdb_hint")}</p>
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setPickerOpen(true)}>
            {t("admin_manage_films_pick_title")}
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${baseId}-type`}>{t("label_type")}</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger id={`${baseId}-type`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {withCurrent(mediaTypes, type).map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${baseId}-editie`}>{t("add_to_collection_editie_label")}</Label>
          <Select value={editie} onValueChange={setEditie}>
            <SelectTrigger id={`${baseId}-editie`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {withCurrent(edities, editie).map((option) => (
                <SelectItem key={option} value={option}>
                  {editionLabel(option, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {tmdbId < 0 && (
        <div className="flex flex-col gap-2" role="group" aria-labelledby={`${baseId}-seasons-label`}>
          <Label id={`${baseId}-seasons-label`}>{t("admin_manage_films_field_seasons")}</Label>
          {seasonOptions.length > 0 ? (
            <SeasonsPicker seasons={seasonOptions} value={seasons} onChange={setSeasons} />
          ) : (
            <Input
              id={`${baseId}-seasons`}
              value={seasonsText}
              onChange={(event) => setSeasonsText(event.target.value)}
              placeholder={t("import_seasons_placeholder")}
              aria-labelledby={`${baseId}-seasons-label`}
            />
          )}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={isBox} onCheckedChange={(value) => setIsBox(value === true)} />
          {t("admin_manage_films_field_box")}
        </label>
        {isBox && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${baseId}-box`}>{t("admin_manage_films_field_box_name")}</Label>
            <Input id={`${baseId}-box`} value={boxName} onChange={(event) => setBoxName(event.target.value)} maxLength={200} />
            {row.box_group_id && (
              <p className="text-xs text-muted-foreground">
                {t("admin_manage_films_box_group")} <span className="font-mono">{row.box_group_id}</span>
              </p>
            )}
          </div>
        )}
      </div>

      {showRelease && (
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">{t("admin_manage_films_release_title")}</p>
            <p className="text-xs text-muted-foreground">{t("admin_manage_films_release_hint")}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${baseId}-cut`}>{t("details_cut")}</Label>
              <Select value={cutChoice} onValueChange={setCutChoice}>
                <SelectTrigger id={`${baseId}-cut`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("details_cut_none")}</SelectItem>
                  {CUTS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                  <SelectItem value={OTHER}>{t("details_cut_other")}</SelectItem>
                </SelectContent>
              </Select>
              {cutChoice === OTHER && (
                <Input
                  aria-label={t("details_cut_other")}
                  placeholder={t("details_cut_other_placeholder")}
                  maxLength={60}
                  value={cutOther}
                  onChange={(event) => setCutOther(event.target.value)}
                />
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${baseId}-label`}>{t("details_label")}</Label>
              <Input
                id={`${baseId}-label`}
                list={`${baseId}-labels`}
                placeholder={t("details_label_placeholder")}
                maxLength={80}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
              <datalist id={`${baseId}-labels`}>
                {LABELS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:w-1/2">
            <Label htmlFor={`${baseId}-region`}>{t("details_region")}</Label>
            <Select value={region} onValueChange={setRegion}>
              <SelectTrigger id={`${baseId}-region`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("details_cut_none")}</SelectItem>
                {regionOptions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option === REGION_FREE ? t("details_region_free") : t("details_region_value", option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/4k|uhd/i.test(type) && <p className="text-xs text-muted-foreground">{t("details_region_4k_hint")}</p>}
          </div>
          <LanguagePicker id={`${baseId}-audio`} label={t("details_audio")} value={audio} onChange={setAudio} />
          <LanguagePicker id={`${baseId}-subs`} label={t("details_subtitles")} value={subs} onChange={setSubs} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || deleting}>
          {t("action_save")}
        </Button>
        <Button type="button" variant="destructive" disabled={saving || deleting} onClick={() => setPendingDelete(true)}>
          {t("action_delete")}
        </Button>
      </div>

      <MovieSearchPickerDialog open={pickerOpen} onOpenChange={setPickerOpen} onSelect={onPick} />

      <Dialog open={pendingDelete} onOpenChange={(open) => !open && setPendingDelete(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin_manage_films_delete_title")}</DialogTitle>
            <DialogDescription>{t("admin_manage_films_delete_confirm_text", row.barcode)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(false)}>
              {t("action_cancel")}
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={remove}>
              {t("action_delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
