-- Berlin Architecture Tour: accounts, saved tours, editor workflow.
-- Applied to Supabase project eoyktusefikssktttjyb. Keep this file in sync with migrations.

create table if not exists public.bat_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text check (char_length(display_name) <= 80),
  role text not null default 'user' check (role in ('user', 'editor', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.bat_tours (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  state text not null check (char_length(state) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bat_tours_user_idx on public.bat_tours(user_id);

create table if not exists public.bat_editor_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  message text check (char_length(message) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists bat_editor_requests_user_idx on public.bat_editor_requests(user_id);

create table if not exists public.bat_place_edits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_id text check (place_id ~ '^[a-z0-9-]{2,60}$'),
  payload jsonb not null check (pg_column_size(payload) < 60000),
  note text check (char_length(note) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  result_place_id text
);
create index if not exists bat_place_edits_user_idx on public.bat_place_edits(user_id);
create index if not exists bat_place_edits_status_idx on public.bat_place_edits(status);

-- Approved overrides and new places, merged over data/berlin-arch-tour.json on the client.
create table if not exists public.bat_places (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  data jsonb not null,
  is_new boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

-- Role helpers
create or replace function public.bat_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select role from public.bat_profiles where id = auth.uid()), 'anon');
$$;
create or replace function public.bat_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bat_profiles where id = auth.uid() and role = 'admin');
$$;
create or replace function public.bat_is_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bat_profiles where id = auth.uid() and role in ('editor', 'admin'));
$$;

-- Profile row for every new auth user
create or replace function public.bat_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.bat_profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists bat_on_auth_user_created on auth.users;
create trigger bat_on_auth_user_created after insert on auth.users
  for each row execute function public.bat_handle_new_user();

-- Only admins may change roles or e-mail in profiles
create or replace function public.bat_guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.role is distinct from old.role or new.email is distinct from old.email or new.id is distinct from old.id)
     and auth.uid() is not null and not public.bat_is_admin() then
    raise exception 'not allowed';
  end if;
  return new;
end;
$$;
drop trigger if exists bat_guard_profile on public.bat_profiles;
create trigger bat_guard_profile before update on public.bat_profiles
  for each row execute function public.bat_guard_profile();

create or replace function public.bat_touch_updated() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists bat_tours_touch on public.bat_tours;
create trigger bat_tours_touch before update on public.bat_tours
  for each row execute function public.bat_touch_updated();

-- RLS
alter table public.bat_profiles enable row level security;
alter table public.bat_tours enable row level security;
alter table public.bat_editor_requests enable row level security;
alter table public.bat_place_edits enable row level security;
alter table public.bat_places enable row level security;

drop policy if exists "profiles read own or admin" on public.bat_profiles;
create policy "profiles read own or admin" on public.bat_profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.bat_is_admin()));
drop policy if exists "profiles update own or admin" on public.bat_profiles;
create policy "profiles update own or admin" on public.bat_profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.bat_is_admin()))
  with check (id = (select auth.uid()) or (select public.bat_is_admin()));

drop policy if exists "tours own" on public.bat_tours;
create policy "tours own" on public.bat_tours for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "requests read own or admin" on public.bat_editor_requests;
create policy "requests read own or admin" on public.bat_editor_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.bat_is_admin()));
drop policy if exists "requests insert own" on public.bat_editor_requests;
create policy "requests insert own" on public.bat_editor_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and (select public.bat_role()) = 'user');

drop policy if exists "edits read own or admin" on public.bat_place_edits;
create policy "edits read own or admin" on public.bat_place_edits for select to authenticated
  using (user_id = (select auth.uid()) or (select public.bat_is_admin()));
drop policy if exists "edits insert by editors" on public.bat_place_edits;
create policy "edits insert by editors" on public.bat_place_edits for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and reviewed_at is null and (select public.bat_is_editor()));

drop policy if exists "places public read" on public.bat_places;
create policy "places public read" on public.bat_places for select to anon, authenticated using (true);

