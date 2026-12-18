"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { reviewMetadataSuggestion, type SuggestionReviewResult } from "@/actions/metadata-suggestions";
import { Button } from "@/components/ui/button";
import { languageName } from "@/lib/copy-details";
import { useT } from "@/lib/i18n/locale-provider";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { MetaField, MetadataSuggestionReview, NormalizedMeta } from "@/lib/metadata-suggestion";
import { releasePath } from "@/lib/public-release";

const FIELDS: { key: MetaField; label: keyof Dictionary }[] = [
  { key: "cut", label: "details_cut" },
  { key: "label", label: "details_label" },
  { key: "region", label: "details_region" },
  { key: "audio_languages", label: "details_audio" },
  { key: "subtitle_languages", label: "details_subtitles" },
];

function showValue(field: MetaField, meta: NormalizedMeta, empty: string, free: string, locale: string): string {
  if (field === "audio_languages" || field === "subtitle_languages") {
    const codes = meta[field];
    return codes.length ? codes.map((code) => languageName(code, locale)).join(", ") : empty;
  }
  const value = meta[field];
  if (!value) return empty;
  if (field === "region" && value === "Regiovrij") return free;
  return value;
}

export function MetadataSuggestionsClient({ items }: { items: MetadataSuggestionReview[] }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const when = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "nl-NL", { dateStyle: "medium", timeStyle: "short" });

  async function review(id: string, decision: "approve" | "reject") {
    setBusy(id);
    try {
      const result: SuggestionReviewResult = await reviewMetadataSuggestion(id, decision);
      if (result === "ok") {
        toast.success(t(decision === "approve" ? "admin_metadata_suggestions_approved" : "admin_metadata_suggestions_rejected"));
        router.refresh();
        return;
      }
      const key =
        result === "missing"
          ? "admin_metadata_suggestions_missing"
          : result === "gone"
            ? "admin_metadata_suggestions_gone"
            : result === "not_ready"
              ? "admin_metadata_suggestions_not_ready"
              : "admin_metadata_suggestions_error";
      toast.error(t(key));
      if (result === "gone") router.refresh();
    } catch {
      toast.error(t("admin_metadata_suggestions_error"));
    } finally {
      setBusy(null);
    }
  }

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("admin_metadata_suggestions_empty")}</p>;
  }

  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) => {
        const author = item.authorName || t("admin_metadata_suggestions_member");
        return (
          <li key={item.id} className="flex flex-col gap-4 rounded-card border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-sm">{item.barcode}</p>
                <p className="text-xs text-muted-foreground">
                  {t("admin_metadata_suggestions_from", author)}
                  {item.createdAt ? ` · ${when.format(new Date(item.createdAt))}` : ""}
                </p>
              </div>
              <Link href={releasePath(item.barcode)} className="text-sm font-medium text-primary hover:underline" target="_blank" rel="noreferrer">
                {t("admin_metadata_suggestions_open")}
              </Link>
            </div>
            {item.note && <p className="text-sm">{t("admin_metadata_suggestions_note", item.note)}</p>}
            {item.mixed && <p className="text-sm text-muted-foreground">{t("admin_metadata_suggestions_mixed")}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <MetaColumn title={t("admin_metadata_suggestions_current")} meta={item.current} changed={[]} empty={t("admin_metadata_suggestions_empty_value")} free={t("details_region_free")} locale={locale} t={t} />
              <MetaColumn title={t("admin_metadata_suggestions_proposed")} meta={item.proposed} changed={item.changed} empty={t("admin_metadata_suggestions_empty_value")} free={t("details_region_free")} locale={locale} t={t} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy === item.id} onClick={() => review(item.id, "approve")}>
                {t("admin_metadata_suggestions_approve")}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy === item.id} onClick={() => review(item.id, "reject")}>
                {t("admin_metadata_suggestions_reject")}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function MetaColumn({
  title,
  meta,
  changed,
  empty,
  free,
  locale,
  t,
}: {
  title: string;
  meta: NormalizedMeta;
  changed: MetaField[];
  empty: string;
  free: string;
  locale: string;
  t: (key: keyof Dictionary, ...args: Array<string | number>) => string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      <dl className="flex flex-col gap-2">
        {FIELDS.map((field) => {
          const differs = changed.includes(field.key);
          return (
            <div key={field.key} className={differs ? "rounded-md bg-primary/10 px-2 py-1" : "px-2 py-1"}>
              <dt className="text-xs text-muted-foreground">{t(field.label)}</dt>
              <dd className="text-sm">{showValue(field.key, meta, empty, free, locale)}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
