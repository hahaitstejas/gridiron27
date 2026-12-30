-- Gridiron 27, part 7: limits, so one account cannot fill the free plan and switch online play off for everyone.
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again. Nothing already saved is changed or removed.
-- Run after part6.sql.

-- Sizes. "not valid" = new writes are checked, old rows are left alone.
alter table public.league_moves drop constraint if exists league_moves_limits;
alter table public.league_moves add constraint league_moves_limits check (kind in ('draft', 'depth', 'office') and pg_column_size(data) <= 500000) not valid;
alter table public.challenges drop constraint if exists challenges_limits;
alter table public.challenges add constraint challenges_limits check (pg_column_size(settings) <= 3000000) not valid;
alter table public.online_leagues drop constraint if exists online_leagues_status_limit;
alter table public.online_leagues add constraint online_leagues_status_limit check (char_length(status) <= 200) not valid;
alter table public.cloud_saves drop constraint if exists cloud_saves_limits;
alter table public.cloud_saves add constraint cloud_saves_limits check (char_length(slot) <= 60 and char_length(name) <= 100) not valid;

-- Rows per player. The game saves with "insert or update", so writing over a row you already have is never refused.
create or replace function public.score_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from scores where user_id = new.user_id) >= 100
     and not exists (select 1 from scores where user_id = new.user_id and kind = new.kind and item = new.item) then
    raise exception 'Too many leaderboard entries.';
  end if;
  return new;
end $$;
drop trigger if exists limit_scores on public.scores;
create trigger limit_scores before insert on public.scores for each row execute function public.score_limit();

create or replace function public.save_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from cloud_saves where user_id = new.user_id) >= 100
     and not exists (select 1 from cloud_saves where user_id = new.user_id and slot = new.slot) then
    raise exception 'Too many cloud saves: delete one first.';
  end if;
  return new;
end $$;
drop trigger if exists limit_saves on public.cloud_saves;
create trigger limit_saves before insert on public.cloud_saves for each row execute function public.save_limit();

create or replace function public.challenge_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from challenges where from_user = new.from_user and created_at > now() - interval '1 day') >= 200 then
    raise exception 'Too many challenges today. Try again tomorrow.';
  end if;
  return new;
end $$;
drop trigger if exists limit_challenges on public.challenges;
create trigger limit_challenges before insert on public.challenges for each row execute function public.challenge_limit();

-- A league folder holds one file, so the 20-leagues limit also limits the space.
drop policy if exists "one league file" on storage.objects;
create policy "one league file" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'leagues' or name ~ '^[0-9a-f-]{36}/league\.json$');
drop policy if exists "one league file, renamed" on storage.objects;
create policy "one league file, renamed" on storage.objects as restrictive for update to authenticated
  using (true) with check (bucket_id <> 'leagues' or name ~ '^[0-9a-f-]{36}/league\.json$');
