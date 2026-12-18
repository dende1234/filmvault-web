import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const OWNER = "10000000-0000-4000-8000-000000000001";
const OTHER = "10000000-0000-4000-8000-000000000002";
const ADMIN = "10000000-0000-4000-8000-000000000003";
const CODE = "8712345678901";
let db: PGlite;
const sql = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

async function asUser(id = OWNER) {
  await db.exec(`reset role; set test.user_id = '${id}'; set role authenticated;`);
}
async function rows(query: string) {
  await db.exec("reset role");
  return (await db.query(query)).rows as Record<string, unknown>[];
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(sql("lib/testing/collection-schema.sql"));
  await db.exec(`
    create table auth.users (id uuid primary key);
    alter table public.barcodes
      add column cut text,
      add column label text,
      add column region text,
      add column audio_languages text[],
      add column subtitle_languages text[],
      add column media_kind text generated always as (case when tmdb_movie_id < 0 then 'tv' else 'movie' end) stored;
  `);
  await db.exec(sql("supabase/sql/barcode_metadata_suggestions.sql"));
}, 30_000);

afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec(`reset role;
    truncate public.barcode_metadata_suggestions, pending_barcode_collections, pending_barcodes, collection_items, barcodes, collections, profiles cascade;
    delete from auth.users;
    insert into auth.users values ('${OWNER}'), ('${OTHER}'), ('${ADMIN}');
    insert into profiles values ('${OWNER}', false), ('${OTHER}', false), ('${ADMIN}', true);
    insert into barcodes (barcode, tmdb_movie_id, type, editie, is_box, seasons, cut, label, region, audio_languages)
      values
        ('${CODE}', -10, 'Blu-ray', 'Normaal', true, '{1,2}', 'Theatrical', 'Old', 'Free', '{EN,nld}'),
        ('${CODE}', 20, 'Blu-ray', 'Normaal', true, null, 'Theatrical', 'Old', 'Free', '{EN}');
  `);
  await asUser();
});

async function suggest(region = "Free", user = OWNER) {
  await asUser(user);
  const [{ id }] = (await db.query(
    `insert into barcode_metadata_suggestions (user_id, barcode, cut, label, region, audio_languages, subtitle_languages, note)
     values ($1, $2, 'Extended', 'Criterion', $3, '{EN,en,de}', '{nl}', 'Belgische uitgave')
     returning id`,
    [user, CODE, region],
  )).rows as { id: string }[];
  return id;
}

describe("barcode metadata suggestions", () => {
  it("lets a member insert and read only their own pending suggestion", async () => {
    const id = await suggest();
    expect(await db.query("select region, status from barcode_metadata_suggestions")).toMatchObject({
      rows: [{ region: "Free", status: "pending" }],
    });
    await asUser(OTHER);
    expect((await db.query("select id from barcode_metadata_suggestions")).rows).toEqual([]);
    await expect(db.query(
      `insert into barcode_metadata_suggestions (user_id, barcode, status) values ($1, $2, 'pending')`,
      [OWNER, "9999"],
    )).rejects.toThrow(/row-level security/i);
    await expect(db.query(
      `insert into barcode_metadata_suggestions (user_id, barcode, status) values ($1, $2, 'approved')`,
      [OTHER, "9999"],
    )).rejects.toThrow(/row-level security/i);
    await asUser();
    await expect(db.query(`update barcode_metadata_suggestions set status = 'approved' where id = $1`, [id])).rejects.toThrow(/permission denied/i);
    await expect(db.query(`update barcode_metadata_suggestions set barcode = '9999' where id = $1`, [id])).rejects.toThrow(/permission denied/i);
    await db.query(`update barcode_metadata_suggestions set label = 'Arrow' where id = $1`, [id]);
    expect(await rows(`select label from barcode_metadata_suggestions`)).toEqual([{ label: "Arrow" }]);
  });

  it("blocks anonymous writes and direct calls to the normalisers", async () => {
    await db.exec("reset role; set role anon;");
    await expect(db.exec(`insert into barcode_metadata_suggestions (user_id, barcode) values ('${OWNER}', '${CODE}')`)).rejects.toThrow(/permission denied/i);
    await db.exec("reset role; set role authenticated; set test.user_id = '" + OWNER + "';");
    await expect(db.query("select barcode_suggestion_region('Free')")).rejects.toThrow(/permission denied/i);
  });

  it("approves onto every barcode row without touching the title id or media_kind", async () => {
    const id = await suggest("Free");
    await asUser();
    await expect(db.query("select approve_barcode_metadata_suggestion($1::uuid)", [id])).rejects.toThrow("not_admin");
    await asUser(ADMIN);
    await db.query("select approve_barcode_metadata_suggestion($1::uuid)", [id]);
    const stored = await rows("select tmdb_movie_id, media_kind, type, seasons, cut, label, region, audio_languages, subtitle_languages from barcodes order by tmdb_movie_id");
    expect(stored.map((row) => ({ ...row, tmdb_movie_id: Number(row.tmdb_movie_id) }))).toEqual([
      {
        tmdb_movie_id: -10,
        media_kind: "tv",
        type: "Blu-ray",
        seasons: [1, 2],
        cut: "Extended",
        label: "Criterion",
        region: "Regiovrij",
        audio_languages: ["en", "de"],
        subtitle_languages: ["nl"],
      },
      {
        tmdb_movie_id: 20,
        media_kind: "movie",
        type: "Blu-ray",
        seasons: null,
        cut: "Extended",
        label: "Criterion",
        region: "Regiovrij",
        audio_languages: ["en", "de"],
        subtitle_languages: ["nl"],
      },
    ]);
    expect(await rows("select status, reviewed_by from barcode_metadata_suggestions")).toEqual([
      { status: "approved", reviewed_by: ADMIN },
    ]);
    await expect(db.query("select approve_barcode_metadata_suggestion($1::uuid)", [id])).rejects.toThrow("not_pending");
    const def = (await rows("select pg_get_functiondef('public.approve_barcode_metadata_suggestion(uuid)'::regprocedure) as def"))[0].def as string;
    const update = def.slice(def.toLowerCase().indexOf("update public.barcodes"));
    expect(update).not.toMatch(/media_kind/);
    expect(update).not.toMatch(/tmdb_movie_id\s*=/);
  });

  it("rejects without changing the catalogue and can be applied twice", async () => {
    const id = await suggest("B");
    await asUser(ADMIN);
    await db.query("select reject_barcode_metadata_suggestion($1::uuid)", [id]);
    expect(await rows("select region, label from barcodes where tmdb_movie_id = -10")).toEqual([{ region: "Free", label: "Old" }]);
    expect(await rows("select status from barcode_metadata_suggestions")).toEqual([{ status: "rejected" }]);
    await expect(db.query("select reject_barcode_metadata_suggestion($1::uuid)", [id])).rejects.toThrow("not_pending");
    await asUser();
    await expect(db.query(
      `insert into barcode_metadata_suggestions (user_id, barcode) values ($1, $2), ($1, $2)`,
      [OWNER, CODE],
    )).rejects.toThrow(/duplicate|unique/i);
    await db.exec("reset role");
    await db.exec(sql("supabase/sql/barcode_metadata_suggestions.sql"));
  });
});
