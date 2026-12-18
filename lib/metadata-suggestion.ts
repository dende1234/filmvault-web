import { normalizeRegion, REGION_FREE } from "@/lib/copy-details";

/** Catalogue fields a member may suggest. `media_kind` is generated and is
 * not part of a suggestion. `tmdb_movie_id` stays on the barcode row. */
export type NormalizedMeta = {
  cut: string | null;
  label: string | null;
  region: string | null;
  audio_languages: string[];
  subtitle_languages: string[];
};

export type MetaField = "cut" | "label" | "region" | "audio_languages" | "subtitle_languages";

export type SuggestionDraft = {
  cut?: string | null;
  label?: string | null;
  region?: string | null;
  audioLanguages?: string[] | null;
  subtitleLanguages?: string[] | null;
  note?: string | null;
};

export type PreparedSuggestion = {
  meta: NormalizedMeta;
  note: string | null;
  changed: boolean;
};

export type MyMetadataSuggestion = {
  meta: NormalizedMeta;
  note: string | null;
};

export type MetadataSuggestionReview = {
  id: string;
  barcode: string;
  note: string | null;
  createdAt: string;
  authorName: string | null;
  current: NormalizedMeta;
  proposed: NormalizedMeta;
  changed: MetaField[];
  mixed: boolean;
};

const EMPTY: NormalizedMeta = {
  cut: null,
  label: null,
  region: null,
  audio_languages: [],
  subtitle_languages: [],
};

export function emptyMeta(): NormalizedMeta {
  return { ...EMPTY, audio_languages: [], subtitle_languages: [] };
}

function blank(value: string | null | undefined, max: number): string | null | undefined {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) return undefined;
  return trimmed;
}

/** 2-letter ISO 639-1 codes, lowercased, first-seen order. `undefined` when
 * a code is not 2 letters or the list is too long. */
export function iso6391(codes: string[] | null | undefined, max: number): string[] | undefined {
  if (!codes?.length) return [];
  if (codes.length > max) return undefined;
  const out: string[] = [];
  for (const code of codes) {
    const clean = code.trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(clean)) return undefined;
    if (!out.includes(clean)) out.push(clean);
  }
  return out;
}

/** Stored catalogue languages: keep only 2-letter codes so a 3-letter leftover
 * does not look like a change the form cannot show. */
export function storedLanguages(codes: string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const code of codes ?? []) {
    const clean = code.trim().toLowerCase();
    if (/^[a-z]{2}$/.test(clean) && !out.includes(clean)) out.push(clean);
  }
  return out;
}

/** Region free is always "Regiovrij". `undefined` means the value is not a
 * region we can store. Blank is null. */
export function canonicalRegion(raw: string | null | undefined): string | null | undefined {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.length > 40) return undefined;
  if (/^free$/i.test(trimmed)) return REGION_FREE;
  return normalizeRegion(trimmed) ?? undefined;
}

/** What the form should show. "Free" becomes Regiovrij so the control never
 * offers the English word. An unknown stored value stays visible. */
export function formMeta(stored: NormalizedMeta): NormalizedMeta {
  const region = canonicalRegion(stored.region);
  return { ...stored, region: region === undefined ? stored.region : region };
}

