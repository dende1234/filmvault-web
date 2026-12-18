-- Release details on the master barcode list. label, region, audio,
-- subtitles and cut already live on pending_barcodes and collection_items
-- (copy_details.sql, contributors_region.sql). Without them on barcodes,
-- the next person who scans the same EAN gets a bare copy.
--
-- Approval copies the verified details onto barcodes and only fills gaps:
-- an existing non-null catalogue value is never replaced by null (or by a
-- different value). A known barcode added to a copy later
-- (add_barcode_to_copy) fills the same gaps on that copy.
--
-- Needs auto_approve.sql (approve_pending_barcode_core) and
-- series_seasons.sql (box approval keeps seasons). Safe to run again.
-- The app keeps working before this file has run.

alter table public.barcodes add column if not exists cut text;
alter table public.barcodes add column if not exists label text;
alter table public.barcodes add column if not exists region text;
alter table public.barcodes add column if not exists audio_languages text[];
alter table public.barcodes add column if not exists subtitle_languages text[];

-- Release pages are public. barcodes is the shared catalogue: no member,
-- collection or submission data. RLS stays as it is (admin writes live in
-- admin_tools.sql); this only lets anonymous visitors read rows.
grant select on table public.barcodes to anon;
drop policy if exists barcodes_public_read on public.barcodes;
create policy barcodes_public_read on public.barcodes
  for select to anon
  using (true);

