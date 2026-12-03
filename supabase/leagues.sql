-- Gridiron 27 online, part 4 (UPDATE 7.0): online franchise with friends (one shared league, each friend runs a team).
-- Run AFTER schema.sql and friends.sql. Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
--
-- The league itself (teams, rosters, the franchise state) is one file in the private "leagues" bucket: <league id>/league.json.
-- Only the owner writes it (creating the league, advancing the week); members read it. Members post their friend games'
-- results and their own depth charts in the two small tables below; the owner folds them in when advancing.

create table if not exists public.online_leagues (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  version integer not null default 0,      -- bumped every time the owner uploads the league file
  status text not null default '',         -- what members see in the list, e.g. "2027 · Week 3 of 18"
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.league_members (
  league_id uuid not null references public.online_leagues on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  username text not null default '',
  team integer,                            -- the team index they run (null while invited)
  status text not null default 'invited' check (status in ('invited', 'joined')),
  created_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create unique index if not exists league_members_team on public.league_members (league_id, team) where team is not null;

create table if not exists public.league_results (
  league_id uuid not null references public.online_leagues on delete cascade,
  game_key text not null,                  -- "<year>-w<week>-<home>-<away>" (onlineLeague.js gameKey)
  result jsonb not null,                   -- { score, lines, injuries }: the same on both computers (lockstep)
  reported_by uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (league_id, game_key)
);

create table if not exists public.league_moves (
  league_id uuid not null references public.online_leagues on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null default 'depth',
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (league_id, user_id, kind)
);

-- My role in a league: 'owner' | 'member' | 'invited' | null. Security definer, so the policies below can use it
-- without the tables' own policies looking at each other forever.
create or replace function public.league_role(lid uuid) returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from online_leagues l where l.id = lid and l.owner = auth.uid()) then 'owner'
    when exists (select 1 from league_members m where m.league_id = lid and m.user_id = auth.uid() and m.status = 'joined') then 'member'
    when exists (select 1 from league_members m where m.league_id = lid and m.user_id = auth.uid()) then 'invited'
    else null end
$$;
grant execute on function public.league_role(uuid) to authenticated;

alter table public.online_leagues enable row level security;
drop policy if exists "see my leagues" on public.online_leagues;
create policy "see my leagues" on public.online_leagues for select using (public.league_role(id) is not null);
drop policy if exists "create a league" on public.online_leagues;
create policy "create a league" on public.online_leagues for insert with check (owner = auth.uid());
drop policy if exists "owner updates" on public.online_leagues;
create policy "owner updates" on public.online_leagues for update using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "owner deletes" on public.online_leagues;
create policy "owner deletes" on public.online_leagues for delete using (owner = auth.uid());

alter table public.league_members enable row level security;
drop policy if exists "see the members" on public.league_members;
create policy "see the members" on public.league_members for select using (public.league_role(league_id) is not null);
-- The owner adds people: friends get invited, the owner adds themselves already joined.
drop policy if exists "owner invites friends" on public.league_members;
create policy "owner invites friends" on public.league_members for insert with check (
  public.league_role(league_id) = 'owner' and (
    (user_id = auth.uid()) or (status = 'invited' and exists (
      select 1 from public.friendships f where f.status = 'accepted'
        and least(f.requester, f.addressee) = least(auth.uid(), user_id) and greatest(f.requester, f.addressee) = greatest(auth.uid(), user_id)))));
-- An invited player joins (and picks a team); the owner can change anyone's row.
drop policy if exists "join or manage" on public.league_members;
create policy "join or manage" on public.league_members for update
  using (user_id = auth.uid() or public.league_role(league_id) = 'owner')
  with check (user_id = auth.uid() or public.league_role(league_id) = 'owner');
drop policy if exists "leave or remove" on public.league_members;
create policy "leave or remove" on public.league_members for delete using (user_id = auth.uid() or public.league_role(league_id) = 'owner');

alter table public.league_results enable row level security;
drop policy if exists "members see results" on public.league_results;
create policy "members see results" on public.league_results for select using (public.league_role(league_id) in ('owner', 'member'));
drop policy if exists "members post results" on public.league_results;
create policy "members post results" on public.league_results for insert with check (
  reported_by = auth.uid() and public.league_role(league_id) in ('owner', 'member'));
drop policy if exists "owner clears results" on public.league_results;
create policy "owner clears results" on public.league_results for delete using (public.league_role(league_id) = 'owner');

alter table public.league_moves enable row level security;
drop policy if exists "members see moves" on public.league_moves;
create policy "members see moves" on public.league_moves for select using (public.league_role(league_id) in ('owner', 'member'));
drop policy if exists "own moves" on public.league_moves;
create policy "own moves" on public.league_moves for insert with check (user_id = auth.uid() and public.league_role(league_id) in ('owner', 'member'));
drop policy if exists "update own moves" on public.league_moves;
create policy "update own moves" on public.league_moves for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The league files: members read, the owner writes.
insert into storage.buckets (id, name, public, file_size_limit) values ('leagues', 'leagues', false, 52428800)
  on conflict (id) do update set public = false;
drop policy if exists "members read league files" on storage.objects;
create policy "members read league files" on storage.objects for select to authenticated
  using (bucket_id = 'leagues' and public.league_role(((storage.foldername(name))[1])::uuid) is not null);
drop policy if exists "owner writes league files" on storage.objects;
create policy "owner writes league files" on storage.objects for insert to authenticated
  with check (bucket_id = 'leagues' and public.league_role(((storage.foldername(name))[1])::uuid) = 'owner');
drop policy if exists "owner updates league files" on storage.objects;
create policy "owner updates league files" on storage.objects for update to authenticated
  using (bucket_id = 'leagues' and public.league_role(((storage.foldername(name))[1])::uuid) = 'owner');
drop policy if exists "owner deletes league files" on storage.objects;
create policy "owner deletes league files" on storage.objects for delete to authenticated
  using (bucket_id = 'leagues' and public.league_role(((storage.foldername(name))[1])::uuid) = 'owner');

-- League games: two members of the same league can challenge each other even if they aren't friends.
drop policy if exists "challenge a league mate" on public.challenges;
create policy "challenge a league mate" on public.challenges for insert with check (
  auth.uid() = from_user and status = 'pending' and exists (
    select 1 from public.league_members a join public.league_members b on a.league_id = b.league_id
    where a.user_id = from_user and b.user_id = to_user and a.status = 'joined' and b.status = 'joined'));

-- Live updates: a new week or a posted result shows up without refreshing.
do $$ begin
  begin alter publication supabase_realtime add table public.online_leagues; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.league_results; exception when duplicate_object then null; end;
end $$;
