-- Regulars: tables, access rules and the photo bucket.
--
-- Row level security is the security boundary. People reach these tables straight from the browser with a
-- publishable key, so every rule that matters is in this file.
--
-- There are two ways to see someone's coffees:
-- - In full, through the tables: me, and people who approved me (they accepted my request, or we used an invite).
-- - The public view, through functions only: private.public_coffees below holds the whole rule. It is what strangers
--   see of a public account, and also what its automatic followers see. Anyone can become one of those with a tap, so
--   the follow alone must not unlock live times or places added by hand.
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
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  home_city text check (home_city = btrim(home_city) and char_length(home_city) between 1 and 60),
  visibility text not null default 'private' check (visibility in ('public', 'private')),
  created_at timestamptz not null default now(),
  -- Names of pages, and names that would pass for the people who run this.
  constraint profiles_username_not_reserved check (
    username !~ '^_*(regulars|admin|support|moderator|official|staff|security|system)(_|$)'
    and username <> all (array[
      'about', 'abuse', 'account', 'add', 'administrator', 'anonymous', 'api', 'auth', 'billing', 'blocked', 'cafe',
      'cafes', 'coffee', 'contact', 'everyone', 'feed', 'following', 'followers', 'help', 'home', 'info', 'invite',
      'join', 'leaderboard', 'legal', 'lists', 'log', 'login', 'logout', 'map', 'mod', 'mods', 'new', 'null', 'people',
      'postmaster', 'privacy', 'profile', 'rank', 'root', 'search', 'settings', 'sign_in', 'sign_out', 'sign_up',
      'signin', 'signout', 'signup', 'supabase', 'team', 'terms', 'undefined', 'webmaster', 'www', 'you'
    ])
  )
);

-- Owned rows, not a global list. The same real cafe can have one row per person who added it.
create table public.cafes (
  id uuid primary key default gen_random_uuid(),
  -- Null once the person who added it has deleted their account.
  created_by uuid references public.profiles (id) on delete set null,
  -- Null for a place added by hand, which may be someone's home.
  place_ref text check (place_ref ~ '^osm:[NWR][0-9]{1,19}$'),
  -- The same for every row of one real cafe. The app calls it the cafe's key.
  place_key text not null generated always as (coalesce(place_ref, id::text)) stored,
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
  verdict text not null check (verdict in ('back', 'fine', 'once')),
  note text not null default '' check (char_length(note) <= 280),
  photo_path text,
  had_at timestamptz not null default now(),
  -- For likes and comments, which repeat the owner.
  unique (id, user_id),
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

-- One ordered list per person and verdict. Kept by a trigger on coffees and by rank_cafe, never written directly.
create table public.rankings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  place_key text not null,
  -- The row of the latest coffee there.
  cafe_id uuid not null references public.cafes (id) on delete cascade,
  verdict text not null check (verdict in ('back', 'fine', 'once')),
  position integer not null check (position >= 0),
  primary key (user_id, place_key),
  -- Deferrable so that it is checked after a whole list has shifted, not row by row.
  unique (user_id, verdict, position) deferrable initially immediate
);

create table public.wants (
  user_id uuid not null references public.profiles (id) on delete cascade,
  cafe_id uuid not null references public.cafes (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, cafe_id)
);

-- One row per direction, written only by functions.
-- pending: asked, and sees nothing yet. open: followed a public account, and gets the public view.
-- approved: the person followed agreed, and shows everything.
create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'open', 'approved')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.invites (
  code text primary key,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days'
);

-- owner_id is whose coffee it is. The foreign key keeps it true, and policies can use its index.
create table public.likes (
  coffee_id uuid not null,
  owner_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coffee_id, user_id),
  foreign key (coffee_id, owner_id) references public.coffees (id, user_id) on delete cascade
);

create table public.comments (
  -- Made on the device, so that a retry can be recognised.
  id uuid primary key,
  coffee_id uuid not null,
  owner_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  text text not null check (text = btrim(text) and char_length(text) between 1 and 280),
  created_at timestamptz not null default now(),
  foreign key (coffee_id, owner_id) references public.coffees (id, user_id) on delete cascade
);

-- For whoever runs the site, through the dashboard. Nobody can read them through the API.
create table public.reports (
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_kind text not null check (target_kind in ('person', 'coffee', 'comment')),
  target_id uuid not null,
  -- Who the report is about.
  subject_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('spam', 'unkind', 'private-information', 'something-else')),
  created_at timestamptz not null default now(),
  primary key (reporter_id, target_kind, target_id)
);

-- A person's rankings as they stood when a day (UTC) began, kept only for days on which they then changed.
-- The public view reads these. Live rankings change right after a coffee, so they would show where someone is.
create table private.ranking_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  places jsonb not null,
  primary key (user_id, day)
);

-- How often each person has done the things that can be used to spam or to harvest accounts.
create table private.usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null,
  since timestamptz not null,
  used integer not null,
  primary key (user_id, action)
);

-- Primary keys and unique constraints already cover the other foreign keys and policy columns.
create index profiles_username_prefix_idx on public.profiles (username text_pattern_ops);
create index profiles_name_prefix_idx on public.profiles (lower(name) text_pattern_ops);
create index profiles_home_city_idx on public.profiles (lower(home_city)) where home_city is not null;
create index cafes_place_key_idx on public.cafes (place_key);
create index coffees_user_id_had_at_idx on public.coffees (user_id, had_at desc);
create index coffees_cafe_id_user_id_idx on public.coffees (cafe_id, user_id);
create unique index coffees_photo_path_idx on public.coffees (photo_path) where photo_path is not null;
create index rankings_cafe_id_idx on public.rankings (cafe_id);
create index wants_cafe_id_idx on public.wants (cafe_id);
create index follows_followed_id_idx on public.follows (followed_id, status);
create index blocks_blocked_id_idx on public.blocks (blocked_id);
create index invites_inviter_id_idx on public.invites (inviter_id);
create index likes_owner_id_idx on public.likes (owner_id);
create index likes_user_id_idx on public.likes (user_id);
create index comments_coffee_id_idx on public.comments (coffee_id);
create index comments_owner_id_idx on public.comments (owner_id);
create index comments_user_id_idx on public.comments (user_id);
create index reports_subject_id_idx on public.reports (subject_id);

