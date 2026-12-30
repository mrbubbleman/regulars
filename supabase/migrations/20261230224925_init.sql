-- Regulars: tables, access rules and the photo bucket.
--
-- Row level security is the security boundary. People reach these tables straight from the browser with a
-- publishable key, so every rule that matters is in this file.
--
-- Errors raised for the app use short fixed messages (such as 'cafe-not-found'). src/lib/supabase-errors.ts turns
-- them into sentences.

create schema private;
revoke all on schema private from public;
-- Policies and the invoker wrappers in public run as the caller, who therefore needs to reach these functions.
-- The schema is not in the Data API's exposed list, so nothing in it is an endpoint.
grant usage on schema private to authenticated;

-- Tables ---------------------------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

-- Owned rows, not a global list. The same real cafe can have one row per person who added it.
create table public.cafes (
  id uuid primary key default gen_random_uuid(),
  -- Null once the person who added it has deleted their account.
  created_by uuid references public.profiles (id) on delete set null,
  place_ref text check (place_ref ~ '^osm:[NWR][0-9]{1,19}$'),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  address text check (address = btrim(address) and char_length(address) between 1 and 200),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  unique (created_by, place_ref)
);

-- Everything hangs off profiles, and profiles hang off auth.users. An access token that outlives its account cannot
-- write a row anywhere, because there is no profile for the row to point at.
create table public.coffees (
  -- Made on the device, so that a retry can be recognised.
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  cafe_id uuid not null references public.cafes (id) on delete restrict,
  drink text not null check (
    drink in ('Espresso', 'Filter', 'Flat white', 'Latte', 'Cappuccino', 'Cortado', 'Cold brew', 'Something else')
  ),
  flavours text[] not null,
  go_back boolean not null,
  note text not null default '' check (char_length(note) <= 280),
  photo_path text,
  had_at timestamptz not null default now(),
  constraint coffees_flavours_allowed check (
    cardinality(flavours) between 1 and 4
    and array_ndims(flavours) = 1
    and array_lower(flavours, 1) = 1
    and array_position(flavours, null) is null
    and flavours <@ array[
      'chocolate', 'nutty', 'caramel', 'creamy', 'berry', 'citrus',
      'stone-fruit', 'floral', 'tea-like', 'spicy', 'earthy', 'smoky'
    ]
  ),
  -- Past the end of the array a comparison is null, which a check constraint accepts.
  constraint coffees_flavours_distinct check (
    flavours[1] <> flavours[2] and flavours[1] <> flavours[3] and flavours[1] <> flavours[4]
    and flavours[2] <> flavours[3] and flavours[2] <> flavours[4] and flavours[3] <> flavours[4]
  ),
  -- One possible path per coffee: a retry overwrites its own photo, and nobody can point at another person's.
  constraint coffees_photo_path_own check (photo_path = user_id::text || '/' || id::text || '.jpg')
);

-- Two rows per friendship, written only by private.accept_invite and removed only by private.remove_friend.
create table public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table public.invites (
  code text primary key,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days'
);

-- unique (created_by, place_ref) and the primary keys already cover the other foreign keys and policy columns.
create index coffees_user_id_had_at_idx on public.coffees (user_id, had_at desc);
create index coffees_cafe_id_user_id_idx on public.coffees (cafe_id, user_id);
create unique index coffees_photo_path_idx on public.coffees (photo_path) where photo_path is not null;
create index friendships_friend_id_idx on public.friendships (friend_id);
create index invites_inviter_id_idx on public.invites (inviter_id);

-- Helpers for policies -------------------------------------------------------------------------------------------
-- Cafes depend on coffees and coffees depend on cafes, which recurses if each policy reads the other table through
-- its own policy. These run as the owner, read past row level security, and answer only for the caller.

-- Me and my friends.
create function private.circle()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() where auth.uid() is not null
  union all
  select f.friend_id from public.friendships f where f.user_id = (select auth.uid());
$$;

-- Cafes I added, or where I or a friend logged a coffee.
create function private.visible_cafe_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.cafes c where c.created_by = (select auth.uid())
  union
  select k.cafe_id from public.coffees k where k.user_id in (select private.circle());
$$;

-- Row level security ---------------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.cafes enable row level security;
alter table public.coffees enable row level security;
alter table public.friendships enable row level security;
-- No policies: invites are reached only through the functions below, so codes cannot be listed.
alter table public.invites enable row level security;

create policy "Read my profile and my friends'" on public.profiles
  for select to authenticated
  using (id in (select private.circle()));
create policy "Create my own profile" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));
create policy "Rename myself" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Read cafes I added or my circle has been to" on public.cafes
  for select to authenticated
  using (id in (select private.visible_cafe_ids()));

create policy "Read my coffees and my friends'" on public.coffees
  for select to authenticated
  using (user_id in (select private.circle()));
