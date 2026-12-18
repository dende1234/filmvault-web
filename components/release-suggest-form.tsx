"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";
import { submitMetadataSuggestion, type SuggestionSubmitResult } from "@/actions/metadata-suggestions";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CUTS, LABELS, LANGUAGES, REGION_FREE, languageName, regionsFor } from "@/lib/copy-details";
import { useT } from "@/lib/i18n/locale-provider";
import {
  formMeta,
  prepareSuggestion,
  type MyMetadataSuggestion,
  type NormalizedMeta,
} from "@/lib/metadata-suggestion";
import { releasePath } from "@/lib/public-release";

const NONE = "__none";
const OTHER = "__other";

const ERROR_KEY = {
  not_ready: "suggest_not_ready",
  unchanged: "suggest_unchanged",
  invalid: "suggest_invalid",
  not_found: "suggest_not_found",
  rate: "suggest_rate",
} as const satisfies Record<Exclude<SuggestionSubmitResult, "ok">, "suggest_not_ready" | "suggest_unchanged" | "suggest_invalid" | "suggest_not_found" | "suggest_rate">;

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

/** Suggest missing release details, or report a correction. Signed-out
 * visitors get a real link back to this page after they sign in. */
export function ReleaseSuggestForm({
  signedIn,
  barcode,
  format,
  current,
  pending,
  missingDetails = false,
}: {
  signedIn: boolean;
  barcode: string;
  format: string;
  current: NormalizedMeta;
  pending: MyMetadataSuggestion | null;
  /** Signed-out visitors, and this release has no label, region or languages. */
  missingDetails?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const baseId = useId();
  const seed = formMeta(pending?.meta ?? current);
  const knownCut = (CUTS as readonly string[]).includes(seed.cut ?? "");
  const [cutChoice, setCutChoice] = useState(seed.cut ? (knownCut ? seed.cut : OTHER) : NONE);
  const [cutOther, setCutOther] = useState(knownCut ? "" : (seed.cut ?? ""));
  const [label, setLabel] = useState(seed.label ?? "");
  const [audio, setAudio] = useState<string[]>(seed.audio_languages);
  const [subs, setSubs] = useState<string[]>(seed.subtitle_languages);
  const regionOptions = Array.from(new Set([...regionsFor(format), ...(seed.region ? [seed.region] : [])]));
  const [region, setRegion] = useState(seed.region && regionOptions.includes(seed.region) ? seed.region : NONE);
  const [note, setNote] = useState(pending?.note ?? "");
  const [saving, setSaving] = useState(false);

  const cut = cutChoice === NONE ? "" : cutChoice === OTHER ? cutOther.trim() : cutChoice;
  const regionValue = region === NONE ? "" : region;
  const cutInvalid = cutChoice === OTHER && !cutOther.trim();
  const prepared = prepareSuggestion(
    { cut, label, region: regionValue, audioLanguages: audio, subtitleLanguages: subs, note },
    current,
  );
  const canSend = !!prepared?.changed && !cutInvalid && !saving;
  const loginHref = `/login?next=${encodeURIComponent(releasePath(barcode))}`;

  async function send() {
    if (!prepared?.changed || cutInvalid) {
      toast.error(t("suggest_unchanged"));
      return;
    }
    setSaving(true);
    try {
      const result = await submitMetadataSuggestion(barcode, {
        cut: prepared.meta.cut,
        label: prepared.meta.label,
        region: prepared.meta.region,
        audioLanguages: prepared.meta.audio_languages,
        subtitleLanguages: prepared.meta.subtitle_languages,
        note: prepared.note,
      });
      if (result === "ok") {
        toast.success(t("suggest_sent"));
        router.refresh();
        return;
      }
      toast.error(t(ERROR_KEY[result]));
    } catch {
      toast.error(t("suggest_error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-card border border-border/70 bg-card p-5" aria-labelledby={`${baseId}-title`}>
      <div className="flex flex-col gap-1">
        <h2 id={`${baseId}-title`} className="font-display text-2xl font-semibold tracking-tight">
          {t("suggest_title")}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">{signedIn ? t("suggest_body") : t("suggest_signed_out")}</p>
      </div>

      {!signedIn ? (
        <div className="flex flex-col items-start gap-3">
          {missingDetails && (
            <p className="max-w-prose text-sm text-foreground">
              {t("uitgave_missing_nudge")}{" "}
              <Link href="/register?ref=uitgave" className="font-medium text-primary underline-offset-2 hover:underline">
                {t("uitgave_missing_signup")}
              </Link>
            </p>
          )}
          <Button asChild className="w-fit">
            <Link href={loginHref}>{t("suggest_sign_in")}</Link>
          </Button>
          {missingDetails && (
            <Link href="/voorbeeld" className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
              {t("uitgave_try_without_account")}
            </Link>
          )}
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {pending && <p className="text-sm text-muted-foreground">{t("suggest_pending")}</p>}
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
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${baseId}-note`}>{t("suggest_note_label")}</Label>
            <Textarea
              id={`${baseId}-note`}
              maxLength={400}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("suggest_note_placeholder")}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Button type="submit" className="w-fit" disabled={!canSend} aria-describedby={!prepared?.changed ? `${baseId}-hint` : undefined}>
              {t("suggest_submit")}
            </Button>
            {!prepared?.changed && (
              <p id={`${baseId}-hint`} className="text-sm text-muted-foreground">
                {t("suggest_need_change")}
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
