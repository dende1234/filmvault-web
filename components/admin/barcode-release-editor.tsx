"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { toast } from "sonner";
import { updateBarcodeDetails } from "@/actions/approvals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CUTS, LABELS, LANGUAGES, REGION_FREE, languageName, regionsFor, type CopyDetailsInput } from "@/lib/copy-details";
import { useT } from "@/lib/i18n/locale-provider";
import { releasePath } from "@/lib/public-release";
import type { Barcode } from "@/types/database";

const NONE = "__none";
const OTHER = "__other";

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
        <SelectTrigger id={id} className="w-full">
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

/** View and edit the catalogue release fields on one `barcodes` row. */
export function BarcodeReleaseEditor({ barcode, onSaved }: { barcode: Barcode; onSaved: (next: Barcode) => void }) {
  const { t } = useT();
  const baseId = useId();
  const initialCut = barcode.cut ?? "";
  const knownCut = (CUTS as readonly string[]).includes(initialCut);
  const [cutChoice, setCutChoice] = useState(initialCut ? (knownCut ? initialCut : OTHER) : NONE);
  const [cutOther, setCutOther] = useState(knownCut ? "" : initialCut);
  const [label, setLabel] = useState(barcode.label ?? "");
  const [audio, setAudio] = useState<string[]>(barcode.audio_languages ?? []);
  const [subs, setSubs] = useState<string[]>(barcode.subtitle_languages ?? []);
  const initialRegion = barcode.region ?? "";
  const [region, setRegion] = useState(initialRegion || NONE);
  const [saving, setSaving] = useState(false);
  const regionOptions = Array.from(new Set([...regionsFor(barcode.type), ...(initialRegion ? [initialRegion] : [])]));
  const cut = cutChoice === NONE ? "" : cutChoice === OTHER ? cutOther.trim() : cutChoice;
  const regionValue = region === NONE ? "" : region;

  async function save() {
    setSaving(true);
    const meta: CopyDetailsInput = {
      cut: cut || null,
      label: label.trim() || null,
      region: regionValue || null,
      audioLanguages: audio,
      subtitleLanguages: subs,
    };
    try {
      const result = await updateBarcodeDetails(barcode.id, barcode.type, barcode.editie, meta);
      if (result === "not_ready") {
        toast.error(t("release_meta_not_ready"));
        return;
      }
      toast.success(t("release_meta_saved"));
      onSaved({
        ...barcode,
        cut: meta.cut ?? null,
        label: meta.label ?? null,
        region: meta.region ?? null,
        audio_languages: audio,
        subtitle_languages: subs,
      });
    } catch {
      toast.error(t("admin_manage_films_error_action"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-border/70 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{t("release_meta_title")}</p>
          <p className="text-xs text-muted-foreground">{t("release_meta_hint")}</p>
        </div>
        <Link href={releasePath(barcode.barcode)} className="text-xs font-medium text-primary hover:underline">
          {t("release_meta_public")}
        </Link>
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
      </div>
      <LanguagePicker id={`${baseId}-audio`} label={t("details_audio")} value={audio} onChange={setAudio} />
      <LanguagePicker id={`${baseId}-subs`} label={t("details_subtitles")} value={subs} onChange={setSubs} />
      <Button type="button" size="sm" className="w-fit" onClick={save} disabled={saving || (cutChoice === OTHER && !cutOther.trim())}>
        {t("action_save")}
      </Button>
    </div>
  );
}