-- A hidden cafe and one that does not exist fail here in the same way, before the foreign key is looked at.
create policy "Log my own coffee at a cafe I can see" on public.coffees
  for insert to authenticated
  with check (user_id = (select auth.uid()) and cafe_id in (select private.visible_cafe_ids()));
create policy "Edit my own coffee" on public.coffees
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Delete my own coffee" on public.coffees
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Read my own friend list" on public.friendships
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Grants. Projects differ in what new tables receive by default, so start from nothing.
revoke all on public.profiles, public.cafes, public.coffees, public.friendships, public.invites
  from public, anon, authenticated;

grant select (id, name), insert (id, name), update (name) on public.profiles to authenticated;
-- Without created_by: it would tell me which of a friend's cafes were added by the same stranger.
grant select (id, place_ref, name, address, lat, lng) on public.cafes to authenticated;
grant select, delete on public.coffees to authenticated;
grant insert (id, user_id, cafe_id, drink, flavours, go_back, note, photo_path) on public.coffees to authenticated;
-- The cafe and the date are fixed once logged.
grant update (drink, flavours, go_back, note, photo_path) on public.coffees to authenticated;
grant select (user_id, friend_id) on public.friendships to authenticated;

-- Privileged functions -------------------------------------------------------------------------------------------

-- Finds or adds my own row for a place. A place added by hand has no reference and always gets a new row.
create function private.add_cafe(p_place_ref text, p_name text, p_address text, p_lat float8, p_lng float8)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  insert into public.cafes (created_by, place_ref, name, address, lat, lng)
  values (v_me, p_place_ref, p_name, p_address, p_lat, p_lng)
  on conflict (created_by, place_ref) do nothing
  returning id into v_id;
  if v_id is null then
    select c.id into strict v_id from public.cafes c where c.created_by = v_me and c.place_ref = p_place_ref;
  end if;
  return v_id;
end;
$$;

create function private.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  delete from public.invites where inviter_id = v_me and expires_at <= now();
  insert into public.invites (code, inviter_id) values (v_code, v_me);
  return v_code;
end;
$$;

