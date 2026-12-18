"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Clapperboard, Loader2, Shuffle } from "lucide-react";
import { loadOwnedTitleMeta } from "@/actions/watch-tonight";
import { useT } from "@/lib/i18n/locale-provider";
import { isSeries } from "@/lib/titles";
import {
  genreChoiceKey,
  genresForKind,
  pickRandom,
  shelfForTonight,
  titleIdsMatchingShelf,
  withTitleMeta,
  type RuntimeBucket,
  type TitleWatchMeta,
  type WatchCopy,
  type WatchFilters,
  type WatchKind,
} from "@/lib/watch-picker";
import { EmptyState } from "@/components/empty-state";
import { Poster } from "@/components/movie/poster";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "all";
const CHUNK = 60;

type MetaState = "idle" | "loading" | "ready" | "error" | "limited";

function emptyMeta(tmdbMovieId: number): TitleWatchMeta {
  return { tmdbMovieId, runtime: null, year: null, genreIds: [] };
}

export function WatchTonight({
  copies,
  formats,
  movieGenres,
  tvGenres,
}: {
  copies: WatchCopy[];
  formats: string[];
  movieGenres: { id: number; name: string }[];
  tvGenres: { id: number; name: string }[];
}) {
  const { t } = useT();
  const [unwatchedOnly, setUnwatchedOnly] = useState(true);
  const [runtime, setRuntime] = useState<RuntimeBucket | typeof ALL>(ALL);
  const [genreKey, setGenreKey] = useState(ALL);
  const [format, setFormat] = useState(ALL);
  const [kind, setKind] = useState<WatchKind>("all");
  const [pickId, setPickId] = useState<string | null>(null);
  const [meta, setMeta] = useState<Map<number, TitleWatchMeta>>(() => new Map());
  const [metaState, setMetaState] = useState<MetaState>("idle");
  const [metaAttempt, setMetaAttempt] = useState(0);
  const metaRef = useRef(meta);
  useEffect(() => {
    metaRef.current = meta;
  }, [meta]);

  const genres = useMemo(() => genresForKind(kind, movieGenres, tvGenres), [kind, movieGenres, tvGenres]);
  const activeGenreKey = genreKey === ALL || genres.some((genre) => genreChoiceKey(genre.ids) === genreKey) ? genreKey : ALL;
  const needsMeta = runtime !== ALL || activeGenreKey !== ALL;
  const hasSeries = copies.some((copy) => isSeries(copy.tmdbMovieId));

  const shelfFilters = useMemo<WatchFilters>(
    () => ({
      unwatchedOnly,
      runtime: null,
      genreIds: null,
      format: format === ALL ? null : format,
      kind,
    }),
    [unwatchedOnly, format, kind],
  );
  const idsNeeded = useMemo(() => titleIdsMatchingShelf(copies, shelfFilters), [copies, shelfFilters]);
  const idsKey = idsNeeded.join(",");

  useEffect(() => {
    if (!needsMeta) return;
    const missing = idsNeeded.filter((id) => !metaRef.current.has(id));
    if (missing.length === 0) return;
    let cancelled = false;
    setMetaState("loading");
    (async () => {
      try {
        for (let i = 0; i < missing.length; i += CHUNK) {
          const chunk = missing.slice(i, i + CHUNK);
          const result = await loadOwnedTitleMeta(chunk);
          if (cancelled) return;
          if (result.limited) {
            setMetaState("limited");
            return;
          }
          setMeta((prev) => {
            const next = new Map(prev);
            const got = new Set(result.meta.map((row) => row.tmdbMovieId));
            for (const row of result.meta) next.set(row.tmdbMovieId, row);
            for (const id of chunk) if (!got.has(id)) next.set(id, emptyMeta(id));
            return next;
          });
        }
        if (!cancelled) setMetaState("ready");
      } catch {
        if (!cancelled) setMetaState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsMeta, idsKey, idsNeeded, metaAttempt]);

  const metaReady = !needsMeta || idsNeeded.every((id) => meta.has(id));
  const filters = useMemo<WatchFilters>(() => {
    const genreIds =
      metaReady && activeGenreKey !== ALL
        ? activeGenreKey
            .split(",")
            .map(Number)
            .filter((id) => Number.isInteger(id))
        : null;
    return {
      ...shelfFilters,
      runtime: metaReady && runtime !== ALL ? runtime : null,
      genreIds,
    };
  }, [activeGenreKey, metaReady, runtime, shelfFilters]);

  const enriched = useMemo(() => copies.map((copy) => withTitleMeta(copy, meta.get(copy.tmdbMovieId))), [copies, meta]);
  const shelf = useMemo(() => shelfForTonight(enriched, filters), [enriched, filters]);
  const shown = shelf.available.find((copy) => copy.id === pickId) ?? null;
  const onlyOne = shelf.available.length === 1;
  const shownTitleId = shown?.tmdbMovieId ?? null;

  useEffect(() => {
    if (shownTitleId == null || metaRef.current.has(shownTitleId)) return;
    let cancelled = false;
    const id = shownTitleId;
    loadOwnedTitleMeta([id])
      .then((result) => {
        if (cancelled || result.limited) return;
        const row = result.meta[0] ?? emptyMeta(id);
        setMeta((prev) => {
          if (prev.has(id)) return prev;
          const next = new Map(prev);
          next.set(row.tmdbMovieId, row);
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shownTitleId]);

  const dirty = !unwatchedOnly || runtime !== ALL || activeGenreKey !== ALL || format !== ALL || kind !== ALL;
  const metaProblem = needsMeta && (metaState === "error" || metaState === "limited");
  const waiting = needsMeta && !metaReady && !metaProblem;
  const blocked = waiting || metaProblem;

  function surprise(again: boolean) {
    const avoid = again ? shelf.available.findIndex((copy) => copy.id === shown?.id) : -1;
    const next = pickRandom(shelf.available, Math.random, avoid >= 0 ? avoid : undefined);
    setPickId(next?.id ?? null);
  }

  function clearFilters() {
    setUnwatchedOnly(true);
    setRuntime(ALL);
    setGenreKey(ALL);
    setFormat(ALL);
    setKind("all");
    setPickId(null);
  }

  const runtimeText =
    shown?.runtime == null
      ? null
      : isSeries(shown.tmdbMovieId)
        ? t("tonight_episode_runtime", shown.runtime)
        : t("movie_runtime_minutes", shown.runtime);
  const detailBits = shown ? [shown.year ? String(shown.year) : null, runtimeText].filter((part): part is string => !!part) : [];

  return (
    <div className="flex flex-col gap-6">
      {copies.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title={t("tonight_empty_title")}
          description={t("tonight_empty_description")}
          action={
            <Button asChild>
              <Link href="/collections">{t("tonight_empty_action")}</Link>
            </Button>
          }
        />
      ) : (
        <>
      <div role="group" aria-label={t("tonight_filters")} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-elevated/60 px-3">
            <Checkbox
              id="tonight-unwatched"
              checked={unwatchedOnly}
              onCheckedChange={(value) => {
                setUnwatchedOnly(value === true);
                setPickId(null);
              }}
            />
            <Label htmlFor="tonight-unwatched" className="cursor-pointer font-normal">
              {t("tonight_unwatched")}
            </Label>
          </div>

          <Select
            value={runtime}
            onValueChange={(value) => {
              setRuntime(value as RuntimeBucket | typeof ALL);
              setPickId(null);
            }}
          >
            <SelectTrigger className="w-56" aria-label={t("tonight_runtime")}>
              <SelectValue placeholder={t("tonight_runtime")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("tonight_runtime_any")}</SelectItem>
              <SelectItem value="short">{t("tonight_runtime_short")}</SelectItem>
              <SelectItem value="standard">{t("tonight_runtime_standard")}</SelectItem>
              <SelectItem value="long">{t("tonight_runtime_long")}</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={activeGenreKey}
            disabled={genres.length === 0}
            onValueChange={(value) => {
              setGenreKey(value);
              setPickId(null);
            }}
          >
            <SelectTrigger className="w-48" aria-label={t("movies_genre_label")}>
              <SelectValue placeholder={t("movies_genre_label")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("movies_all_genres")}</SelectItem>
              {genres.map((genre) => (
                <SelectItem key={genreChoiceKey(genre.ids)} value={genreChoiceKey(genre.ids)}>
                  {genre.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={format}
            onValueChange={(value) => {
              setFormat(value);
              setPickId(null);
            }}
          >
            <SelectTrigger className="w-44" aria-label={t("tonight_format")}>
              <SelectValue placeholder={t("tonight_format")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filter_all_types")}</SelectItem>
              {formats.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={kind}
            onValueChange={(value) => {
              setKind(value as WatchKind);
              setPickId(null);
            }}
          >
            <SelectTrigger className="w-44" aria-label={t("picker_kind_label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("tonight_kind_all")}</SelectItem>
              <SelectItem value="movie">{t("picker_kind_movies")}</SelectItem>
              <SelectItem value="tv">{t("picker_kind_series")}</SelectItem>
            </SelectContent>
          </Select>

          {dirty && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              {t("movies_clear_filters")}
            </Button>
          )}
        </div>
        {hasSeries && <p className="text-xs text-muted-foreground">{t("tonight_runtime_series_hint")}</p>}
      </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => surprise(!!shown)} disabled={blocked || shelf.available.length === 0}>
              {waiting ? <Loader2 className="animate-spin" /> : <Shuffle />}
              {t("dashboard_surprise_me_button")}
            </Button>
            {!waiting && metaState !== "error" && metaState !== "limited" && (
              <p className="text-sm text-muted-foreground">
                {shelf.available.length === 1 ? t("tonight_count_one") : t("tonight_count_many", shelf.available.length)}
              </p>
            )}
          </div>

          {!blocked && shelf.loanedSkipped > 0 && (
            <p className="text-sm text-muted-foreground">
              {shelf.loanedSkipped === 1 ? t("tonight_loaned_one") : t("tonight_loaned_many", shelf.loanedSkipped)}
            </p>
          )}

          {waiting && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t("tonight_loading")}
            </p>
          )}

          {needsMeta && metaState === "error" && (
            <div className="flex flex-wrap items-center gap-3" role="alert">
              <p className="text-sm text-muted-foreground">{t("tonight_meta_error")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setMetaAttempt((n) => n + 1)}>
                {t("error_retry_button")}
              </Button>
            </div>
          )}

          {needsMeta && metaState === "limited" && (
            <p className="text-sm text-muted-foreground" role="alert">
              {t("tonight_limited")}
            </p>
          )}

          {!blocked && shelf.available.length === 0 && (
            <EmptyState icon={Clapperboard} title={t("tonight_no_match_title")} description={t("tonight_no_match_description")} />
          )}

          {!blocked && shelf.available.length > 0 && !shown && <p className="text-sm text-muted-foreground">{t("tonight_prompt")}</p>}

          {shown && (
            <article className="flex flex-col gap-5 rounded-card border border-border bg-card p-4 sm:flex-row sm:p-6">
              <div className="w-36 shrink-0 sm:w-48">
                <Poster path={shown.poster} customCover={shown.customCoverPath} title={shown.title} size="lg" priority className="w-full" />
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{t("tonight_result_label")}</p>
                <h2 className="font-display text-3xl font-semibold tracking-tight text-balance">{shown.title}</h2>
                <p className="sr-only" role="status">
                  {shown.title}
                  {detailBits.length > 0 ? `. ${detailBits.join(", ")}` : ""}
                </p>
                {detailBits.length > 0 && <p className="text-sm text-muted-foreground">{detailBits.join(" · ")}</p>}
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">{shown.format}</Badge>
                  {shown.edition.trim() && <Badge variant="outline">{shown.edition}</Badge>}
                  {isSeries(shown.tmdbMovieId) && <Badge variant="outline">{t("picker_kind_series")}</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button asChild>
                    <Link href={`/collections/${shown.collectionId}/items/${shown.id}`}>{t("tonight_open_copy")}</Link>
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => surprise(true)} disabled={onlyOne}>
                    <Shuffle />
                    {t("tonight_again")}
                  </Button>
                </div>
                {onlyOne && <p className="text-sm text-muted-foreground">{t("tonight_only_one")}</p>}
              </div>
            </article>
          )}
        </div>
        </>
      )}
    </div>
  );
}
