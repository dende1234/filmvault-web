-- Every auth user gets a public.profiles row.
--
-- There was no trigger on auth.users, so the web app inserted the profile
-- lazily on the first signed-in request (getOrCreateProfile). Confirmed
-- accounts that never reached that request stayed without a row. Android
-- shares this database, so the row has to be created here too.
--
-- Live public.profiles (do not invent columns):
--   id uuid primary key references auth.users(id) on delete cascade
--   name text not null          -- no default; empty until the member picks one
--   email text not null         -- no default
--   language text not null default 'en' check (language in ('en','nl'))
--   newsletter_opt_in boolean not null default false   -- growth_tracking.sql
--   newsletter_opt_in_at timestamptz
--   is_admin defaults false; protect_profile_admin_flag allows this insert
--   because auth.uid() is null inside the trigger.
--
-- AFTER INSERT, not BEFORE: the profiles foreign key can see the new
-- auth.users row only after it exists. on conflict (id) do nothing so a
-- profile the app already inserted is left alone, including its name.
--
-- Failures are swallowed. A profiles error must never roll back the
-- auth.users insert; the app still creates the row on the next sign-in.
-- Safe to run again.

create or replace function public.ensure_profile_for_user(user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  auth_email text;
  meta jsonb;
  chosen_language text;
  opted_in boolean;
begin
  select u.email, coalesce(u.raw_user_meta_data, '{}'::jsonb)
    into auth_email, meta
  from auth.users u
  where u.id = user_id;

  if not found then
    return;
  end if;

  chosen_language := meta->>'language';
  -- Text compare on purpose: a bad metadata value must not raise.
  opted_in := coalesce(meta->>'newsletter_opt_in', '') in ('true', 't', '1');

  insert into public.profiles (
    id, email, name, language, newsletter_opt_in, newsletter_opt_in_at
  )
  values (
    user_id,
    coalesce(auth_email, ''),
    '',
    case when chosen_language in ('nl', 'en') then chosen_language else 'en' end,
    opted_in,
    case when opted_in then pg_catalog.now() else null end
  )
  on conflict (id) do nothing;
exception
  when others then
    return;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ensure_profile_for_user(new.id);
  return new;
exception
  when others then
    return new;
end;
$$;

-- Not part of the Data API. The trigger and the migration role still can.
revoke all on function public.ensure_profile_for_user(uuid) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Accounts that already exist without a profile (the trigger only sees new
-- inserts). Same function, so the column list cannot drift.
select public.ensure_profile_for_user(u.id)
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- One signup growth event per member. Two requests can both notice a brand-new
-- profile (layout and page render together); the second insert then conflicts
-- instead of counting the signup twice. Skipped when app_events is missing or
-- a member already has two signup rows, so this file still applies.
do $$
begin
  if to_regclass('public.app_events') is null then
    return;
  end if;
  if exists (
    select 1 from public.app_events
    where event = 'signup'
    group by user_id
    having count(*) > 1
  ) then
    return;
  end if;
  create unique index if not exists app_events_one_signup_per_user
    on public.app_events (user_id)
    where event = 'signup';
end $$;