create function private.preview_invite(p_code text)
returns table (status text, inviter_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_inviter uuid;
  v_name text;
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  select p.id, p.name into v_inviter, v_name
  from public.invites i join public.profiles p on p.id = i.inviter_id
  where i.code = p_code and i.expires_at > now();
  if not found then
    return query select 'invalid', null::text;
  elsif v_inviter = v_me then
    return query select 'own', null::text;
  elsif exists (select 1 from public.friendships f where f.user_id = v_me and f.friend_id = v_inviter) then
    return query select 'already-friends', v_name;
  else
    return query select 'valid', v_name;
  end if;
end;
$$;

-- An invite is not used up, so one link can bring in several friends.
create function private.accept_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_inviter uuid;
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  -- The lock makes this wait for, or be waited on by, a remove_friend that is withdrawing the invite.
  select i.inviter_id into v_inviter
  from public.invites i where i.code = p_code and i.expires_at > now()
  for share;
  if not found then
    raise exception 'invite-invalid';
  end if;
  if v_inviter = v_me then
    raise exception 'invite-own';
  end if;
  -- Ordered, so that two people accepting each other's invites at once cannot deadlock.
  insert into public.friendships (user_id, friend_id)
  select pair.a, pair.b
  from (values (v_me, v_inviter), (v_inviter, v_me)) as pair (a, b)
  order by pair.a
  on conflict do nothing;
end;
$$;

-- Also withdraws my open invites. Otherwise the person removed could walk back in through the link they used.
create function private.remove_friend(p_friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  delete from public.invites where inviter_id = v_me;
  delete from public.friendships
  where (user_id = v_me and friend_id = p_friend) or (user_id = p_friend and friend_id = v_me);
end;
$$;

-- The last step of deleting an account, in one transaction. Photos go first, through the Storage API, because
-- Supabase blocks deleting them with SQL. Refusing while any remain means a failure part way always leaves an
-- account that can sign in and try again. A repeat after success finds nothing to do.
create function private.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'signed-out';
  end if;
  if exists (
    select 1 from storage.objects o where o.bucket_id = 'coffee-photos' and starts_with(o.name, v_me::text || '/')
  ) then
    raise exception 'photos-remain';
  end if;
  delete from public.coffees where user_id = v_me;
  -- A place added by hand may be a home, so it is kept only if someone else logged a coffee there.
  delete from public.cafes c
  where c.created_by = v_me and not exists (select 1 from public.coffees k where k.cafe_id = c.id);
  -- Cascades to the profile, friendships and invites, and to Supabase's own sessions and refresh tokens.
  delete from auth.users where id = v_me;
end;
$$;

-- Removes a cafe nobody can see any more: its owner has gone, and so has the last coffee logged there.
create function private.remove_abandoned_cafe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.cafes c
  where c.id = old.cafe_id
    and c.created_by is null
    and not exists (select 1 from public.coffees k where k.cafe_id = c.id);
  return null;
end;
$$;

create trigger coffees_remove_abandoned_cafe
  after delete on public.coffees
  for each row execute function private.remove_abandoned_cafe();

-- Data API endpoints ---------------------------------------------------------------------------------------------
-- All run as the caller.

create function public.set_name(p_name text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.profiles (id, name) values ((select auth.uid()), p_name)
  on conflict (id) do update set name = excluded.name;
$$;

-- Logs a coffee, and adds its cafe when p_cafe_id is null, in one transaction. Saving the same id again keeps the
-- cafe and date and takes the newer details, so a draft edited after a lost reply is not thrown away.
-- unused_photo is a stored photo the coffee no longer points at.
create function public.add_coffee(
  p_id uuid,
  p_drink text,
  p_flavours text[],
  p_go_back boolean,
  p_note text,
  p_photo_path text,
  p_cafe_id uuid,
  p_place_ref text,
  p_cafe_name text,
  p_address text,
  p_lat float8,
  p_lng float8
)
returns table (cafe_id uuid, unused_photo text)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_cafe uuid := p_cafe_id;
  v_saved public.coffees;
begin
  -- Two copies of the same request must not both find nothing and both add a cafe.
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));

  select * into v_saved from public.coffees k where k.id = p_id and k.user_id = v_me;
  if found then
    if not exists (
      select 1 from public.cafes c
      where c.id = v_saved.cafe_id
        and case
          when p_cafe_id is not null then c.id = p_cafe_id
          when p_place_ref is not null then c.place_ref = p_place_ref
          else c.place_ref is null and c.name = p_cafe_name and c.address is not distinct from p_address
            and c.lat = p_lat and c.lng = p_lng
        end
    ) then
      raise exception 'coffee-elsewhere';
    end if;
    update public.coffees k
    set drink = p_drink, flavours = p_flavours, go_back = p_go_back, note = p_note, photo_path = p_photo_path
    where k.id = p_id;
    return query
      select v_saved.cafe_id, case when p_photo_path is null then v_saved.photo_path end;
    return;
  end if;

  if v_cafe is null then
    v_cafe := private.add_cafe(p_place_ref, p_cafe_name, p_address, p_lat, p_lng);
  elsif not exists (select 1 from public.cafes c where c.id = v_cafe) then
    -- Hidden and missing look the same.
    raise exception 'cafe-not-found';
  end if;
  insert into public.coffees (id, user_id, cafe_id, drink, flavours, go_back, note, photo_path)
  values (p_id, v_me, v_cafe, p_drink, p_flavours, p_go_back, p_note, p_photo_path);
  return query select v_cafe, null::text;
end;
$$;

create function public.create_invite()
returns text
language sql
security invoker
set search_path = ''
as $$ select private.create_invite(); $$;

create function public.preview_invite(p_code text)
returns table (status text, inviter_name text)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.preview_invite(p_code); $$;

create function public.accept_invite(p_code text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.accept_invite(p_code); $$;

create function public.remove_friend(p_friend uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.remove_friend(p_friend); $$;

create function public.delete_account()
returns void
language sql
security invoker
set search_path = ''
as $$ select private.delete_account(); $$;

-- New functions can be run by everyone unless told otherwise. The trigger function is granted to nobody.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.circle(),
  private.visible_cafe_ids(),
  private.add_cafe(text, text, text, float8, float8),
  private.create_invite(),
  private.preview_invite(text),
  private.accept_invite(text),
  private.remove_friend(uuid),
  private.delete_account()
to authenticated;

revoke all on function
  public.set_name(text),
  public.add_coffee(uuid, text, text[], boolean, text, text, uuid, text, text, text, float8, float8),
  public.create_invite(),
  public.preview_invite(text),
  public.accept_invite(text),
  public.remove_friend(uuid),
  public.delete_account()
from public, anon, authenticated;
grant execute on function
  public.set_name(text),
  public.add_coffee(uuid, text, text[], boolean, text, text, uuid, text, text, text, float8, float8),
  public.create_invite(),
  public.preview_invite(text),
  public.accept_invite(text),
  public.remove_friend(uuid),
  public.delete_account()
to authenticated;

-- Photos ---------------------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coffee-photos', 'coffee-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- The coffee is read through its own policy, so a photo is visible exactly when its coffee is. An upload whose
-- coffee was never saved stays private to the person who made it.
create policy "Read my photos and those on coffees I can see" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'coffee-photos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.coffees k where k.photo_path = objects.name)
    )
  );
-- Nothing links storage to accounts, so the profile check is what stops the token of a deleted account.
create policy "Add photos to my own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'coffee-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
create policy "Replace photos in my own folder" on storage.objects
  for update to authenticated
  using (bucket_id = 'coffee-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'coffee-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()))
  );
create policy "Delete photos in my own folder" on storage.objects
  for delete to authenticated
  using (bucket_id = 'coffee-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