-- Who sees what ---------------------------------------------------------------------------------------------------
-- These run as the owner, read past row level security, and answer only for the caller. Policies use them through
-- "= any (array(select ...))", which runs them once and lets the planner use an index on the column.

-- Me and the people who approved me: those whose tables I read.
create function private.circle()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() where auth.uid() is not null
  union all
  select f.followed_id from public.follows f where f.follower_id = (select auth.uid()) and f.status = 'approved';
$$;

-- Public accounts I follow without having been approved.
create function private.open_follows()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.followed_id from public.follows f where f.follower_id = (select auth.uid()) and f.status = 'open';
$$;

-- Everyone I have blocked or who has blocked me.
create function private.hidden_people()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.blocked_id from public.blocks b where b.blocker_id = (select auth.uid())
  union
  select b.blocker_id from public.blocks b where b.blocked_id = (select auth.uid());
$$;

-- Cafes I added or logged at, and those where someone in my circle did. A place added by hand also needs the person
-- who added it to be in my circle: a friend having coffee at someone's home must not show me that home.
create function private.visible_cafe_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.cafes c where c.created_by = (select auth.uid())
  union
  select k.cafe_id from public.coffees k where k.user_id = (select auth.uid())
  union
  select c.id
  from public.coffees k join public.cafes c on c.id = k.cafe_id
  where k.user_id = any (array(select private.circle()))
    and (c.place_ref is not null or c.created_by = any (array(select private.circle())));
$$;

-- The start of yesterday, UTC. Whole days go public together at midnight. A coffee that appeared exactly 24 hours
-- after it was had would give away its time.
create function private.public_before()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select date_trunc('day', now(), 'UTC') - interval '1 day'; $$;

-- Coffees old enough to show outside the circle, at cafes that came from the map rather than being added by hand.
create view private.shareable_coffees as
select k.*, c.place_ref, date_trunc('day', k.had_at, 'UTC') as day
from public.coffees k join public.cafes c on c.id = k.cafe_id
where c.place_ref is not null and k.had_at < private.public_before();

-- The whole rule for the public view. Everything that serves it reads this and nothing else about coffees.
create view private.public_coffees as
select k.*
from private.shareable_coffees k join public.profiles p on p.id = k.user_id
where p.visibility = 'public' and k.user_id <> all (array(select private.hidden_people()));

create function private.is_public_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from private.public_coffees k where k.photo_path = p_path); $$;

-- Row level security ---------------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.cafes enable row level security;
alter table public.coffees enable row level security;
alter table public.rankings enable row level security;
alter table public.wants enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
-- No policies on the rest: they are reached only through the functions below, so nobody can list invite codes, see
-- who blocked them, read reports or approve their own request.
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.invites enable row level security;
alter table public.reports enable row level security;
alter table private.ranking_days enable row level security;
alter table private.usage enable row level security;

create policy "Read my profile and those of my circle" on public.profiles
  for select to authenticated
  using (id = any (array(select private.circle())));
create policy "Create my own profile" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));
create policy "Change my own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Read cafes I or my circle have been to" on public.cafes
  for select to authenticated
  using (id = any (array(select private.visible_cafe_ids())));

create policy "Read coffees of my circle at cafes I can see" on public.coffees
  for select to authenticated
  using (user_id = any (array(select private.circle())) and cafe_id in (select private.visible_cafe_ids()));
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

create policy "Read rankings of my circle at cafes I can see" on public.rankings
  for select to authenticated
  using (user_id = any (array(select private.circle())) and cafe_id in (select private.visible_cafe_ids()));

create policy "Read my own list" on public.wants
  for select to authenticated
  using (user_id = (select auth.uid()));

-- The coffees subquery goes through the policy on coffees.
create policy "Read likes on coffees I can see" on public.likes
  for select to authenticated
  using (
    owner_id = any (array(select private.circle()))
    and coffee_id in (select k.id from public.coffees k)
    and user_id <> all (array(select private.hidden_people()))
  );
create policy "Read comments on coffees I can see" on public.comments
  for select to authenticated
  using (
    owner_id = any (array(select private.circle()))
    and coffee_id in (select k.id from public.coffees k)
    and user_id <> all (array(select private.hidden_people()))
  );
create policy "Read my own comments" on public.comments
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Grants. Projects differ in what new tables receive by default, so start from nothing.
revoke all on
  public.profiles, public.cafes, public.coffees, public.rankings, public.wants, public.follows, public.blocks,
  public.invites, public.likes, public.comments, public.reports
from public, anon, authenticated;

grant select (id, name, username, home_city, visibility),
  insert (id, name, username, home_city, visibility),
  update (name, username, home_city, visibility)
on public.profiles to authenticated;
-- Without created_by: it would tell me which of a friend's cafes were added by the same stranger.
grant select (id, place_ref, place_key, name, address, lat, lng) on public.cafes to authenticated;
grant select, delete on public.coffees to authenticated;
grant insert (id, user_id, cafe_id, drink, flavours, verdict, note, photo_path) on public.coffees to authenticated;
-- The cafe and the date are fixed once logged.
grant update (drink, flavours, verdict, note, photo_path) on public.coffees to authenticated;
grant select on public.rankings, public.wants, public.likes, public.comments to authenticated;

-- Shared pieces --------------------------------------------------------------------------------------------------

-- The caller, who must have a profile.
create function private.me()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'signed-out';
  end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'no-profile';
  end if;
  return auth.uid();
end;
$$;

