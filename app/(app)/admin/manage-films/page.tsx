import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { listBarcodeCatalog } from "@/actions/admin-barcodes";
import { getEdities, getMediaTypes } from "@/actions/media-types";
import { AdminManageFilmsClient } from "@/components/admin/admin-manage-films-client";
import { Poster } from "@/components/movie/poster";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { catalogEditHref, catalogHasFilters, catalogListHref, parseCatalogQuery } from "@/lib/admin/barcode-catalog";
import { editionLabel } from "@/lib/edition-label";
import { getDictionary, format } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/preferences";
import { seasonsShort } from "@/lib/seasons";

export const dynamic = "force-dynamic";

const filterControl =
  "flex h-10 w-full rounded-lg border border-border bg-elevated/60 px-3 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

export default async function AdminManageFilmsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; editie?: string; kind?: string; page?: string; toevoegen?: string }>;
}) {
  const [sp, locale] = await Promise.all([searchParams, getLocale()]);
  const dict = getDictionary(locale);
  if (sp.toevoegen === "1") {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Link href="/admin/manage-films" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {dict.admin_manage_films_back}
        </Link>
        <AdminManageFilmsClient />
      </div>
    );
  }

  const query = parseCatalogQuery(sp);
  const [list, mediaTypes, edities] = await Promise.all([
    listBarcodeCatalog(query),
    getMediaTypes().catch(() => [] as string[]),
    getEdities().catch(() => [] as string[]),
  ]);
  const types = query.type && !mediaTypes.includes(query.type) ? [query.type, ...mediaTypes] : mediaTypes;
  const editionOptions = query.editie && !edities.includes(query.editie) ? [query.editie, ...edities] : edities;
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const filtered = catalogHasFilters(query);
  const pageHref = (page: number) => catalogListHref({ ...query, page });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader
        title={dict.admin_manage_films_title}
        description={dict.admin_manage_films_catalogue_description}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/manage-films?toevoegen=1">{dict.admin_manage_films_add_link}</Link>
          </Button>
        }
      />

      <form key={catalogListHref(query)} action="/admin/manage-films" className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Input name="q" defaultValue={query.q} placeholder={dict.admin_manage_films_search} aria-label={dict.admin_manage_films_search} />
          <Button type="submit" variant="secondary">
            {dict.admin_manage_films_apply}
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground" htmlFor="catalog-kind">
            {dict.admin_manage_films_filter_kind}
            <select id="catalog-kind" name="kind" defaultValue={query.kind} className={filterControl}>
              <option value="">{dict.admin_manage_films_filter_all}</option>
              <option value="movie">{dict.admin_manage_films_filter_movies}</option>
              <option value="tv">{dict.admin_manage_films_filter_series}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground" htmlFor="catalog-type">
            {dict.admin_manage_films_filter_type}
            <select id="catalog-type" name="type" defaultValue={query.type} className={filterControl}>
              <option value="">{dict.admin_manage_films_filter_all}</option>
              {types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground" htmlFor="catalog-editie">
            {dict.admin_manage_films_filter_edition}
            <select id="catalog-editie" name="editie" defaultValue={query.editie} className={filterControl}>
              <option value="">{dict.admin_manage_films_filter_all}</option>
              {editionOptions.map((editie) => (
                <option key={editie} value={editie}>
                  {editionLabel(editie, locale)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{format(filtered ? dict.admin_manage_films_found : dict.admin_manage_films_count, list.total)}</p>
        {filtered && (
          <Link href="/admin/manage-films" className="text-sm text-primary hover:underline">
            {dict.admin_manage_films_clear_filters}
          </Link>
        )}
      </div>

      {list.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{dict.admin_manage_films_catalogue_empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.items.map((item) => {
            const name = item.title ?? dict.admin_manage_films_title_unknown;
            const seasons = item.tmdb_movie_id < 0 ? (seasonsShort(item.seasons)?.label ?? dict.series_seasons_unknown) : null;
            return (
              <li key={item.id}>
                <Link
                  href={catalogEditHref(item.id, query)}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-foreground/20"
                >
                  <span aria-hidden className="shrink-0">
                    <Poster path={item.poster} title={name} size="xs" className="w-12" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="truncate font-medium">{name}</span>
                      {item.year && <span className="text-sm text-muted-foreground">{item.year}</span>}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-muted-foreground">{item.barcode}</span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {item.tmdb_movie_id < 0 && <Badge variant="outline">{dict.admin_manage_films_field_kind_tv}</Badge>}
                      <Badge variant="secondary">{item.type}</Badge>
                      <Badge variant="secondary">{editionLabel(item.editie, locale)}</Badge>
                      {seasons && <Badge variant="outline">{seasons}</Badge>}
                      {item.is_box && <Badge variant="outline">{item.box_name || dict.admin_quality_box}</Badge>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          {query.page > 0 && (
            <Button asChild variant="secondary" size="sm">
              <Link href={pageHref(query.page - 1)}>{dict.action_previous}</Link>
            </Button>
          )}
          <span className="text-sm tabular-nums text-muted-foreground">{format(dict.import_page_of, query.page + 1, pages)}</span>
          {query.page < pages - 1 && (
            <Button asChild variant="secondary" size="sm">
              <Link href={pageHref(query.page + 1)}>{dict.action_next}</Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
