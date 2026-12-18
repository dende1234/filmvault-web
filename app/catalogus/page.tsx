import type { Metadata } from "next";
import Link from "next/link";
import { countPublicReleasesByTitle, listPublicReleases } from "@/actions/public-releases";
import { GuideShell } from "@/components/guide-shell";
import { Poster } from "@/components/movie/poster";
import { AllReleasesLink } from "@/components/title-releases";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDictionary, format, type Locale } from "@/lib/i18n/dictionary";
import { editionLabel } from "@/lib/edition-label";
import { getLocale } from "@/lib/preferences";
import { releasePath, yearFromDate, type PublicRelease, type ReleaseTitleInfo } from "@/lib/public-release";
import { popularCatalogTitles } from "@/lib/public-title";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { seasonsShort } from "@/lib/seasons";
import { breadcrumbJsonLd, jsonLdHtml } from "@/lib/structured-data";
import { createClient } from "@/lib/supabase/server";
import { getTitleDetail } from "@/lib/tmdb/server";
import { posterUrl } from "@/types/tmdb";

export async function generateMetadata(): Promise<Metadata> {
  const dict = getDictionary(await getLocale());
  return {
    title: dict.catalog_title,
    description: dict.catalog_description,
    alternates: { canonical: "/catalogus" },
    openGraph: {
      title: dict.catalog_title,
      description: dict.catalog_description,
      url: "/catalogus",
    },
  };
}

async function titlesFor(ids: number[], locale: string): Promise<Map<number, ReleaseTitleInfo>> {
  const entries = await Promise.all(
    ids.map(async (id) => {
      const detail = await getTitleDetail(id, locale).catch(() => null);
      const info: ReleaseTitleInfo = {
        tmdbId: id,
        name: detail?.title ?? `TMDB #${Math.abs(id)}`,
        overview: detail?.overview?.trim() || null,
        year: yearFromDate(detail?.release_date),
        image: posterUrl(detail?.poster_path ?? null, "w500"),
        posterPath: detail?.poster_path ?? null,
      };
      return [id, info] as const;
    }),
  );
  return new Map(entries);
}