-- Counts one use of something, and refuses once there have been too many since the window began.
create function private.spend(p_user uuid, p_action text, p_limit integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used integer;
begin
  insert into private.usage as u (user_id, action, since, used) values (p_user, p_action, now(), 1)
  on conflict (user_id, action) do update
  set since = case when u.since <= now() - p_window then now() else u.since end,
      used = case when u.since <= now() - p_window then 1 else u.used + 1 end
  returning u.used into v_used;
  if v_used > p_limit then
    raise exception 'too-many';
  end if;
end;
$$;

-- What anyone may know about a person. The city of a private account is for its circle.
create function private.cards(p_ids uuid[])
returns table (id uuid, card jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'username', p.username,
    'visibility', p.visibility,
    'home_city',
    case when p.visibility = 'public' or p.id = any (array(select private.circle())) then p.home_city end
  )
  from public.profiles p where p.id = any (p_ids);
$$;

-- What I am to someone, as the app shows it.
create function private.relation(p_person uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_person = (select auth.uid()) then 'me'
    else coalesce((
      select case f.status when 'pending' then 'requested' else 'following' end
      from public.follows f where f.follower_id = (select auth.uid()) and f.followed_id = p_person
    ), 'none')
  end;
$$;

-- One person's cafes, coffees, ranking and list change one request at a time, so two devices cannot corrupt them.
create function private.lock_lists(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('lists ' || p_user::text, 0)); $$;

-- Following, inviting and blocking between two people happen one at a time, whichever of them asks. Otherwise a follow
-- and a block at the same moment could both succeed.
create function private.lock_pair(p_one uuid, p_other uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('pair ' || least(p_one, p_other)::text || greatest(p_one, p_other)::text, 0)
  );
$$;

-- Rankings -------------------------------------------------------------------------------------------------------

-- Call before the first change. Later changes on the same day add nothing.
create function private.keep_ranking_day(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.ranking_days d
  where d.user_id = p_user and d.day < (private.public_before() at time zone 'utc')::date;
  insert into private.ranking_days (user_id, day, places)
  select p_user, (now() at time zone 'utc')::date, coalesce(
    jsonb_agg(jsonb_build_object('place_key', r.place_key, 'verdict', r.verdict, 'position', r.position)), '[]'
  )
  from public.rankings r where r.user_id = p_user
  on conflict do nothing;
end;
$$;

-- Makes one cafe's place in a person's ranking follow their latest coffee there. A cafe that is new to a list goes in
-- the middle of it: floor(n / 2), with n others.
create function private.settle_ranking(p_user uuid, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_latest record;
  v_old record;
  v_middle integer;
begin
  perform private.lock_lists(p_user);
  -- The whole account is being deleted, and its ranking with it.
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    return;
  end if;
  select k.cafe_id, k.verdict into v_latest
  from public.coffees k join public.cafes c on c.id = k.cafe_id
  where k.user_id = p_user and c.place_key = p_key
  order by k.had_at desc, k.id desc
  limit 1;
  select r.verdict, r.position into v_old
  from public.rankings r where r.user_id = p_user and r.place_key = p_key;

  if v_old.verdict is not distinct from v_latest.verdict then
    update public.rankings r set cafe_id = v_latest.cafe_id
    where r.user_id = p_user and r.place_key = p_key and r.cafe_id <> v_latest.cafe_id;
    return;
  end if;

  perform private.keep_ranking_day(p_user);
  if v_old.verdict is not null then
    delete from public.rankings r where r.user_id = p_user and r.place_key = p_key;
    update public.rankings r set position = r.position - 1
    where r.user_id = p_user and r.verdict = v_old.verdict and r.position > v_old.position;
  end if;
  if v_latest.verdict is not null then
    select count(*) / 2 into v_middle
    from public.rankings r where r.user_id = p_user and r.verdict = v_latest.verdict;
    update public.rankings r set position = r.position + 1
    where r.user_id = p_user and r.verdict = v_latest.verdict and r.position >= v_middle;
    insert into public.rankings (user_id, place_key, cafe_id, verdict, position)
    values (p_user, p_key, v_latest.cafe_id, v_latest.verdict, v_middle);
  end if;
end;
$$;

-- p_position is where the cafe ends up. Past the end means last.
create function private.rank_cafe(p_cafe uuid, p_position integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_old record;
  v_new integer;
begin
  perform private.lock_lists(v_me);
  select r.place_key, r.verdict, r.position into v_old
  from public.rankings r join public.cafes c on c.place_key = r.place_key
  where r.user_id = v_me and c.id = p_cafe;
  if not found then
    raise exception 'not-ranked';
  end if;
  select least(greatest(p_position, 0), count(*) - 1) into v_new
  from public.rankings r where r.user_id = v_me and r.verdict = v_old.verdict;
  if v_new = v_old.position then
    return;
  end if;
  perform private.keep_ranking_day(v_me);
  update public.rankings r
  set position = case
    when r.place_key = v_old.place_key then v_new
    when v_new > v_old.position then r.position - 1
    else r.position + 1
  end
  where r.user_id = v_me and r.verdict = v_old.verdict
    and r.position between least(v_new, v_old.position) and greatest(v_new, v_old.position);
end;
$$;

create function private.after_coffee_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := coalesce(new.user_id, old.user_id);
  v_cafe uuid := coalesce(new.cafe_id, old.cafe_id);
begin
  perform private.settle_ranking(v_user, (select c.place_key from public.cafes c where c.id = v_cafe));
  if tg_op = 'DELETE' then
    -- Nobody can see this cafe any more if its owner has gone too.
    delete from public.cafes c
    where c.id = v_cafe
      and c.created_by is null
      and not exists (select 1 from public.coffees k where k.cafe_id = c.id);
  end if;
  return null;
end;
$$;

create trigger coffees_after_change
  after insert or delete or update of verdict on public.coffees
  for each row execute function private.after_coffee_change();

-- Cafes and Want to try ------------------------------------------------------------------------------------------
-- Callers hold lock_lists.

-- My own row for a place, if I have one. A place added by hand is the same only if every detail is.
create function private.my_cafe(p_place_ref text, p_name text, p_address text, p_lat float8, p_lng float8)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.cafes c
  where c.created_by = (select auth.uid())
    and case
      when p_place_ref is not null then c.place_ref = p_place_ref
      else c.place_ref is null and c.name = p_name and c.address is not distinct from p_address
        and c.lat = p_lat and c.lng = p_lng
    end
  limit 1;
$$;

create function private.add_cafe(p_place_ref text, p_name text, p_address text, p_lat float8, p_lng float8)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_id uuid := private.my_cafe(p_place_ref, p_name, p_address, p_lat, p_lng);
begin
  if v_id is null then
    insert into public.cafes (created_by, place_ref, name, address, lat, lng)
    values (v_me, p_place_ref, p_name, p_address, p_lat, p_lng)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- The row to use when I choose a cafe I was shown. For a place from the map that is my own copy, so nothing of mine
-- depends on, or points at, the person I found it through.
create function private.use_cafe(p_cafe uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_cafe public.cafes;
begin
  select * into v_cafe from public.cafes c
  where c.id = p_cafe
    and (
      c.id in (select private.visible_cafe_ids())
      or exists (select 1 from private.public_coffees k where k.cafe_id = c.id)
    );
  if not found then
    -- Hidden and missing look the same.
    raise exception 'cafe-not-found';
  end if;
  if v_cafe.place_ref is null or v_cafe.created_by = v_me then
    return v_cafe.id;
  end if;
  return private.add_cafe(v_cafe.place_ref, v_cafe.name, v_cafe.address, v_cafe.lat, v_cafe.lng);
end;
$$;

-- Also drops my row for the cafe when nobody has logged a coffee there, so that no empty place stays on my map.
create function private.remove_want(p_cafe uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_key text := (select c.place_key from public.cafes c where c.id = p_cafe);
begin
  delete from public.wants w using public.cafes c
  where w.user_id = v_me and c.id = w.cafe_id and c.place_key = v_key;
  if found then
    delete from public.cafes c
    where c.created_by = v_me and c.place_key = v_key
      and not exists (select 1 from public.coffees k where k.cafe_id = c.id);
  end if;
end;
$$;

create function private.set_want(
  p_cafe_id uuid, p_place_ref text, p_name text, p_address text, p_lat float8, p_lng float8, p_wanted boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  perform private.lock_lists(v_me);
  if p_wanted then
    insert into public.wants (user_id, cafe_id)
    values (v_me, case
      when p_cafe_id is null then private.add_cafe(p_place_ref, p_name, p_address, p_lat, p_lng)
      else private.use_cafe(p_cafe_id)
    end)
    on conflict do nothing;
  else
    perform private.remove_want(
      coalesce(p_cafe_id, private.my_cafe(p_place_ref, p_name, p_address, p_lat, p_lng))
    );
  end if;
end;
$$;

-- Likes, comments and reports ------------------------------------------------------------------------------------

-- Whose coffee it is, if it is one I am shown in my feed: in full, or in the public view of someone I follow.
-- A stranger who has only opened a public profile gets null.
create function private.owner_of_coffee_in_my_feed(p_coffee uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select k.user_id from public.coffees k
  where k.id = p_coffee
    and k.user_id = any (array(select private.circle()))
    and k.cafe_id in (select private.visible_cafe_ids())
  union all
  select k.user_id from private.public_coffees k
  where k.id = p_coffee and k.user_id = any (array(select private.open_follows()));
$$;

create function private.set_like(p_coffee uuid, p_liked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_owner uuid;
begin
  if not p_liked then
    delete from public.likes l where l.coffee_id = p_coffee and l.user_id = v_me;
    return;
  end if;
  v_owner := private.owner_of_coffee_in_my_feed(p_coffee);
  if v_owner is null then
    raise exception 'coffee-not-found';
  end if;
  insert into public.likes (coffee_id, owner_id, user_id) values (p_coffee, v_owner, v_me) on conflict do nothing;
end;
$$;

-- The same id again takes the newer text, so a draft edited after a lost reply is not thrown away.
create function private.add_comment(p_id uuid, p_coffee uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_owner uuid := private.owner_of_coffee_in_my_feed(p_coffee);
begin
  if v_owner is null then
    raise exception 'coffee-not-found';
  end if;
  perform private.spend(v_me, 'comment', 100, interval '1 hour');
  insert into public.comments as c (id, coffee_id, owner_id, user_id, text)
  values (p_id, p_coffee, v_owner, v_me, p_text)
  on conflict (id) do update set text = excluded.text where c.user_id = v_me and c.coffee_id = p_coffee;
  if not found then
    raise exception 'comment-elsewhere';
  end if;
end;
$$;

create function private.delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  delete from public.comments c where c.id = p_id and (c.user_id = v_me or c.owner_id = v_me);
end;
$$;

-- Never says whether the target exists. Someone who blocks the person they were unkind to can still be reported.
create function private.report(p_kind text, p_target uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  perform private.spend(v_me, 'report', 20, interval '1 day');
  insert into public.reports (reporter_id, target_kind, target_id, subject_id, reason)
  select v_me, p_kind, p_target, about.id, p_reason
  from (
    select p.id from public.profiles p where p_kind = 'person' and p.id = p_target
    union all
    select k.user_id from public.coffees k where p_kind = 'coffee' and k.id = p_target
    union all
    select c.user_id from public.comments c where p_kind = 'comment' and c.id = p_target
  ) as about (id)
  on conflict do nothing;
end;
$$;

-- Following and blocking -----------------------------------------------------------------------------------------

create function private.follow(p_person uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_visibility text;
begin
  if p_person = v_me then
    raise exception 'follow-self';
  end if;
  perform private.spend(v_me, 'follow', 100, interval '1 hour');
  perform private.lock_pair(v_me, p_person);
  -- The lock makes this wait for, or be waited on by, a change to the account's visibility.
  select p.visibility into v_visibility
  from public.profiles p
  where p.id = p_person and p.id not in (select private.hidden_people())
  for share;
  if not found then
    -- Blocked and missing look the same.
    raise exception 'person-not-found';
  end if;
  insert into public.follows (follower_id, followed_id, status)
  values (v_me, p_person, case v_visibility when 'public' then 'open' else 'pending' end)
  on conflict do nothing;
  return private.relation(p_person);
end;
$$;

create function private.unfollow(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  delete from public.follows f where f.follower_id = v_me and f.followed_id = p_person;
end;
$$;

-- Only ever touches rows of people following me, so nobody can approve themselves.
create function private.answer_request(p_person uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  if p_accept then
    update public.follows f set status = 'approved'
    where f.follower_id = p_person and f.followed_id = v_me and f.status = 'pending';
  else
    delete from public.follows f
    where f.follower_id = p_person and f.followed_id = v_me and f.status = 'pending';
  end if;
end;
$$;

-- Also withdraws my open invites. Otherwise the person removed could walk back in through the link they used.
create function private.remove_follower(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  perform private.lock_pair(v_me, p_person);
  delete from public.invites i where i.inviter_id = v_me;
  delete from public.follows f where f.follower_id = p_person and f.followed_id = v_me;
end;
$$;

-- Likes and comments between us go as well. If they were only hidden from me, the other people who follow me would
-- still read what this person wrote on my coffees, and I could no longer remove it.
create function private.block(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  if p_person = v_me then
    raise exception 'block-self';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_person) then
    raise exception 'person-not-found';
  end if;
  perform private.lock_pair(v_me, p_person);
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_person) on conflict do nothing;
  delete from public.invites i where i.inviter_id = v_me;
  delete from public.follows f
  where (f.follower_id = v_me and f.followed_id = p_person) or (f.follower_id = p_person and f.followed_id = v_me);
  delete from public.likes l
  where (l.user_id = v_me and l.owner_id = p_person) or (l.user_id = p_person and l.owner_id = v_me);
  delete from public.comments c
  where (c.user_id = v_me and c.owner_id = p_person) or (c.user_id = p_person and c.owner_id = v_me);
end;
$$;

create function private.unblock(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
begin
  delete from public.blocks b where b.blocker_id = v_me and b.blocked_id = p_person;
end;
$$;

-- People who followed without asking now have to ask. Those already approved stay. Going public changes nobody: a
-- waiting request is still mine to answer.
create function private.after_going_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.follows f set status = 'pending' where f.followed_id = new.id and f.status = 'open';
  return null;
end;
$$;

create trigger profiles_after_going_private
  after update of visibility on public.profiles
  for each row when (old.visibility = 'public' and new.visibility = 'private')
  execute function private.after_going_private();

-- Everyone I have a link with, for the snapshot.
create function private.connections()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with links as (
    select case f.status when 'pending' then 'requested' else 'following' end as kind, f.followed_id as id
    from public.follows f where f.follower_id = (select auth.uid())
    union all
    select case f.status when 'pending' then 'requests' else 'followers' end, f.follower_id
    from public.follows f where f.followed_id = (select auth.uid())
    union all
    select 'blocked', b.blocked_id from public.blocks b where b.blocker_id = (select auth.uid())
  ),
  people as (
    select l.kind, case l.kind
      -- They may have blocked me too, so nothing here beyond what it takes to recognise and unblock them.
      when 'blocked' then c.card || '{"home_city": null, "visibility": "private"}'
      else c.card
    end as card
    from links l join private.cards(array(select l2.id from links l2)) c on c.id = l.id
  )
  select jsonb_object_agg(kinds.kind, (
    select coalesce(jsonb_agg(p.card order by p.card ->> 'name' collate "C", p.card ->> 'id'), '[]')
    from people p where p.kind = kinds.kind
  ))
  from unnest(array['following', 'followers', 'requests', 'requested', 'blocked']) as kinds (kind);
$$;

-- Invites --------------------------------------------------------------------------------------------------------

create function private.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  delete from public.invites i where i.inviter_id = v_me and i.expires_at <= now();
  insert into public.invites (code, inviter_id) values (v_code, v_me);
  return v_code;
end;
$$;

-- Works before a name is chosen, so that a newcomer sees who asked them. An invite from someone blocked either way
-- looks like one that does not exist.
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
  where i.code = p_code and i.expires_at > now() and p.id not in (select private.hidden_people());
  if not found then
    return query select 'invalid', null::text;
  elsif v_inviter = v_me then
    return query select 'own', null::text;
  elsif v_inviter in (select private.circle()) then
    return query select 'already-following', v_name;
  else
    return query select 'valid', v_name;
  end if;
end;
$$;

-- An invite is not used up, so one link can bring in several friends. Both people end up approved.
create function private.accept_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_inviter uuid;
begin
  select i.inviter_id into v_inviter from public.invites i where i.code = p_code and i.expires_at > now();
  if v_inviter = v_me then
    raise exception 'invite-own';
  end if;
  -- Taken before reading the invite for real, so a block or removal in progress has finished withdrawing it.
  perform private.lock_pair(v_me, coalesce(v_inviter, v_me));
  if not exists (
    select 1 from public.invites i
    where i.code = p_code and i.expires_at > now() and i.inviter_id not in (select private.hidden_people())
  ) then
    raise exception 'invite-invalid';
  end if;
  insert into public.follows (follower_id, followed_id, status)
  values (v_me, v_inviter, 'approved'), (v_inviter, v_me, 'approved')
  on conflict (follower_id, followed_id) do update set status = 'approved';
end;
$$;

-- The public view ------------------------------------------------------------------------------------------------

-- What the public view shows of these people: coffees by day, their cafes, and rankings as they stood when the newest
-- of those coffees went public, renumbered so that a hidden cafe leaves no gap.
create function private.public_content(p_users uuid[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shown as materialized (
    select * from private.public_coffees k where k.user_id = any (p_users)
  ),
  latest as (
    select distinct on (s.user_id, s.place_ref) s.user_id, s.place_ref, s.cafe_id
    from shown s order by s.user_id, s.place_ref, s.had_at desc, s.id desc
  ),
  listed as (
    select u.id as user_id, r.place_key, r.verdict, r.position
    from unnest(p_users) as u (id)
    left join lateral (
      select d.places from private.ranking_days d
      where d.user_id = u.id and d.day >= (private.public_before() at time zone 'utc')::date
      order by d.day limit 1
    ) as kept on true
    cross join lateral (
      select p.place_key, p.verdict, p.position
      from jsonb_to_recordset(kept.places) as p (place_key text, verdict text, position integer)
      union all
      select now_at.place_key, now_at.verdict, now_at.position
      from public.rankings now_at where now_at.user_id = u.id and kept.places is null
    ) as r
  ),
  ranked as (
    select l.user_id, l.cafe_id, r.verdict,
      row_number() over (partition by l.user_id, r.verdict order by r.position) - 1 as position
    from listed r join latest l on l.user_id = r.user_id and l.place_ref = r.place_key
  )
  select jsonb_build_object(
    'coffees', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'user_id', s.user_id, 'cafe_id', s.cafe_id, 'drink', s.drink, 'flavours', s.flavours,
        'verdict', s.verdict, 'note', s.note, 'photo_path', s.photo_path, 'had_at', s.day
      ) order by s.day desc, s.id desc), '[]')
      from shown s
    ),
    'cafes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'place_ref', c.place_ref, 'name', c.name, 'address', c.address, 'lat', c.lat, 'lng', c.lng
      )), '[]')
      from public.cafes c where c.id = any (array(select s.cafe_id from shown s))
    ),
    'rankings', (
      select coalesce(jsonb_agg(to_jsonb(r) order by r.user_id, r.verdict, r.position), '[]') from ranked r
    )
  );
$$;

-- The public accounts I follow, for the snapshot, with likes and comments. The coffees go in as arrays because the
-- planner cannot tell how many there are, and otherwise read every like once per coffee: 13 seconds. Comments also carry only their day: one
-- made straight away would give away the time of the coffee.
create function private.open_follow_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with shown as materialized (
    select k.id from private.public_coffees k where k.user_id = any (array(select private.open_follows()))
  ),
  said as (
    select c.* from public.comments c
    where c.coffee_id = any (array(select s.id from shown s)) and c.user_id <> all (array(select private.hidden_people()))
  )
  select private.public_content(array(select private.open_follows())) || jsonb_build_object(
    'likes', (
      select coalesce(jsonb_agg(jsonb_build_object('coffee_id', l.coffee_id, 'user_id', l.user_id)), '[]')
      from public.likes l
      where l.coffee_id = any (array(select s.id from shown s))
        and l.user_id <> all (array(select private.hidden_people()))
    ),
    'comments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'coffee_id', c.coffee_id, 'author', a.card, 'text', c.text,
        'created_at', date_trunc('day', c.created_at, 'UTC')
      ) order by c.created_at, c.id), '[]')
      from said c join private.cards(array(select s.user_id from said s)) a on a.id = c.user_id
    )
  );
$$;

-- Someone's page. access says where the content comes from: "full" means I may read it from the tables. Null when
-- there is nobody to show.
create function private.find_profile(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_page jsonb;
  v_id uuid;
  v_public boolean;
begin
  perform private.spend(v_me, 'profile', 600, interval '1 hour');
  select p.id, p.visibility = 'public' into v_id, v_public from public.profiles p
  where p.username = lower(btrim(p_username)) and p.id not in (select private.hidden_people());
  if not found then
    return null;
  end if;
  select jsonb_build_object(
    'profile', c.card,
    'relation', private.relation(v_id),
    'followers', (select count(*) from public.follows f where f.followed_id = v_id and f.status <> 'pending'),
    'following', (select count(*) from public.follows f where f.follower_id = v_id and f.status <> 'pending')
  ) into v_page
  from private.cards(array[v_id]) c;
  return v_page || case
    when v_id in (select private.circle()) then '{"access": "full"}'
    when v_public then jsonb_build_object('access', 'public', 'content', private.public_content(array[v_id]))
    else '{"access": "hidden"}'
  end;
end;
$$;

-- By the start of the username or the name. Exact username first, then by name.
create function private.search_people(p_query text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.me();
  v_query text := lower(btrim(ltrim(btrim(p_query), '@')));
  v_prefix text := regexp_replace(v_query, '([\\%_])', '\\\1', 'g') || '%';
  v_found uuid[];
begin
  -- One letter would list a large part of everyone here.
  if v_query is null or char_length(v_query) < 2 then
    return '[]';
  end if;
  perform private.spend(v_me, 'search', 300, interval '1 hour');
  v_found := array(
    select p.id from public.profiles p
    where (p.username like v_prefix or lower(p.name) like v_prefix)
      and p.id <> all (array(select private.hidden_people()))
    order by p.username <> v_query, p.name collate "C", p.username
    limit 20
  );
  return (
    select coalesce(jsonb_agg(
      jsonb_build_object('profile', c.card, 'relation', private.relation(c.id)) order by array_position(v_found, c.id)
    ), '[]')
    from private.cards(v_found) c
  );
end;
$$;

-- Leaderboards ---------------------------------------------------------------------------------------------------

-- Everyone is counted by the public rules, me included, so the number never shows that someone is out today and
-- nobody can climb by adding places by hand.
create function private.city_leaderboard()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with counted as (
    select p.id, count(distinct k.place_ref) as cafes
    from public.profiles me
    join public.profiles p on lower(p.home_city) = lower(me.home_city)
    join private.shareable_coffees k on k.user_id = p.id
    where me.id = (select private.me())
      and (p.visibility = 'public' or p.id = me.id)
      and p.id <> all (array(select private.hidden_people()))
    group by p.id
  ),
  placed as (
    select c.id, c.cafes, rank() over (order by c.cafes desc) as place,
      row_number() over (order by c.cafes desc, p.name collate "C", c.id) as line
    from counted c join public.profiles p on p.id = c.id
  ),
  board as (
    select * from placed where line <= 100 or id = (select auth.uid())
  )
  select coalesce(jsonb_agg(
    jsonb_build_object('profile', c.card, 'cafes', b.cafes, 'place', b.place) order by b.line
  ), '[]')
  from board b join private.cards(array(select b2.id from board b2)) c on c.id = b.id;
$$;

-- Cafes visited by the public accounts I follow, by the public rules.
create function private.open_follow_counts()
returns table (user_id uuid, cafes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, count(distinct k.place_ref)
  from private.open_follows() as f (id) left join private.public_coffees k on k.user_id = f.id
  group by f.id;
$$;

-- Deleting an account --------------------------------------------------------------------------------------------

-- The last step, in one transaction. Photos go first, through the Storage API, because Supabase blocks deleting them
-- with SQL. Refusing while any remain means a failure part way always leaves an account that can sign in and try again.
-- A repeat after success finds nothing to do.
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
  -- Before the coffees, so the ranking is not put back in order for each one.
  delete from public.rankings where user_id = v_me;
  delete from public.coffees where user_id = v_me;
  -- A place added by hand may be a home, so it is kept only if someone else logged a coffee there.
  delete from public.cafes c
  where c.created_by = v_me and not exists (select 1 from public.coffees k where k.cafe_id = c.id);
  -- Cascades to the profile and everything that hangs off it, and to Supabase's own sessions and refresh tokens.
  delete from auth.users where id = v_me;
end;
$$;

-- Data API endpoints ---------------------------------------------------------------------------------------------
-- All run as the caller, so what they read from tables goes through the policies.

create function public.save_profile(p_name text, p_username text, p_home_city text, p_visibility text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_constraint text;
begin
  insert into public.profiles (id, name, username, home_city, visibility)
  values ((select auth.uid()), p_name, p_username, p_home_city, p_visibility)
  on conflict (id) do update
  set name = excluded.name, username = excluded.username, home_city = excluded.home_city,
      visibility = excluded.visibility;
exception when unique_violation or check_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint in ('profiles_username_key', 'profiles_username_not_reserved') then
    raise exception 'username-taken';
  end if;
  raise;
end;
$$;

-- Logs a coffee, and adds its cafe when p_cafe_id is null, in one transaction. Saving the same id again keeps the
-- cafe and date and takes the newer details, so a draft edited after a lost reply is not thrown away.
-- unused_photo is a stored photo the coffee no longer points at. unranked says to offer comparisons, and is worked out
-- so that a retry after a lost reply gets the same answer.
create function public.add_coffee(
  p_id uuid,
  p_drink text,
  p_flavours text[],
  p_verdict text,
  p_note text,
  p_photo_path text,
  p_cafe_id uuid,
  p_place_ref text,
  p_cafe_name text,
  p_address text,
  p_lat float8,
  p_lng float8
)
returns table (cafe_id uuid, unused_photo text, unranked boolean)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := private.me();
  v_cafe uuid;
  v_key text;
  v_before text;
  v_saved public.coffees;
  v_unused text;
  v_recent uuid[];
  v_verdicts text[];
begin
  perform private.lock_lists(v_me);
  v_cafe := case
    when p_cafe_id is null then private.add_cafe(p_place_ref, p_cafe_name, p_address, p_lat, p_lng)
    else private.use_cafe(p_cafe_id)
  end;
  select c.place_key into strict v_key from public.cafes c where c.id = v_cafe;
  select r.verdict into v_before from public.rankings r where r.user_id = v_me and r.place_key = v_key;

  select * into v_saved from public.coffees k where k.id = p_id and k.user_id = v_me;
  if found then
    if not exists (select 1 from public.cafes c where c.id = v_saved.cafe_id and c.place_key = v_key) then
      raise exception 'coffee-elsewhere';
    end if;
    update public.coffees k
    set drink = p_drink, flavours = p_flavours, verdict = p_verdict, note = p_note, photo_path = p_photo_path
    where k.id = p_id;
    v_cafe := v_saved.cafe_id;
    v_unused := case when p_photo_path is null then v_saved.photo_path end;
  else
    insert into public.coffees (id, user_id, cafe_id, drink, flavours, verdict, note, photo_path)
    values (p_id, v_me, v_cafe, p_drink, p_flavours, p_verdict, p_note, p_photo_path);
  end if;
  perform private.remove_want(v_cafe);

  select array_agg(k.id order by k.had_at desc, k.id desc), array_agg(k.verdict order by k.had_at desc, k.id desc)
  into v_recent, v_verdicts
  from public.coffees k join public.cafes c on c.id = k.cafe_id
  where k.user_id = v_me and c.place_key = v_key;
  return query select v_cafe, v_unused,
    v_verdicts[1] is distinct from v_before
    or (v_recent[1] = p_id and v_verdicts[2] is distinct from v_verdicts[1]);
end;
$$;

-- These two run as the caller even though they sit in private, so the policies decide what they return.
create function private.table_coffees(p_users uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(k) order by k.had_at desc, k.id desc), '[]')
  from public.coffees k where k.user_id = any (p_users);
$$;

-- Renumbered, because a place someone added by hand is left out when they have not approved me.
create function private.table_rankings(p_users uuid[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(ranked) order by ranked.user_id, ranked.verdict, ranked.position), '[]')
  from (
    select r.user_id, r.cafe_id, r.verdict,
      row_number() over (partition by r.user_id, r.verdict order by r.position) - 1 as position
    from public.rankings r where r.user_id = any (p_users)
  ) as ranked;
$$;

-- Everything the app shows at the start, read in one go so that the parts agree with each other. "me" is null before a
-- name is chosen.
create function public.load()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with said as (
    select * from public.comments c
    where c.owner_id = any (array(select private.circle())) and c.coffee_id in (select k.id from public.coffees k)
  )
  select jsonb_build_object(
    'me', (select c.card from private.cards(array[(select auth.uid())]) c),
    'people', private.connections(),
    'open', private.open_follow_content(),
    'cafes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'place_ref', c.place_ref, 'name', c.name, 'address', c.address, 'lat', c.lat, 'lng', c.lng
      )), '[]')
      from public.cafes c
    ),
    'coffees', private.table_coffees(array(select private.circle())),
    'rankings', private.table_rankings(array(select private.circle())),
    'wants', (
      select coalesce(jsonb_agg(
        jsonb_build_object('cafe_id', w.cafe_id, 'added_at', w.added_at) order by w.added_at desc, w.cafe_id
      ), '[]')
      from public.wants w join public.cafes c on c.id = w.cafe_id
    ),
    'likes', (
      select coalesce(jsonb_agg(jsonb_build_object('coffee_id', l.coffee_id, 'user_id', l.user_id)), '[]')
      from public.likes l
    ),
    'comments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'coffee_id', c.coffee_id, 'author', a.card, 'text', c.text, 'created_at', c.created_at
      ) order by c.created_at, c.id), '[]')
      from said c join private.cards(array(select s.user_id from said s)) a on a.id = c.user_id
    )
  );
$$;

create function public.load_profile(p_username text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_page jsonb := private.find_profile(p_username);
  v_person uuid := (v_page -> 'profile' ->> 'id')::uuid;
begin
  if v_page ->> 'access' = 'full' then
    v_page := v_page || jsonb_build_object('content', jsonb_build_object(
      'coffees', private.table_coffees(array[v_person]),
      'rankings', private.table_rankings(array[v_person]),
      'cafes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'place_ref', c.place_ref, 'name', c.name, 'address', c.address, 'lat', c.lat, 'lng', c.lng
        )), '[]')
        from public.cafes c
        where c.id in (select k.cafe_id from public.coffees k where k.user_id = v_person)
      )
    ));
  end if;
  return v_page;
