import { z } from "zod";

/** Input checks for Server Actions. A Server Action is a public endpoint:
 * anyone signed in can call it with any payload, whatever the TypeScript
 * types say. These schemas keep only the known fields (unknown ones are
 * dropped) and bound their sizes before anything reaches the database. */

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v ? v : null));

export const profileUpdateSchema = z.object({
  name: text(60),
  bio: text(500),
  location: text(80),
  website: text(200).refine((v) => v === null || /^https?:\/\//i.test(v) || !v.includes(":"), "website"),
  avatar_url: text(500).refine((v) => v === null || /^https:\/\//i.test(v), "avatar_url"),
});

const condition = z.enum(["Nieuw", "Gebruikt", "Beschadigd"]);
const tag = z.string().trim().min(1).max(40);

export const bulkPatchSchema = z.object({
  addTags: z.array(tag).max(20).optional(),
  removeTags: z.array(tag).max(20).optional(),
  condition: condition.nullable().optional(),
  location: z.string().trim().max(80).nullable().optional(),
  forTrade: z.enum(["sale", "trade", "both"]).nullable().optional(),
  addToCollectionId: z.string().uuid().optional(),
  removeFromCollection: z.boolean().optional(),
});

const nullableString = (max: number) => z.string().max(max).nullable();

const iso639 = z.string().trim().toLowerCase().regex(/^[a-z]{2}$/);

/** Release details stored on barcodes and copied onto a new collection copy.
 * Unknown keys are dropped. Languages are 2-letter ISO 639-1 codes. */
/** A member suggestion for catalogue release metadata. Unknown keys,
 * including the generated `media_kind` and `tmdb_movie_id`, are dropped.
 * Conventions (Regiovrij, 2-letter codes, no empty submission) are checked
 * in lib/metadata-suggestion.ts against the current barcode. */
export const metadataSuggestionSchema = z.object({
  cut: z.string().max(60).nullable().optional(),
  label: z.string().max(80).nullable().optional(),
  region: z.string().max(40).nullable().optional(),
  audioLanguages: z.array(z.string().max(8)).max(20).optional(),
  subtitleLanguages: z.array(z.string().max(8)).max(40).optional(),
  note: z.string().max(400).nullable().optional(),
});

export const barcodeReleaseMetaSchema = z.object({
  cut: z.string().trim().max(60).nullable().optional(),
  label: z.string().trim().max(80).nullable().optional(),
  region: z.string().trim().max(20).nullable().optional(),
  audioLanguages: z.array(iso639).max(20).nullable().optional(),
  subtitleLanguages: z.array(iso639).max(40).nullable().optional(),
});

/** A collection_items row as handed back by "undo": only real columns. */
export const restoreRowSchema = z.object({
  id: z.string().uuid(),
  collection_id: z.string().uuid(),
  item_group_id: z.string().uuid(),
  tmdb_movie_id: z.number().int(),
  movie_title: z.string().max(500),
  movie_poster: nullableString(300),
  barcode: nullableString(64),
  catalog_status: z.enum(["verified", "unverified", "personal"]).optional(),
  added_at: z.string().max(40).nullable().optional(),
  type: nullableString(60),
  rating: z.number().nullable(),
  watched: z.boolean().nullable(),
  editie: nullableString(120),
  seasons: z.array(z.number().int()).nullable().optional(),
  custom_cover_path: nullableString(300).optional(),
  cut: nullableString(120).optional(),
  audio_languages: z.array(z.string().max(20)).nullable().optional(),
  subtitle_languages: z.array(z.string().max(20)).nullable().optional(),
  label: nullableString(120).optional(),
  region: nullableString(20).optional(),
  purchase_price: z.number().nullable().optional(),
  purchase_date: nullableString(20).optional(),
  purchase_shop: nullableString(120).optional(),
  for_trade: z.enum(["sale", "trade", "both"]).nullable().optional(),
  shelf_location: nullableString(80).optional(),
  is_box: z.boolean().nullable(),
  box_group_id: z.string().uuid().nullable(),
  box_name: nullableString(200),
  personal_note: nullableString(2000),
  loaned_to: nullableString(120),
  loaned_at: nullableString(40),
  is_favorite: z.boolean().nullable(),
  tags: z.array(z.string().max(40)).nullable(),
  condition: condition.nullable(),
});

const seasonNumber = z.number().int().min(0).max(500);

/** Admin edit of one `public.barcodes` row. Unknown keys (including the
 * generated `media_kind`) are dropped. Optional release columns stay
 * optional so a save still parses before that migration has run. */
export const barcodeCatalogUpdateSchema = z.object({
  barcode: z.string().trim().min(1).max(64),
  tmdb_movie_id: z.number().int().min(-2_147_483_648).max(2_147_483_647).refine((id) => id !== 0),
  type: z.string().trim().min(1).max(80),
  editie: z.string().trim().min(1).max(120),
  seasons: z.array(seasonNumber).max(100).nullable(),
  is_box: z.boolean(),
  box_name: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .transform((value) => value || null),
  box_group_id: z.string().uuid().nullable(),
  cut: z.string().trim().max(60).nullable().optional(),
  label: z.string().trim().max(80).nullable().optional(),
  region: z.string().trim().max(20).nullable().optional(),
  audio_languages: z.array(z.string().trim().min(1).max(8)).max(20).nullable().optional(),
  subtitle_languages: z.array(z.string().trim().min(1).max(8)).max(40).nullable().optional(),
});

export type BarcodeCatalogUpdate = z.infer<typeof barcodeCatalogUpdateSchema>;