create or replace function public.approve_pending_barcode_core(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pending_barcodes;
  targets uuid[];
  grp uuid := gen_random_uuid();
begin
  select * into p from public.pending_barcodes where id = p_id and status = 'pending' for update;
  if not found then
    raise exception 'not_pending';
  end if;

  update public.pending_barcodes set status = 'approved' where id = p.id;

  if not exists (select 1 from public.barcodes b where b.tmdb_movie_id = p.tmdb_movie_id and b.barcode = p.barcode) then
    insert into public.barcodes (
      tmdb_movie_id, barcode, type, editie, seasons,
      cut, label, region, audio_languages, subtitle_languages
    )
    values (
      p.tmdb_movie_id, p.barcode, coalesce(p.type, 'DVD'), coalesce(p.editie, 'Normaal'),
      case when coalesce(cardinality(p.seasons), 0) > 0 then p.seasons end,
      nullif(btrim(p.cut), ''), nullif(btrim(p.label), ''), nullif(btrim(p.region), ''),
      nullif(p.audio_languages, '{}'), nullif(p.subtitle_languages, '{}')
    )
    on conflict do nothing;
  end if;

  -- Fill only catalogue gaps. A later approval must not blank a label,
  -- region, language list or cut that is already stored.
  update public.barcodes b
     set cut = coalesce(b.cut, nullif(btrim(p.cut), '')),
         label = coalesce(b.label, nullif(btrim(p.label), '')),
         region = coalesce(b.region, nullif(btrim(p.region), '')),
         audio_languages = coalesce(b.audio_languages, nullif(p.audio_languages, '{}')),
         subtitle_languages = coalesce(b.subtitle_languages, nullif(p.subtitle_languages, '{}'))
   where b.tmdb_movie_id = p.tmdb_movie_id and b.barcode = p.barcode;

  select coalesce(array_agg(distinct l.collection_id), array[p.collection_id])
    into targets
    from public.pending_barcode_collections l
   where l.pending_barcode_id = p.id;

  insert into public.collection_items (
    collection_id, item_group_id, tmdb_movie_id, movie_title, movie_poster, barcode, type, editie,
    seasons, cut, region, label, audio_languages, subtitle_languages
  )
  select t, grp, p.tmdb_movie_id, p.movie_title, p.movie_poster, p.barcode,
         coalesce(p.type, 'DVD'), coalesce(p.editie, 'Normaal'),
         case when coalesce(cardinality(p.seasons), 0) > 0 then p.seasons end,
         p.cut, p.region, p.label, p.audio_languages, p.subtitle_languages
    from unnest(targets) as t
   where t is not null
     and not exists (select 1 from public.collection_items ci where ci.collection_id = t and ci.barcode = p.barcode);
end;
$$;

revoke all on function public.approve_pending_barcode_core(uuid) from public, anon, authenticated;

-- Same admin wrapper as auto_approve.sql, so re-running this file still
-- leaves approval behind the admin check (and the core above).
create or replace function public.approve_pending_barcode(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'not_admin';
  end if;
  perform public.approve_pending_barcode_core(p_id);
end;
$$;

revoke all on function public.approve_pending_barcode(uuid) from public, anon;
grant execute on function public.approve_pending_barcode(uuid) to authenticated;

-- Box approval from series_seasons.sql, plus the same catalogue metadata.
create or replace function public.approve_pending_box(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  rows_found int;
  box uuid;
  box_label text;
  targets uuid[];
  eligible uuid[];
  r public.pending_barcodes;
  grp uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'not_admin';
  end if;

  perform 1 from public.pending_barcodes where id = any(p_ids) and status = 'pending' for update;
  get diagnostics rows_found = row_count;
  if rows_found = 0 or rows_found <> cardinality(p_ids) then
    raise exception 'not_pending';
  end if;

  select min(box_group_id::text)::uuid, min(box_name) into box, box_label
    from public.pending_barcodes where id = any(p_ids);
  if box is null or exists (
    select 1 from public.pending_barcodes where id = any(p_ids) and box_group_id is distinct from box
  ) then
    raise exception 'not_one_box';
  end if;

  if exists (select 1 from public.pending_barcodes where id = any(p_ids)
              and tmdb_movie_id < 0 and coalesce(cardinality(seasons), 0) = 0) then
    raise exception 'seasons_required';
  end if;

  update public.pending_barcodes set status = 'approved' where id = any(p_ids);

  insert into public.barcodes (
    tmdb_movie_id, barcode, type, editie, is_box, box_group_id, box_name, seasons,
    cut, label, region, audio_languages, subtitle_languages
  )
  select p.tmdb_movie_id, p.barcode, coalesce(p.type, 'DVD'), coalesce(p.editie, 'Normaal'), true, box, box_label,
         case when p.tmdb_movie_id < 0 and coalesce(cardinality(p.seasons), 0) > 0 then p.seasons end,
         nullif(btrim(p.cut), ''), nullif(btrim(p.label), ''), nullif(btrim(p.region), ''),
         nullif(p.audio_languages, '{}'), nullif(p.subtitle_languages, '{}')
    from public.pending_barcodes p
   where p.id = any(p_ids)
     and not exists (select 1 from public.barcodes b where b.tmdb_movie_id = p.tmdb_movie_id and b.barcode = p.barcode)
  on conflict do nothing;

  update public.barcodes b
     set cut = coalesce(b.cut, nullif(btrim(p.cut), '')),
         label = coalesce(b.label, nullif(btrim(p.label), '')),
         region = coalesce(b.region, nullif(btrim(p.region), '')),
         audio_languages = coalesce(b.audio_languages, nullif(p.audio_languages, '{}')),
         subtitle_languages = coalesce(b.subtitle_languages, nullif(p.subtitle_languages, '{}'))
    from public.pending_barcodes p
   where p.id = any(p_ids)
     and b.tmdb_movie_id = p.tmdb_movie_id
     and b.barcode = p.barcode;

  select coalesce(array_agg(distinct l.collection_id), (select array_agg(distinct collection_id) from public.pending_barcodes where id = any(p_ids)))
    into targets
    from public.pending_barcode_collections l
   where l.pending_barcode_id = any(p_ids);

  select array_agg(t) into eligible
    from unnest(targets) as t
   where t is not null
     and not exists (
       select 1 from public.collection_items ci
        where ci.collection_id = t
          and ci.tmdb_movie_id in (select tmdb_movie_id from public.pending_barcodes where id = any(p_ids))
     );

  if eligible is null then
    return;
  end if;

  for r in select * from public.pending_barcodes where id = any(p_ids) loop
    grp := gen_random_uuid();
    insert into public.collection_items (
      collection_id, item_group_id, tmdb_movie_id, movie_title, movie_poster, barcode, type, editie,
      is_box, box_group_id, box_name, seasons, cut, label, region, audio_languages, subtitle_languages
    )
    select t, grp, r.tmdb_movie_id, r.movie_title, r.movie_poster, r.barcode,
           coalesce(r.type, 'DVD'), coalesce(r.editie, 'Normaal'), true, box, box_label,
           case when r.tmdb_movie_id < 0 and coalesce(cardinality(r.seasons), 0) > 0 then r.seasons end,
           nullif(btrim(r.cut), ''), nullif(btrim(r.label), ''), nullif(btrim(r.region), ''),
           nullif(r.audio_languages, '{}'), nullif(r.subtitle_languages, '{}')
      from unnest(eligible) as t;
  end loop;
end;
$$;

revoke all on function public.approve_pending_box(uuid[]) from public, anon;
grant execute on function public.approve_pending_box(uuid[]) to authenticated;

-- Known barcode on a copy that had none: take the catalogue release,
-- including label/region/languages/cut where the copy doesn't have them yet.
create or replace function public.add_barcode_to_copy(p_item_group_id uuid, p_barcode text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  code text := regexp_replace(coalesce(p_barcode, ''), '[\s.\-#]', '', 'g');
  r public.collection_items%rowtype;
  known public.barcodes%rowtype;
  other public.barcodes%rowtype;
  collection_ids uuid[];
  pending_id uuid;
  approved boolean := false;
begin
  if actor is null then raise exception 'not_authenticated'; end if;
  if code !~ '^[0-9A-Za-z]{4,32}$' then return jsonb_build_object('status', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));

  select ci.* into r from public.collection_items ci
    join public.collections c on c.id = ci.collection_id
   where c.user_id = actor and ci.item_group_id = p_item_group_id
   limit 1;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if r.is_box then return jsonb_build_object('status', 'box'); end if;
  if exists (select 1 from public.collection_items ci
              where ci.item_group_id = p_item_group_id and coalesce(ci.barcode, '') <> '') then
    return jsonb_build_object('status', 'has_barcode');
  end if;

  select array_agg(distinct ci.collection_id) into collection_ids
    from public.collection_items ci
    join public.collections c on c.id = ci.collection_id
   where c.user_id = actor and ci.item_group_id = p_item_group_id;

  select * into other from public.barcodes b
   where b.barcode = code and (b.tmdb_movie_id <> r.tmdb_movie_id or b.is_box)
   limit 1;
  if found then
    return jsonb_build_object('status', 'conflict', 'tmdb_movie_id', other.tmdb_movie_id, 'is_box', other.is_box);
  end if;

  select * into known from public.barcodes b
   where b.barcode = code and b.tmdb_movie_id = r.tmdb_movie_id and not b.is_box
   order by (b.type = r.type and b.editie = r.editie) desc
   limit 1;
  if found then
    update public.collection_items ci
       set barcode = code, type = known.type, editie = known.editie,
           seasons = case when r.tmdb_movie_id < 0 then known.seasons else ci.seasons end,
           cut = coalesce(ci.cut, known.cut),
           label = coalesce(ci.label, known.label),
           region = coalesce(ci.region, known.region),
           audio_languages = coalesce(ci.audio_languages, known.audio_languages),
           subtitle_languages = coalesce(ci.subtitle_languages, known.subtitle_languages)
     where ci.item_group_id = p_item_group_id and ci.collection_id = any(collection_ids);
    return jsonb_build_object('status', 'verified', 'type', known.type, 'editie', known.editie);
  end if;

  if r.tmdb_movie_id < 0 and coalesce(cardinality(r.seasons), 0) = 0 then
    return jsonb_build_object('status', 'seasons_required');
  end if;

  update public.collection_items ci set barcode = code
   where ci.item_group_id = p_item_group_id and ci.collection_id = any(collection_ids);

  select id into pending_id from public.pending_barcodes
   where submitted_by = actor and barcode = code and tmdb_movie_id = r.tmdb_movie_id
     and status = 'pending' and not is_box
   limit 1;
  if pending_id is null then
    insert into public.pending_barcodes (tmdb_movie_id, movie_title, movie_poster, barcode, type, editie,
      seasons, submitted_by, collection_id, is_box, cut, label, region, audio_languages, subtitle_languages)
    values (r.tmdb_movie_id, r.movie_title, r.movie_poster, code, r.type, r.editie,
      r.seasons, actor, collection_ids[1], false, r.cut, r.label, r.region, r.audio_languages, r.subtitle_languages)
    returning id into pending_id;
  end if;
  insert into public.pending_barcode_collections (pending_barcode_id, collection_id)
    select pending_id, t from unnest(collection_ids) t
    on conflict (pending_barcode_id, collection_id) do nothing;
  if to_regprocedure('public.approve_own_trusted(uuid)') is not null then
    approved := coalesce(public.approve_own_trusted(pending_id), false);
  end if;
  return jsonb_build_object('status', case when approved then 'verified' else 'pending' end);
end;
$$;

revoke all on function public.add_barcode_to_copy(uuid, text) from public, anon;
grant execute on function public.add_barcode_to_copy(uuid, text) to authenticated;
