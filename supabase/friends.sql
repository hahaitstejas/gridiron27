-- Gridiron 27 online, part 2 (UPDATE 6.0): friends, online status, challenges.
-- Run AFTER schema.sql. Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.

-- Last time each player was seen (shown as "online 5 min ago"); live "online now" comes from Realtime presence.
alter table public.profiles add column if not exists last_seen timestamptz;
-- Players may update only last_seen on their own profile (never the username).
revoke update on public.profiles from anon, authenticated;
grant update (last_seen) on public.profiles to authenticated;
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Friendships: one row per pair. The requester asks, the addressee accepts; either one can remove it.
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
alter table public.friendships enable row level security;
drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships for select using (auth.uid() in (requester, addressee));
drop policy if exists "send a request" on public.friendships;
create policy "send a request" on public.friendships for insert with check (auth.uid() = requester and status = 'pending');
drop policy if exists "accept a request" on public.friendships;
create policy "accept a request" on public.friendships for update using (auth.uid() = addressee) with check (auth.uid() = addressee and status = 'accepted');
drop policy if exists "remove a friend" on public.friendships;
create policy "remove a friend" on public.friendships for delete using (auth.uid() in (requester, addressee));

-- Challenges: an invite to an online game. Only friends can challenge each other.
create table if not exists public.challenges (
  id bigint generated always as identity primary key,
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled', 'done')),
  settings jsonb not null default '{}'::jsonb,
  room text not null default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index if not exists challenges_to on public.challenges (to_user, status);
alter table public.challenges enable row level security;
drop policy if exists "see own challenges" on public.challenges;
create policy "see own challenges" on public.challenges for select using (auth.uid() in (from_user, to_user));
drop policy if exists "challenge a friend" on public.challenges;
create policy "challenge a friend" on public.challenges for insert with check (
  auth.uid() = from_user and status = 'pending' and exists (
    select 1 from public.friendships f where f.status = 'accepted'
      and least(f.requester, f.addressee) = least(from_user, to_user) and greatest(f.requester, f.addressee) = greatest(from_user, to_user)));
drop policy if exists "answer or cancel" on public.challenges;
create policy "answer or cancel" on public.challenges for update using (auth.uid() in (from_user, to_user)) with check (auth.uid() in (from_user, to_user));
drop policy if exists "delete own challenges" on public.challenges;
create policy "delete own challenges" on public.challenges for delete using (auth.uid() in (from_user, to_user));

-- Live updates: friend requests and challenges show up without refreshing.
do $$ begin
  begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.challenges; exception when duplicate_object then null; end;
end $$;
