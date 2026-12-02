-- Gridiron 27 online, part 3: automatic bug reports, player feedback, drill / scenario leaderboards.
-- Run AFTER schema.sql (and friends.sql). Paste into Supabase → SQL Editor → New query → Run. Safe to run again.
-- Bug reports and feedback are write-only for players: only you read them (Table Editor in the dashboard).

-- Bug reports: the game sends one when it hits an error (anyone, signed in or not).
create table if not exists public.error_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid() references auth.users on delete set null,
  version text check (char_length(version) <= 40),
  build text check (char_length(build) <= 20),          -- dev / web / itch / app / offline
  screen text check (char_length(screen) <= 60),        -- menu, game, franchise ...
  message text not null check (char_length(message) <= 1000),
  stack text check (char_length(stack) <= 6000),
  context jsonb check (pg_column_size(context) <= 8000), -- small snapshot: quarter, state, play
  agent text check (char_length(agent) <= 300),
  count integer not null default 1 check (count between 1 and 1000)
);
alter table public.error_reports enable row level security;
drop policy if exists "anyone can report" on public.error_reports;
create policy "anyone can report" on public.error_reports for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

-- Feedback: the "Send feedback" box (pause menu / Settings).
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid() references auth.users on delete set null,
  username text check (char_length(username) <= 20),
  kind text not null default 'idea' check (kind in ('bug', 'idea', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  version text check (char_length(version) <= 40),
  build text check (char_length(build) <= 20),
  context jsonb check (pg_column_size(context) <= 8000)
);
alter table public.feedback enable row level security;
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

-- Leaderboards: each player's best score per skills drill / scenario. Everyone can read them; scores only come in
-- through submit_score, which keeps the best one and takes the username from the profile.
create table if not exists public.scores (
  user_id uuid not null references public.profiles on delete cascade,
  username text not null,
  kind text not null check (kind in ('drill', 'scenario')),
  item text not null check (char_length(item) <= 40),
  score numeric not null,
  detail jsonb check (pg_column_size(detail) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, item)
);
create index if not exists scores_board on public.scores (kind, item, score desc);
alter table public.scores enable row level security;
drop policy if exists "scores are public" on public.scores;
create policy "scores are public" on public.scores for select using (true);

create or replace function public.submit_score(p_kind text, p_item text, p_score numeric, p_detail jsonb default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare uname text; best numeric;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_score is null or p_score < -100000 or p_score > 100000 then raise exception 'bad score'; end if;
  select username into uname from public.profiles where id = auth.uid();
  insert into public.scores (user_id, username, kind, item, score, detail)
    values (auth.uid(), uname, p_kind, p_item, p_score, p_detail)
    on conflict (user_id, kind, item) do update
      set score = greatest(public.scores.score, excluded.score),
          detail = case when excluded.score > public.scores.score then excluded.detail else public.scores.detail end,
          username = excluded.username,
          updated_at = case when excluded.score > public.scores.score then now() else public.scores.updated_at end;
  select score into best from public.scores where user_id = auth.uid() and kind = p_kind and item = p_item;
  return best;
end $$;
revoke all on function public.submit_score(text, text, numeric, jsonb) from public, anon;
grant execute on function public.submit_score(text, text, numeric, jsonb) to authenticated;
