import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPublicReleasesForTitle } from "@/actions/public-releases";
import { GuideShell } from "@/components/guide-shell";
import { BackdropHero } from "@/components/movie/backdrop-hero";
import { Poster } from "@/components/movie/poster";
import { TitleReleases } from "@/components/title-releases";
import { Button } from "@/components/ui/button";
import { getDictionary, format } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";
import { clipText } from "@/lib/public-release";
import {
  movieTitleFacts,
  parseTitleOverview,
  seriesTitleFacts,
  titleJsonLd,
  titleOverviewPath,
  type PublicTitleFacts,
} from "@/lib/public-title";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { breadcrumbJsonLd, jsonLdHtml } from "@/lib/structured-data";
import { createClient } from "@/lib/supabase/server";
import { parseTitleId, titleHref, type TitleKind } from "@/lib/titles";
import { getMovieDetail, getTvDetail } from "@/lib/tmdb/server";

type Props = { params: Promise<{ type: string; id: string }> };

const loadReleases = cache((titleId: number) => listPublicReleasesForTitle(titleId));

const TMDB_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("tmdb-timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const loadFacts = cache(async (titleId: number, kind: TitleKind, locale: string): Promise<PublicTitleFacts> => {
  try {
    if (kind === "tv") {
      const { tmdbId } = parseTitleId(titleId);
      const tv = await withTimeout(getTvDetail(tmdbId, locale), TMDB_TIMEOUT_MS);
      return seriesTitleFacts(titleId, tv);
    }
    const movie = await withTimeout(getMovieDetail(titleId, locale), TMDB_TIMEOUT_MS);
    return movieTitleFacts(titleId, movie);
  } catch {
    return kind === "tv" ? seriesTitleFacts(titleId, null) : movieTitleFacts(titleId, null);
  }
});

function metaTitle(facts: PublicTitleFacts, titleWithYear: string, titleWithoutYear: string): string {
  return facts.year ? format(titleWithYear, facts.name, facts.year) : format(titleWithoutYear, facts.name);
}

function metaDescription(facts: PublicTitleFacts, count: number, one: string, many: string): string {
  const year = facts.year ? ` (${facts.year})` : "";
  const lead = count === 1 ? format(one, facts.name, year) : format(many, facts.name, year, count);
  return clipText(facts.overview ? `${lead} ${facts.overview}` : lead);
}

async function signedIn(): Promise<boolean> {
  try {
    const supabase = await createClient();
    return !!(await supabase.auth.getUser()).data.user;
  } catch {
    return false;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type, id } = await params;
  const parsed = parseTitleOverview(type, id);
  const locale = await getLocale();
  const dict = getDictionary(locale);
  if (!parsed) return { title: dict.catalog_title, robots: { index: false, follow: false } };
  const releases = await loadReleases(parsed.titleId);
  if (releases.length === 0) return { title: dict.catalog_title, robots: { index: false, follow: false } };
  const facts = await loadFacts(parsed.titleId, parsed.kind, locale);
  const path = titleOverviewPath(parsed.titleId) ?? "/catalogus";
  const title = metaTitle(facts, dict.titel_meta_title, dict.titel_meta_title_noyear);
  const description = metaDescription(facts, releases.length, dict.titel_meta_description_one, dict.titel_meta_description_many);
  return {
    title,
    description,
    alternates: { canonical: path },
    // The share image is ./opengraph-image.tsx. Setting images here would replace it.
    openGraph: {
      title,
      description,
      url: path,
      type: facts.kind === "tv" ? "video.tv_show" : "video.movie",
      ...(facts.kind === "movie" && facts.runtime ? { duration: facts.runtime * 60 } : {}),
    },
  };
}

export default async function TitlePage({ params }: Props) {
  const { type, id } = await params;
  const parsed = parseTitleOverview(type, id);
  if (!parsed) notFound();
  const locale = await getLocale();
  const dict = getDictionary(locale);
  const releases = await loadReleases(parsed.titleId);
  if (releases.length === 0) notFound();
  const [facts, loggedIn] = await Promise.all([loadFacts(parsed.titleId, parsed.kind, locale), signedIn()]);
  const path = titleOverviewPath(parsed.titleId) ?? `/titel/${type}/${id}`;
  const canonical = `${SITE_URL}${path}`;
  const jsonLd = titleJsonLd(facts, releases, canonical);
  const crumbs = breadcrumbJsonLd(SITE_URL, [
    { name: SITE_NAME, path: "/" },
    { name: dict.catalog_kicker, path: "/catalogus" },
    { name: facts.name, path },
  ]);
  const kicker = facts.kind === "tv" ? dict.titel_kicker_series : dict.titel_kicker_film;
  const seasonLabel =
    facts.kind === "tv" && facts.seasonCount
      ? facts.seasonCount === 1
        ? dict.titel_season_one
        : format(dict.titel_season_many, facts.seasonCount)
      : null;
  const runtimeLabel =
    facts.runtime == null
      ? null
      : facts.kind === "tv"
        ? format(dict.tonight_episode_runtime, facts.runtime)
        : format(dict.movie_runtime_minutes, facts.runtime);
  const metaLine = [facts.year, seasonLabel, runtimeLabel].filter(Boolean).join(" · ");
  const addHref = loggedIn ? titleHref(parsed.titleId) : "/register?ref=titel";

  return (
    <GuideShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(crumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(jsonLd) }} />
      <Link href="/catalogus" className="text-sm font-medium text-primary hover:underline">
        {dict.uitgave_back}
      </Link>
      <BackdropHero path={facts.backdropPath} className="mt-6 md:mt-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
          <Poster path={facts.posterPath} title={facts.name} size="md" className="w-28 sm:w-40" priority />
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{kicker}</p>
            <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">{facts.name}</h1>
            {metaLine && <p className="text-muted-foreground">{metaLine}</p>}
            {facts.overview && <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{facts.overview}</p>}
            {!facts.fromTmdb && (
              <p role="status" className="max-w-prose text-sm text-muted-foreground">
                {dict.titel_tmdb_unavailable}
              </p>
            )}
          </div>
        </div>
      </BackdropHero>

      <section className="mt-10 flex flex-col gap-4" aria-labelledby="titel-uitgaven">
        <div className="flex flex-col gap-2">
          <h2 id="titel-uitgaven" className="font-display text-2xl font-semibold tracking-tight">
            {dict.titel_releases_heading}
          </h2>
          <p className="text-sm text-muted-foreground">
            {releases.length === 1 ? dict.titel_count_one : format(dict.titel_count_many, releases.length)}
          </p>
          <p className="max-w-prose text-muted-foreground">{dict.titel_releases_intro}</p>
        </div>
        <TitleReleases
          releases={releases}
          titleId={parsed.titleId}
          series={parsed.kind === "tv"}
          locale={locale}
          dict={dict}
          caption={dict.titel_releases_heading}
        />
      </section>

      <section className="mt-10 flex flex-col gap-3 rounded-card border border-primary/30 bg-primary/5 p-6">
        <h2 className="font-display text-2xl font-semibold tracking-tight">{dict.titel_cta_title}</h2>
        <p className="max-w-prose text-muted-foreground">{dict.titel_cta_body}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={addHref}>{dict.uitgave_cta_add}</Link>
          </Button>
          {!loggedIn && (
            <Button asChild variant="outline">
              <Link href="/register?ref=titel">{dict.uitgave_cta_signup}</Link>
            </Button>
          )}
        </div>
      </section>
    </GuideShell>
  );
}
