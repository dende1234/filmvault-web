import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const OWNER = "10000000-0000-4000-8000-000000000001";
const ADMIN = "10000000-0000-4000-8000-000000000003";
const ONE = "20000000-0000-4000-8000-000000000001";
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
  await db.exec(sql("supabase/sql/approve_pending.sql"));
  const auto = sql("supabase/sql/auto_approve.sql");
  await db.exec(auto.slice(auto.indexOf("create or replace function public.approve_pending_barcode_core")));
  await db.exec(sql("supabase/sql/owned_releases.sql"));
  await db.exec(sql("supabase/sql/barcode_release_meta.sql"));
}, 30_000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec(`reset role; truncate pending_barcode_collections, pending_barcodes, collection_items, barcodes, collections, profiles cascade;
    insert into profiles values ('${OWNER}', false), ('${ADMIN}', true);
    insert into collections values ('${ONE}', '${OWNER}');`);
  await asUser();
});

async function submit(extra = "") {
  const [{ id }] = await rows(`insert into pending_barcodes (tmdb_movie_id, movie_title, barcode, type, editie, submitted_by, collection_id, cut, region, label, audio_languages, subtitle_languages)
    values (1, 'Film', '${CODE}', 'Blu-ray', 'Normaal', '${OWNER}', '${ONE}', 'Extended', 'B', 'Criterion', '{en}', '{nl}')
    ${extra}
    returning id`);
  return id as string;
}

describe("barcode release metadata", () => {
  it("stores verified release details on the master barcode", async () => {
    const id = await submit();
    await asUser(ADMIN);
    await db.query("select approve_pending_barcode($1::uuid)", [id]);
    expect(await rows(`select cut, label, region, audio_languages, subtitle_languages from barcodes`)).toEqual([
      { cut: "Extended", label: "Criterion", region: "B", audio_languages: ["en"], subtitle_languages: ["nl"] },
    ]);
  });

  it("fills catalogue gaps and does not replace an existing label or cut", async () => {
    await db.exec(`reset role; insert into barcodes (barcode, tmdb_movie_id, type, editie, is_box, cut, label)
      values ('${CODE}', 1, 'Blu-ray', 'Normaal', false, 'Theatrical', 'Criterion');`);
    const id = await submit(" ");
    await db.exec(`reset role; update pending_barcodes set cut = 'Extended', label = null, region = 'B' where id = '${id}';`);
    await asUser(ADMIN);
    await db.query("select approve_pending_barcode($1::uuid)", [id]);
    expect(await rows(`select cut, label, region from barcodes`)).toEqual([{ cut: "Theatrical", label: "Criterion", region: "B" }]);
  });

  it("stores box release details and seasons without dropping either", async () => {
    const box = "30000000-0000-4000-8000-000000000001";
    await db.exec(`reset role;
      insert into pending_barcodes (tmdb_movie_id, movie_title, barcode, type, editie, submitted_by, collection_id, is_box, box_group_id, box_name, label, region, seasons)
      values
        (1, 'Film', '${CODE}', 'Blu-ray', 'Normaal', '${OWNER}', '${ONE}', true, '${box}', 'Double', 'Arrow', 'B', null),
        (-10, 'Show', '${CODE}', 'Blu-ray', 'Normaal', '${OWNER}', '${ONE}', true, '${box}', 'Double', 'Arrow', 'B', '{1,2}');`);
    const pending = await rows("select id from pending_barcodes");
    await asUser(ADMIN);
    await db.query("select approve_pending_box($1::uuid[])", [pending.map((row) => row.id)]);
    const stored = await rows("select tmdb_movie_id, label, region, seasons from barcodes order by tmdb_movie_id");
    expect(stored.map((item) => ({ ...item, tmdb_movie_id: Number(item.tmdb_movie_id) }))).toEqual([
      { tmdb_movie_id: -10, label: "Arrow", region: "B", seasons: [1, 2] },
      { tmdb_movie_id: 1, label: "Arrow", region: "B", seasons: null },
    ]);
  });

  it("lets a later barcode inherit catalogue details without wiping the copy's own label", async () => {
    await db.exec(`reset role; insert into barcodes (barcode, tmdb_movie_id, type, editie, is_box, cut, region, audio_languages, subtitle_languages)
      values ('${CODE}', 1, '4K Ultra HD', 'Steelbook', false, 'Extended', 'B', '{en}', '{nl}');`);
    const release = { barcode: "", type: "Blu-ray", editie: "Normaal", details: { label: "Arrow" }, films: [{ tmdb_movie_id: 1, movie_title: "Film", movie_poster: null }] };
    await db.query("select public.save_owned_release($1::jsonb, $2::uuid[])", [JSON.stringify(release), [ONE]]);
    const [{ item_group_id }] = await rows("select item_group_id from collection_items");
    await asUser();
    await db.query("select public.add_barcode_to_copy($1::uuid, $2)", [item_group_id, CODE]);
    expect(await rows("select type, editie, cut, label, region, audio_languages, subtitle_languages, catalog_status from collection_items")).toEqual([
      { type: "4K Ultra HD", editie: "Steelbook", cut: "Extended", label: "Arrow", region: "B", audio_languages: ["en"], subtitle_languages: ["nl"], catalog_status: "verified" },
    ]);
  });

  it("is readable by anonymous visitors and can be applied twice", async () => {
    await db.exec(`reset role; insert into barcodes (barcode, tmdb_movie_id, type, editie, is_box, label) values ('${CODE}', 1, 'DVD', 'Normaal', false, 'Criterion');`);
    await db.exec("set role anon;");
    expect(await db.query(`select label from barcodes`)).toMatchObject({ rows: [{ label: "Criterion" }] });
    await db.exec("reset role;");
    await db.exec(sql("supabase/sql/barcode_release_meta.sql"));
  });
});