export function storedMeta(row: {
  cut?: string | null;
  label?: string | null;
  region?: string | null;
  audio_languages?: string[] | null;
  subtitle_languages?: string[] | null;
} | null | undefined): NormalizedMeta {
  if (!row) return emptyMeta();
  return {
    cut: row.cut?.trim() || null,
    label: row.label?.trim() || null,
    region: row.region?.trim() || null,
    audio_languages: storedLanguages(row.audio_languages),
    subtitle_languages: storedLanguages(row.subtitle_languages),
  };
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

export function metaDiff(current: NormalizedMeta, proposed: NormalizedMeta): MetaField[] {
  const fields: MetaField[] = [];
  if ((current.cut ?? null) !== (proposed.cut ?? null)) fields.push("cut");
  if ((current.label ?? null) !== (proposed.label ?? null)) fields.push("label");
  if ((current.region ?? null) !== (proposed.region ?? null)) fields.push("region");
  if (!sameList(current.audio_languages, proposed.audio_languages)) fields.push("audio_languages");
  if (!sameList(current.subtitle_languages, proposed.subtitle_languages)) fields.push("subtitle_languages");
  return fields;
}

export function metaChanged(current: NormalizedMeta, proposed: NormalizedMeta): boolean {
  return metaDiff(current, proposed).length > 0;
}

/** Columns written on a suggestion row. Never includes media_kind or a title id. */
export function suggestionPatch(meta: NormalizedMeta, note: string | null): {
  cut: string | null;
  label: string | null;
  region: string | null;
  audio_languages: string[] | null;
  subtitle_languages: string[] | null;
  note: string | null;
} {
  return {
    cut: meta.cut,
    label: meta.label,
    region: meta.region,
    audio_languages: meta.audio_languages.length ? meta.audio_languages : null,
    subtitle_languages: meta.subtitle_languages.length ? meta.subtitle_languages : null,
    note,
  };
}

/** Validate a suggestion against the catalogue values the visitor saw.
 * A legacy region that is left unchanged is kept. A new region must be a
 * real code, and "Free" is stored as "Regiovrij". A note alone is not a change. */
export function prepareSuggestion(input: SuggestionDraft, current: NormalizedMeta): PreparedSuggestion | null {
  const cut = blank(input.cut, 60);
  const label = blank(input.label, 80);
  const note = blank(input.note, 400);
  if (cut === undefined || label === undefined || note === undefined) return null;

  const audio = iso6391(input.audioLanguages, 20);
  const subtitles = iso6391(input.subtitleLanguages, 40);
  if (!audio || !subtitles) return null;

  const proposedRegion = input.region?.trim() || null;
  const currentRegion = current.region?.trim() || null;
  let region: string | null;
  if (!proposedRegion) {
    region = null;
  } else if (proposedRegion === currentRegion && canonicalRegion(proposedRegion) === undefined) {
    region = currentRegion;
  } else {
    const canonical = canonicalRegion(proposedRegion);
    if (canonical === undefined) return null;
    region = canonical;
  }

  const meta: NormalizedMeta = {
    cut: cut ?? null,
    label: label ?? null,
    region,
    audio_languages: audio,
    subtitle_languages: subtitles,
  };
  return { meta, note: note ?? null, changed: metaChanged(current, meta) };
}

export type CatalogueMetaRow = {
  cut?: string | null;
  label?: string | null;
  region?: string | null;
  audio_languages?: string[] | null;
  subtitle_languages?: string[] | null;
};

/** The public page shows the first filled value. `mixed` means the barcode's
 * rows disagree, so approval will set every row to the suggestion. */
export function aggregateCatalogueMeta(rows: CatalogueMetaRow[]): { current: NormalizedMeta; mixed: boolean } {
  const stored = rows.map((row) => storedMeta(row));
  const firstText = (values: (string | null)[]) => values.find((value) => !!value) ?? null;
  const lists = (pick: (row: NormalizedMeta) => string[]) => stored.map(pick).filter((list) => list.length > 0);
  const audioLists = lists((row) => row.audio_languages);
  const subtitleLists = lists((row) => row.subtitle_languages);
  const distinct = (values: (string | null)[]) => new Set(values.filter((value): value is string => !!value));
  const listKey = (list: string[]) => list.join(",");
  const mixed =
    distinct(stored.map((row) => row.cut)).size > 1 ||
    distinct(stored.map((row) => row.label)).size > 1 ||
    distinct(stored.map((row) => row.region)).size > 1 ||
    new Set(audioLists.map(listKey)).size > 1 ||
    new Set(subtitleLists.map(listKey)).size > 1;
  return {
    current: {
      cut: firstText(stored.map((row) => row.cut)),
      label: firstText(stored.map((row) => row.label)),
      region: firstText(stored.map((row) => row.region)),
      audio_languages: audioLists[0] ?? [],
      subtitle_languages: subtitleLists[0] ?? [],
    },
    mixed,
  };
}
