import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getMyMetadataSuggestion } from "@/actions/metadata-suggestions";
import { countPublicReleasesByTitle, getPublicRelease } from "@/actions/public-releases";
import { GuideShell } from "@/components/guide-shell";
import { ReleaseSuggestForm } from "@/components/release-suggest-form";
import { AllReleasesLink } from "@/components/title-releases";
import { Poster } from "@/components/movie/poster";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDictionary, format, type Dictionary } from "@/lib/i18n/dictionary";
import { editionLabel } from "@/lib/edition-label";
import { languageName } from "@/lib/copy-details";
import { getLocale } from "@/lib/preferences";
import { storedMeta } from "@/lib/metadata-suggestion";
import { clipText, releaseDetailsMissing, releaseJsonLd, releasePath, yearFromDate, type PublicRelease, type ReleaseTitleInfo } from "@/lib/public-release";
import { titleOverviewPath } from "@/lib/public-title";
import { isSeries, titleHref } from "@/lib/titles";
import { seasonsShort } from "@/lib/seasons";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd, jsonLdHtml } from "@/lib/structured-data";
import { createClient } from "@/lib/supabase/server";
import { getTitleDetail } from "@/lib/tmdb/server";
import { posterUrl } from "@/types/tmdb";

type Props = { params: Promise<{ barcode: string }> };

const load = cache(async (barcode: string) => getPublicRelease(decodeURIComponent(barcode)));

const titlesForBarcode = cache(async (barcode: string, locale: string) => {
  const release = await load(barcode);
  if (!release) return [] as ReleaseTitleInfo[];
  return titlesFor(release, locale);
});

async function titlesFor(release: PublicRelease, locale: string): Promise<ReleaseTitleInfo[]> {
  return Promise.all(
    release.films.map(async (film) => {
      const detail = await getTitleDetail(film.tmdbId, locale).catch(() => null);
      return {
        tmdbId: film.tmdbId,
        name: detail?.title ?? `TMDB #${Math.abs(film.tmdbId)}`,
        overview: detail?.overview?.trim() || null,
        year: yearFromDate(detail?.release_date),
        image: posterUrl(detail?.poster_path ?? null, "w500"),
        posterPath: detail?.poster_path ?? null,
      };
    }),
  );
}

function headline(release: PublicRelease, titles: ReleaseTitleInfo[]) {
  if (release.isBox) return release.boxName ?? titles.map((title) => title.name).join(" + ");
  return titles[0]?.name ?? release.barcode;
}