end;
$$;

-- Counts what I am shown of each person. People who have been nowhere yet are listed too.
create function public.following_leaderboard()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with counted as (
    select u.id, count(distinct c.place_key) as cafes
    from private.circle() as u (id)
    left join public.coffees k on k.user_id = u.id
    left join public.cafes c on c.id = k.cafe_id
    group by u.id
    union all
    select o.user_id, o.cafes from private.open_follow_counts() o
  )
  select coalesce(jsonb_agg(jsonb_build_object('profile', placed.card, 'cafes', placed.cafes, 'place', placed.place)
    order by placed.place, placed.card ->> 'name' collate "C", placed.id), '[]')
  from (
    select n.id, n.cafes, a.card, rank() over (order by n.cafes desc) as place
    from counted n join private.cards(array(select n2.id from counted n2)) a on a.id = n.id
  ) as placed;
$$;

-- All of mine, for an export, even on coffees I can no longer see.
create function public.my_comments()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('text', c.text, 'created_at', c.created_at) order by c.created_at, c.id), '[]'
  )
  from public.comments c where c.user_id = (select auth.uid());
$$;

create function public.city_leaderboard()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.city_leaderboard(); $$;

create function public.search_people(p_query text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.search_people(p_query); $$;

create function public.rank_cafe(p_cafe uuid, p_position integer)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.rank_cafe(p_cafe, p_position); $$;

create function public.set_want(
  p_cafe_id uuid, p_place_ref text, p_cafe_name text, p_address text, p_lat float8, p_lng float8, p_wanted boolean
)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.set_want(p_cafe_id, p_place_ref, p_cafe_name, p_address, p_lat, p_lng, p_wanted); $$;

create function public.set_like(p_coffee uuid, p_liked boolean)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.set_like(p_coffee, p_liked); $$;

create function public.add_comment(p_id uuid, p_coffee uuid, p_text text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.add_comment(p_id, p_coffee, p_text); $$;

create function public.delete_comment(p_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.delete_comment(p_id); $$;

create function public.report(p_kind text, p_target uuid, p_reason text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.report(p_kind, p_target, p_reason); $$;

create function public.follow(p_person uuid)
returns text
language sql
security invoker
set search_path = ''
as $$ select private.follow(p_person); $$;

create function public.unfollow(p_person uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.unfollow(p_person); $$;

create function public.answer_request(p_person uuid, p_accept boolean)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.answer_request(p_person, p_accept); $$;

create function public.remove_follower(p_person uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.remove_follower(p_person); $$;

create function public.block(p_person uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.block(p_person); $$;

create function public.unblock(p_person uuid)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.unblock(p_person); $$;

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

create function public.delete_account()
returns void
language sql
security invoker
set search_path = ''
as $$ select private.delete_account(); $$;

-- New functions can be run by everyone unless told otherwise. In private, only what a policy or a function above calls
-- as the caller is granted. The rest is used from inside those.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.circle(),
  private.hidden_people(),
  private.visible_cafe_ids(),
  private.is_public_photo(text),
  private.me(),
  private.cards(uuid[]),
  private.lock_lists(uuid),
  private.rank_cafe(uuid, integer),
  private.add_cafe(text, text, text, float8, float8),
  private.use_cafe(uuid),
  private.remove_want(uuid),
  private.set_want(uuid, text, text, text, float8, float8, boolean),
  private.set_like(uuid, boolean),
  private.add_comment(uuid, uuid, text),
  private.delete_comment(uuid),
  private.report(text, uuid, text),
  private.follow(uuid),
  private.unfollow(uuid),
  private.answer_request(uuid, boolean),
  private.remove_follower(uuid),
  private.block(uuid),
  private.unblock(uuid),
  private.connections(),
  private.create_invite(),
  private.preview_invite(text),
  private.accept_invite(text),
  private.open_follow_content(),
  private.open_follow_counts(),
  private.find_profile(text),
  private.search_people(text),
  private.city_leaderboard(),
  private.table_coffees(uuid[]),
  private.table_rankings(uuid[]),
  private.delete_account()
to authenticated;

revoke all on function
  public.save_profile(text, text, text, text),
  public.add_coffee(uuid, text, text[], text, text, text, uuid, text, text, text, float8, float8),
  public.load(),
  public.load_profile(text),
  public.following_leaderboard(),
  public.city_leaderboard(),
  public.my_comments(),
  public.search_people(text),
  public.rank_cafe(uuid, integer),
  public.set_want(uuid, text, text, text, float8, float8, boolean),
  public.set_like(uuid, boolean),
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid),
  public.report(text, uuid, text),
  public.follow(uuid),
  public.unfollow(uuid),
  public.answer_request(uuid, boolean),
  public.remove_follower(uuid),
  public.block(uuid),
  public.unblock(uuid),
  public.create_invite(),
  public.preview_invite(text),
  public.accept_invite(text),
  public.delete_account()
from public, anon, authenticated;
grant execute on function
  public.save_profile(text, text, text, text),
  public.add_coffee(uuid, text, text[], text, text, text, uuid, text, text, text, float8, float8),
  public.load(),
  public.load_profile(text),
  public.following_leaderboard(),
  public.city_leaderboard(),
  public.my_comments(),
  public.search_people(text),
  public.rank_cafe(uuid, integer),
  public.set_want(uuid, text, text, text, float8, float8, boolean),
  public.set_like(uuid, boolean),
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid),
  public.report(text, uuid, text),
  public.follow(uuid),
  public.unfollow(uuid),
  public.answer_request(uuid, boolean),
  public.remove_follower(uuid),
  public.block(uuid),
  public.unblock(uuid),
  public.create_invite(),
  public.preview_invite(text),
  public.accept_invite(text),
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
-- Links only. Listing files or asking for their details would show when each one was uploaded.
create policy "Make links to photos in the public view" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'coffee-photos'
    and storage.allow_any_operation(array['storage.object.sign', 'storage.object.sign_many'])
    and private.is_public_photo(name)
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