-- Admin actions (all writes to roles, requests and live places go through these)
create or replace function public.bat_decide_request(req uuid, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.bat_is_admin() then raise exception 'not allowed'; end if;
  update public.bat_editor_requests set status = case when approve then 'approved' else 'rejected' end, decided_at = now()
    where id = req and status = 'pending' returning user_id into uid;
  if uid is null then raise exception 'request not found'; end if;
  if approve then update public.bat_profiles set role = 'editor' where id = uid and role = 'user'; end if;
end;
$$;

create or replace function public.bat_set_role(target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bat_is_admin() then raise exception 'not allowed'; end if;
  if new_role not in ('user', 'editor', 'admin') then raise exception 'bad role'; end if;
  if target = auth.uid() and new_role <> 'admin' then raise exception 'cannot demote yourself'; end if;
  update public.bat_profiles set role = new_role where id = target;
end;
$$;

create or replace function public.bat_review_edit(edit uuid, approve boolean, payload_override jsonb default null, note text default null)
returns text
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare e public.bat_place_edits; pid text; merged jsonb;
begin
  if not public.bat_is_admin() then raise exception 'not allowed'; end if;
  select * into e from public.bat_place_edits where id = edit and status = 'pending' for update;
  if not found then raise exception 'edit not found'; end if;
  if not approve then
    update public.bat_place_edits set status = 'rejected', reviewed_at = now(), review_note = note where id = edit;
    return null;
  end if;
  merged := coalesce(payload_override, e.payload);
  if e.place_id is null then
    pid := 'u-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    insert into public.bat_places (id, data, is_new, updated_by) values (pid, merged || jsonb_build_object('id', pid), true, auth.uid());
  else
    pid := e.place_id;
    insert into public.bat_places (id, data, is_new, updated_by) values (pid, merged, false, auth.uid())
      on conflict (id) do update set data = public.bat_places.data || excluded.data, updated_at = now(), updated_by = auth.uid();
  end if;
  update public.bat_place_edits set status = 'approved', reviewed_at = now(), review_note = note, result_place_id = pid where id = edit;
  return pid;
end;
$$;

create or replace function public.bat_delete_place(pid text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.bat_is_admin() then raise exception 'not allowed'; end if;
  delete from public.bat_places where id = pid;
end;
$$;

revoke execute on function public.bat_decide_request(uuid, boolean) from public, anon;
revoke execute on function public.bat_set_role(uuid, text) from public, anon;
revoke execute on function public.bat_review_edit(uuid, boolean, jsonb, text) from public, anon;
revoke execute on function public.bat_delete_place(text) from public, anon;
revoke execute on function public.bat_handle_new_user() from public, anon, authenticated;
grant execute on function public.bat_decide_request(uuid, boolean) to authenticated;
grant execute on function public.bat_set_role(uuid, text) to authenticated;
grant execute on function public.bat_review_edit(uuid, boolean, jsonb, text) to authenticated;
grant execute on function public.bat_delete_place(text) to authenticated;

-- Admin list of users with request info
create or replace function public.bat_admin_users() returns table (id uuid, email text, display_name text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.bat_is_admin() then raise exception 'not allowed'; end if;
  return query select p.id, p.email, p.display_name, p.role, p.created_at from public.bat_profiles p order by p.created_at desc;
end;
$$;
revoke execute on function public.bat_admin_users() from public, anon;
grant execute on function public.bat_admin_users() to authenticated;

-- Photo uploads: public bucket, editors write into their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bat-photos', 'bat-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "bat photos editors upload" on storage.objects;
create policy "bat photos editors upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'bat-photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.bat_is_editor()));
drop policy if exists "bat photos owner delete" on storage.objects;
create policy "bat photos owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'bat-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.bat_is_admin())));

-- Backfill profiles for users that existed before
insert into public.bat_profiles (id, email) select id, email from auth.users on conflict (id) do nothing;

-- Tightened grants (migration bat_tighten_grants)
revoke execute on function public.bat_guard_profile() from public, anon, authenticated;
revoke execute on function public.bat_touch_updated() from public, anon, authenticated;
revoke execute on function public.bat_role() from public, anon;
revoke execute on function public.bat_is_admin() from public, anon;
revoke execute on function public.bat_is_editor() from public, anon;
grant execute on function public.bat_role() to authenticated;
grant execute on function public.bat_is_admin() to authenticated;
grant execute on function public.bat_is_editor() to authenticated;
revoke all on public.bat_profiles, public.bat_tours, public.bat_editor_requests, public.bat_place_edits from anon;
revoke insert, update, delete on public.bat_places from anon;
revoke insert, update, delete on public.bat_places from authenticated;
revoke delete, insert on public.bat_profiles from authenticated;
revoke update, delete on public.bat_editor_requests from authenticated;
revoke update, delete on public.bat_place_edits from authenticated;