function descriptionFor(dict: Dictionary, locale: string, release: PublicRelease, titles: ReleaseTitleInfo[]) {
  const name = headline(release, titles);
  const year = titles[0]?.year;
  const languages = (codes: string[]) => codes.map((code) => languageName(code, locale)).join(", ");
  const lead = format(dict.uitgave_meta_lead, name, year ? ` (${year})` : "", release.type);
  const parts = [
    lead,
    release.editie !== "Normaal" ? release.editie : null,
    release.label,
    release.region ? (release.region === "Regiovrij" ? dict.details_region_free : format(dict.details_region_value, release.region)) : null,
    release.subtitles.length ? format(dict.uitgave_meta_subs, languages(release.subtitles)) : null,
    format(dict.uitgave_meta_ean, release.barcode),
  ].filter(Boolean);
  const overview = titles.find((title) => title.overview)?.overview;
  return clipText(`${parts.join(" · ")}.${overview ? ` ${overview}` : ""}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { barcode } = await params;
  const release = await load(barcode);
  const dict = getDictionary(await getLocale());
  if (!release) return { title: dict.catalog_title, robots: { index: false, follow: false } };
  const locale = await getLocale();
  const titles = await titlesForBarcode(barcode, locale);
  const name = headline(release, titles);
  const title = format(dict.uitgave_meta_title, name, release.type, release.barcode);
  const description = descriptionFor(dict, locale, release, titles);
  const path = releasePath(release.barcode);
  return {
    title,
    description,
    alternates: { canonical: path },
    // The share image is ./opengraph-image.tsx. Setting images here would replace it.
    openGraph: {
      title,
      description,
      url: path,
      type: "website",
    },
  };
}

export default async function ReleasePage({ params }: Props) {
  const { barcode } = await params;
  const locale = await getLocale();
  const dict = getDictionary(locale);
  const release = await load(barcode);
  if (!release) notFound();
  const [titles, counts, signedIn] = await Promise.all([
    titlesForBarcode(barcode, locale),
    countPublicReleasesByTitle(release.films.map((film) => film.tmdbId)),
    (async () => {
      try {
        const supabase = await createClient();
        return !!(await supabase.auth.getUser()).data.user;
      } catch {
        return false;
      }
    })(),
  ]);
  const name = headline(release, titles);
  const canonical = `${SITE_URL}${releasePath(release.barcode)}`;
  const jsonLd = releaseJsonLd(release, titles, canonical);
  const pending = signedIn ? await getMyMetadataSuggestion(release.barcode) : null;
  const addHref = signedIn ? titleHref(release.films[0]?.tmdbId ?? 0) : `/register?ref=uitgave`;
  const catalogueMeta = storedMeta({
    cut: release.cut,
    label: release.label,
    region: release.region,
    audio_languages: release.audio,
    subtitle_languages: release.subtitles,
  });
  const titleLinks = release.films.filter((film, index, all) => all.findIndex((item) => item.tmdbId === film.tmdbId) === index);
  const sole = !release.isBox && titleLinks.length === 1 ? titleLinks[0] : null;
  const solePath = sole ? titleOverviewPath(sole.tmdbId) : null;
  const soleName = sole ? titles.find((item) => item.tmdbId === sole.tmdbId)?.name : null;
  const releaseCrumb = soleName && soleName === name ? `${name} (${release.type})` : name;
  const crumbs = breadcrumbJsonLd(SITE_URL, [
    { name: SITE_NAME, path: "/" },
    { name: dict.catalog_kicker, path: "/catalogus" },
    ...(solePath && soleName ? [{ name: soleName, path: solePath }] : []),
    { name: releaseCrumb, path: releasePath(release.barcode) },
  ]);

  return (
    <GuideShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(crumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <Link href="/catalogus" className="text-sm font-medium text-primary hover:underline">
        {dict.uitgave_back}
      </Link>
      <article className="mt-6 flex flex-col gap-8">
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="flex shrink-0 gap-3">
            {titles.slice(0, 4).map((title) => (
              <Poster key={title.tmdbId} path={title.posterPath} title={title.name} size="md" className="w-28 sm:w-40" priority />
            ))}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{release.type}</p>
            <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">{name}</h1>
            <p className="text-muted-foreground">
              {[titles[0]?.year, release.editie !== "Normaal" ? editionLabel(release.editie, locale) : null, release.label].filter(Boolean).join(" · ")}
            </p>
            {titles[0]?.overview && !release.isBox && <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{titles[0].overview}</p>}
            <nav className="flex flex-col gap-1" aria-label={dict.titel_releases_heading}>
              {titleLinks.map((film) => {
                const title = titles.find((item) => item.tmdbId === film.tmdbId);
                return (
                  <AllReleasesLink
                    key={film.tmdbId}
                    titleId={film.tmdbId}
                    name={title?.name ?? name}
                    count={counts[film.tmdbId]}
                    dict={dict}
                  />
                );
              })}
            </nav>
          </div>
        </div>

        <dl className="grid gap-4 rounded-card border border-border/70 bg-card p-5 sm:grid-cols-2">
          <Spec label={dict.uitgave_ean} value={release.barcode} mono />
          <Spec label={dict.uitgave_format} value={release.type} />
          <Spec label={dict.uitgave_edition} value={editionLabel(release.editie, locale)} />
          {release.label && <Spec label={dict.details_label} value={release.label} />}
          {release.region && (
            <Spec label={dict.details_region} value={release.region === "Regiovrij" ? dict.details_region_free : format(dict.details_region_value, release.region)} />
          )}
          {release.cut && <Spec label={dict.details_cut} value={release.cut} />}
          {release.audio.length > 0 && <Spec label={dict.details_audio} value={release.audio.map((code) => languageName(code, locale)).join(", ")} />}
          {release.subtitles.length > 0 && <Spec label={dict.details_subtitles} value={release.subtitles.map((code) => languageName(code, locale)).join(", ")} />}
          {release.isBox && release.boxName && <Spec label={dict.uitgave_box} value={release.boxName} />}
        </dl>

        {release.isBox && (
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-2xl font-semibold tracking-tight">{dict.uitgave_contents}</h2>
            <ul className="flex flex-col gap-3">
              {titles.map((title) => {
                const film = release.films.find((item) => item.tmdbId === title.tmdbId);
                const seasons = seasonsShort(film?.seasons);
                return (
                  <li key={title.tmdbId} className="flex items-start gap-3 rounded-card border border-border/70 bg-card p-3">
                    <Poster path={title.posterPath} title={title.name} size="xs" className="w-12 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium">{title.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {[title.year, isSeries(title.tmdbId) ? dict.picker_kind_series : null, seasons?.label].filter(Boolean).join(" · ")}
                      </p>
                      {title.overview && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{title.overview}</p>}
                    </div>
                    {seasons && <Badge variant="outline" className="ml-auto shrink-0">{seasons.label}</Badge>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {!release.isBox && release.films[0] && isSeries(release.films[0].tmdbId) && seasonsShort(release.films[0].seasons) && (
          <p className="text-sm text-muted-foreground">
            {dict.uitgave_seasons}: {seasonsShort(release.films[0].seasons)?.label}
          </p>
        )}

        <ReleaseSuggestForm
          signedIn={signedIn}
          barcode={release.barcode}
          format={release.type}
          current={catalogueMeta}
          pending={pending}
          missingDetails={releaseDetailsMissing(release)}
        />

        <section className="flex flex-col gap-3 rounded-card border border-primary/30 bg-primary/5 p-6">
          <h2 className="font-display text-2xl font-semibold tracking-tight">{dict.uitgave_cta_title}</h2>
          <p className="max-w-prose text-muted-foreground">{dict.uitgave_cta_body}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={addHref}>{dict.uitgave_cta_add}</Link>
            </Button>
            {!signedIn && (
              <Button asChild variant="outline">
                <Link href="/register?ref=uitgave">{dict.uitgave_cta_signup}</Link>
              </Button>
            )}
          </div>
        </section>
      </article>
    </GuideShell>
  );
}

function Spec({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-sm" : "text-sm"}>{value}</dd>
    </div>
  );
}
