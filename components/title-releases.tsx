import Link from "next/link";
import { languageName, REGION_FREE } from "@/lib/copy-details";
import { editionLabel } from "@/lib/edition-label";
import { format, type Dictionary, type Locale } from "@/lib/i18n/dictionary";
import { allReleasesLabel, releaseCompareFields, sortPublicReleases, titleOverviewPath, type ReleaseCompareField } from "@/lib/public-title";
import { releasePath, type PublicRelease } from "@/lib/public-release";
import { seasonsShort } from "@/lib/seasons";

const FIELD_LABEL: Record<ReleaseCompareField, keyof Dictionary> = {
  format: "uitgave_format",
  edition: "uitgave_edition",
  cut: "details_cut",
  label: "details_label",
  region: "details_region",
  audio: "details_audio",
  subtitles: "details_subtitles",
  seasons: "uitgave_seasons",
  box: "uitgave_box",
};

function fieldValue(field: ReleaseCompareField, release: PublicRelease, titleId: number, locale: Locale, dict: Dictionary): string {
  const film = release.films.find((item) => item.tmdbId === titleId) ?? release.films[0];
  switch (field) {
    case "format":
      return release.type;
    case "edition":
      return editionLabel(release.editie, locale);
    case "cut":
      return release.cut?.trim() ?? "";
    case "label":
      return release.label?.trim() ?? "";
    case "region":
      if (!release.region?.trim()) return "";
      return release.region === REGION_FREE ? dict.details_region_free : format(dict.details_region_value, release.region);
    case "audio":
      return release.audio.map((code) => languageName(code, locale)).join(", ");
    case "subtitles":
      return release.subtitles.map((code) => languageName(code, locale)).join(", ");
    case "seasons":
      return seasonsShort(film?.seasons)?.label ?? "";
    case "box":
      return release.boxName?.trim() || (release.isBox ? dict.uitgave_box : "");
  }
}

function ReleaseLink({ release, dict }: { release: PublicRelease; dict: Dictionary }) {
  return (
    <Link
      href={releasePath(release.barcode)}
      className="inline-flex flex-col rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span>{dict.titel_open_release}</span>
      <span className="font-mono text-xs font-normal">{release.barcode}</span>
    </Link>
  );
}

/** Comparison table from `md` up, one card per release below that. Hidden
 * with `display: none`, so a screen reader only gets the layout that fits. */
export function TitleReleases({
  releases,
  titleId,
  series,
  locale,
  dict,
  caption,
}: {
  releases: PublicRelease[];
  titleId: number;
  series: boolean;
  locale: Locale;
  dict: Dictionary;
  caption: string;
}) {
  const ordered = sortPublicReleases(releases);
  const fields = releaseCompareFields(ordered, series);
  return (
    <>
      <div className="hidden overflow-x-auto rounded-card border border-border/70 md:block">
        <table className="w-full min-w-[40rem] border-separate border-spacing-0 text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {fields.map((field) => (
                <th key={field} scope="col" className="px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {dict[FIELD_LABEL[field]]}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {dict.uitgave_ean}
              </th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((release) => (
              <tr key={release.barcode}>
                {fields.map((field) => {
                  const value = fieldValue(field, release, titleId, locale, dict);
                  return (
                    <td key={field} className="border-t border-border/70 px-3 py-3 align-top">
                      {value || <span className="text-muted-foreground">—</span>}
                    </td>
                  );
                })}
                <td className="border-t border-border/70 px-3 py-3 align-top">
                  <ReleaseLink release={release} dict={dict} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {ordered.map((release) => (
          <li key={release.barcode} className="rounded-card border border-border/70 bg-card p-4">
            <h3 className="font-medium">{release.type}</h3>
            <p className="text-sm text-muted-foreground">{editionLabel(release.editie, locale)}</p>
            <ReleaseFacts release={release} titleId={titleId} locale={locale} dict={dict} fields={fields} />
            <div className="mt-3">
              <ReleaseLink release={release} dict={dict} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ReleaseFacts({
  release,
  titleId,
  locale,
  dict,
  fields,
}: {
  release: PublicRelease;
  titleId: number;
  locale: Locale;
  dict: Dictionary;
  fields: ReleaseCompareField[];
}) {
  const details = fields
    .filter((field) => field !== "format" && field !== "edition")
    .flatMap((field) => {
      const value = fieldValue(field, release, titleId, locale, dict);
      return value ? [{ field, value }] : [];
    });
  if (details.length === 0) return null;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-3">
      {details.map((detail) => (
        <div key={detail.field}>
          <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{dict[FIELD_LABEL[detail.field]]}</dt>
          <dd className="text-sm">{detail.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Link from a catalogue card or a single release to the title overview. */
export function AllReleasesLink({
  titleId,
  name,
  count,
  dict,
}: {
  titleId: number;
  name: string;
  count?: number;
  dict: Dictionary;
}) {
  const href = titleOverviewPath(titleId);
  if (!href) return null;
  return (
    <Link
      href={href}
      className="rounded-sm text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {allReleasesLabel(name, count, dict.titel_releases_link, dict.titel_releases_link_count)}
    </Link>
  );
}