async function signedIn(): Promise<boolean> {
  try {
    const supabase = await createClient();
    return !!(await supabase.auth.getUser()).data.user;
  } catch {
    return false;
  }
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const locale = await getLocale();
  const dict = getDictionary(locale);
  const { pagina } = await searchParams;
  const requested = Number(pagina);
  const page = Number.isInteger(requested) && requested > 1 ? requested - 1 : 0;
  const { releases, hasMore } = await listPublicReleases(page);
  const titleIds = Array.from(new Set(releases.flatMap((release) => release.films.map((film) => film.tmdbId))));
  const [titles, counts, loggedIn] = await Promise.all([titlesFor(titleIds, locale), countPublicReleasesByTitle(titleIds), signedIn()]);
  const path = page > 0 ? `/catalogus?pagina=${page + 1}` : "/catalogus";
  const popular = page === 0 ? popularCatalogTitles(releases, titles, counts) : [];
  const itemList = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: dict.catalog_title,
    description: dict.catalog_description,
    url: `${SITE_URL}${path}`,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: releases.map((release, index) => ({
        "@type": "ListItem",
        position: page * 24 + index + 1,
        url: `${SITE_URL}${releasePath(release.barcode)}`,
        name: release.boxName ?? titles.get(release.films[0]?.tmdbId)?.name ?? release.barcode,
      })),
    },
  };

  const crumbs = breadcrumbJsonLd(SITE_URL, [
    { name: SITE_NAME, path: "/" },
    { name: dict.catalog_kicker, path },
  ]);

  return (
    <GuideShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(crumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(itemList) }} />
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">{dict.catalog_kicker}</p>
        <h1 className="font-display text-4xl font-semibold tracking-tight md:text-5xl">{dict.catalog_title}</h1>
        <p className="max-w-2xl text-muted-foreground">{dict.catalog_description}</p>
      </div>
      {releases.length === 0 ? (
        <p className="mt-10 text-muted-foreground">{dict.catalog_empty}</p>
      ) : (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {releases.map((release) => (
            <li key={release.barcode}>
              <CatalogCard release={release} titles={titles} counts={counts} locale={locale} />
            </li>
          ))}
        </ul>
      )}
      {(page > 0 || hasMore) && (
        <nav className="mt-10 flex items-center justify-between gap-4" aria-label={format(dict.catalog_page, page + 1)}>
          {page > 0 ? (
            <Link href={page === 1 ? "/catalogus" : `/catalogus?pagina=${page}`} className="text-sm font-medium text-primary hover:underline">
              {dict.catalog_prev}
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-muted-foreground">{format(dict.catalog_page, page + 1)}</p>
          {hasMore ? (
            <Link href={`/catalogus?pagina=${page + 2}`} className="text-sm font-medium text-primary hover:underline">
              {dict.catalog_next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
      {popular.length > 0 && (
        <section className="mt-12" aria-labelledby="catalog-popular">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="catalog-popular" className="font-display text-2xl font-semibold tracking-tight">
              {dict.catalog_popular}
            </h2>
            <Link href="/voorbeeld" className="text-sm font-medium text-primary hover:underline">
              {dict.catalog_try_first}
            </Link>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-4 min-[480px]:grid-cols-3 sm:grid-cols-6">
            {popular.map((item) => (
              <li key={item.titleId}>
                <Link
                  href={item.href}
                  className="group flex flex-col gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div aria-hidden="true">
                    <Poster path={item.posterPath} title={item.name} size="sm" className="w-full" hover />
                  </div>
                  <span className="line-clamp-2 text-sm font-medium leading-snug group-hover:underline">{item.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-10 flex flex-col gap-3 rounded-card border border-primary/30 bg-primary/5 p-6">
        <h2 className="font-display text-2xl font-semibold tracking-tight">{dict.catalog_cta_title}</h2>
        <p className="max-w-prose text-muted-foreground">{dict.catalog_cta_body}</p>
        <div className="flex flex-wrap items-center gap-3">
          {loggedIn ? (
            <Button asChild>
              <Link href="/collections">{dict.catalog_cta_collection}</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/register?ref=catalogus">{dict.uitgave_cta_signup}</Link>
            </Button>
          )}
          {popular.length === 0 && (
            <Link href="/voorbeeld" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
              {dict.catalog_try_first}
            </Link>
          )}
        </div>
      </section>
    </GuideShell>
  );
}

function CatalogCard({
  release,
  titles,
  counts,
  locale,
}: {
  release: PublicRelease;
  titles: Map<number, ReleaseTitleInfo>;
  counts: Record<number, number>;
  locale: Locale;
}) {
  const dict = getDictionary(locale);
  const primary = titles.get(release.films[0]?.tmdbId);
  const name = release.isBox
    ? (release.boxName ?? release.films.map((film) => titles.get(film.tmdbId)?.name).filter(Boolean).join(" + "))
    : (primary?.name ?? release.barcode);
  const seasons = seasonsShort(release.films[0]?.seasons);
  const seen = new Set<number>();
  const films = release.films.filter((film) => {
    if (seen.has(film.tmdbId)) return false;
    seen.add(film.tmdbId);
    return true;
  });
  return (
    <article className="flex h-full gap-4 rounded-card border border-border/70 bg-card p-4">
      <Poster path={primary?.posterPath ?? null} title={name} size="xs" className="w-14 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={releasePath(release.barcode)}
          className="rounded-sm font-medium leading-snug text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name}
        </Link>
        <p className="text-sm text-muted-foreground">
          {[release.type, release.editie !== "Normaal" ? editionLabel(release.editie, locale) : null, primary?.year, release.label]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="font-mono text-xs text-muted-foreground">{release.barcode}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {release.region && (
            <Badge variant="outline">{release.region === "Regiovrij" ? dict.details_region_free : format(dict.details_region_value, release.region)}</Badge>
          )}
          {release.isBox && <Badge variant="outline">{dict.uitgave_box}</Badge>}
          {seasons && <Badge variant="outline">{seasons.label}</Badge>}
        </div>
        <div className="mt-2 flex flex-col gap-1">
          {films.map((film) => (
            <AllReleasesLink
              key={film.tmdbId}
              titleId={film.tmdbId}
              name={titles.get(film.tmdbId)?.name ?? name}
              count={counts[film.tmdbId]}
              dict={dict}
            />
          ))}
        </div>
      </div>
    </article>
  );
}
