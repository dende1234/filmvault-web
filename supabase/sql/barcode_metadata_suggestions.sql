-- Members suggest missing release details, or a correction, for a catalogue
-- barcode: cut, label, region, audio and subtitles, plus an optional note.
-- Admins approve or reject from /admin/metadata-suggestions.
--
-- Approval writes those columns onto every public.barcodes row with that
-- barcode. The generated column media_kind is never written. tmdb_movie_id
-- is left untouched, so a series keeps its negative id.
--
-- Region free is stored as "Regiovrij", never "Free". Languages that reach
-- barcodes are 2-letter ISO 639-1 codes.
--
-- Needs barcode_release_meta.sql (the columns on barcodes). Safe to run
-- again. The release page and /admin keep working before this file has run.

create table if not exists public.barcode_metadata_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  barcode text not null check (char_length(barcode) between 4 and 64),
  cut text check (cut is null or char_length(cut) <= 60),
  label text check (label is null or char_length(label) <= 80),
  region text check (region is null or char_length(region) <= 20),
  audio_languages text[] check (audio_languages is null or cardinality(audio_languages) <= 20),
  subtitle_languages text[] check (subtitle_languages is null or cardinality(subtitle_languages) <= 40),
  note text check (note is null or char_length(note) <= 400),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);

comment on table public.barcode_metadata_suggestions is
  'Member suggestions for catalogue release metadata. Approval copies cut, label, region and languages onto barcodes and never writes media_kind.';

create unique index if not exists barcode_meta_suggestions_open_uidx
  on public.barcode_metadata_suggestions (user_id, barcode)
  where status = 'pending';

create index if not exists barcode_meta_suggestions_pending_idx
  on public.barcode_metadata_suggestions (created_at)
  where status = 'pending';

alter table public.barcode_metadata_suggestions enable row level security;

revoke all on table public.barcode_metadata_suggestions from public, anon, authenticated;
grant select on table public.barcode_metadata_suggestions to authenticated;
-- Status, owner and barcode are fixed after insert. A member revises only
-- the suggestion itself; approval changes status inside the definer functions.
grant insert (
  user_id, barcode, cut, label, region, audio_languages, subtitle_languages, note, status
) on table public.barcode_metadata_suggestions to authenticated;
grant update (
  cut, label, region, audio_languages, subtitle_languages, note
) on table public.barcode_metadata_suggestions to authenticated;

drop policy if exists barcode_meta_suggestions_select_own on public.barcode_metadata_suggestions;
create policy barcode_meta_suggestions_select_own
  on public.barcode_metadata_suggestions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists barcode_meta_suggestions_select_admin on public.barcode_metadata_suggestions;
create policy barcode_meta_suggestions_select_admin
  on public.barcode_metadata_suggestions
  for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_admin
  ));

drop policy if exists barcode_meta_suggestions_insert_own on public.barcode_metadata_suggestions;
create policy barcode_meta_suggestions_insert_own
  on public.barcode_metadata_suggestions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
  );

drop policy if exists barcode_meta_suggestions_update_own on public.barcode_metadata_suggestions;
create policy barcode_meta_suggestions_update_own
  on public.barcode_metadata_suggestions
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()) and status = 'pending');

-- "Free", "region free" and the Dutch spelling all become Regiovrij.
-- Blu-ray letters are uppercased and DVD digits are kept. Any other short
-- text is capped at 20 characters so a legacy value is not wiped. Blank
-- becomes null.
create or replace function public.barcode_suggestion_region(raw text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when raw is null or btrim(raw) = '' then null
    when lower(btrim(raw)) in (
      'free', 'region free', 'region-free', 'regionfree', 'rf',
      'regiovrij', 'regio vrij', 'regio-vrij', 'all regions', 'all region'
    ) then 'Regiovrij'
    when upper(btrim(raw)) ~ '^[ABC](/[ABC]){0,5}$' then upper(btrim(raw))
    when btrim(raw) ~ '^[1-6](/[1-6]){0,5}$' then btrim(raw)
    else left(btrim(raw), 20)
  end
$$;

-- First-seen order, lowercased, 2-letter codes only. Empty becomes null
-- so a cleared list wipes the catalogue value.
create or replace function public.barcode_suggestion_languages(codes text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select case when cardinality(cleaned) = 0 then null else cleaned end
  from (
    select coalesce((
      select array_agg(code order by ord)
      from (
        select lower(u.code) as code, min(u.ord) as ord
        from unnest(coalesce(codes, '{}'::text[])) with ordinality as u(code, ord)
        where u.code ~ '^[A-Za-z]{2}$'
        group by lower(u.code)
      ) d
    ), '{}'::text[]) as cleaned
  ) x
$$;

revoke all on function public.barcode_suggestion_region(text) from public, anon, authenticated;
revoke all on function public.barcode_suggestion_languages(text[]) from public, anon, authenticated;

create or replace function public.approve_barcode_metadata_suggestion(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.barcode_metadata_suggestions;
  n int;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'not_admin';
  end if;

  select * into s
    from public.barcode_metadata_suggestions
   where id = p_id and status = 'pending'
   for update;
  if not found then
    raise exception 'not_pending';
  end if;

  -- Explicit column list. media_kind is generated from tmdb_movie_id and
  -- must not appear here. tmdb_movie_id, type, edition and seasons stay.
  update public.barcodes b
     set cut = nullif(btrim(s.cut), ''),
         label = nullif(btrim(s.label), ''),
         region = public.barcode_suggestion_region(s.region),
         audio_languages = public.barcode_suggestion_languages(s.audio_languages),
         subtitle_languages = public.barcode_suggestion_languages(s.subtitle_languages)
   where b.barcode = s.barcode;

  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'barcode_missing';
  end if;

  update public.barcode_metadata_suggestions
     set status = 'approved',
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = s.id;
end;
$$;

create or replace function public.reject_barcode_metadata_suggestion(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'not_admin';
  end if;

  update public.barcode_metadata_suggestions
     set status = 'rejected',
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = p_id and status = 'pending';
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'not_pending';
  end if;
end;
$$;

revoke all on function public.approve_barcode_metadata_suggestion(uuid) from public, anon;
revoke all on function public.reject_barcode_metadata_suggestion(uuid) from public, anon;
grant execute on function public.approve_barcode_metadata_suggestion(uuid) to authenticated;
grant execute on function public.reject_barcode_metadata_suggestion(uuid) to authenticated;
