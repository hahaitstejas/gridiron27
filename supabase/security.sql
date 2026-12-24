-- Gridiron 27 online, part 5 (Dec 24 2026): the server checks league results, and a lost password can be reset with a recovery code.
-- Run AFTER leagues.sql. Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.
create extension if not exists pgcrypto with schema extensions;

-- ---- League results ----
-- Both computers send the score. The first report waits for the second: the same score confirms it, another score marks it disputed (it doesn't count,
-- and the next report after a replay starts over). Only the two players in the game can report it.
alter table public.league_results add column if not exists confirmed boolean not null default false;
alter table public.league_results add column if not exists disputed boolean not null default false;

create or replace function public.good_league_result(lid uuid, k text, r jsonb) returns boolean language plpgsql stable security definer set search_path = public as $$
declare m text[] := regexp_match(k, '^[0-9]{4}-[wp][0-9]{1,2}-([0-9]{1,2})-([0-9]{1,2})$'); s jsonb := r -> 'score';
begin
  if m is null or jsonb_typeof(s) is distinct from 'array' or jsonb_array_length(s) <> 2 or octet_length(r::text) > 400000 then return false; end if;
  if (s ->> 0) !~ '^[0-9]{1,3}$' or (s ->> 1) !~ '^[0-9]{1,3}$' or (s ->> 0)::int > 199 or (s ->> 1)::int > 199 then return false; end if;
  return exists (select 1 from league_members where league_id = lid and user_id = auth.uid() and status = 'joined' and team in (m[1]::int, m[2]::int));
end $$;

create or replace function public.post_league_result(lid uuid, k text, r jsonb) returns text language plpgsql security definer set search_path = public as $$
declare old league_results;
begin
  if not good_league_result(lid, k, r) then raise exception 'That result is not for a game you play in this league.'; end if;
  insert into league_results (league_id, game_key, result, reported_by) values (lid, k, r, auth.uid()) on conflict do nothing;
  if found then return 'posted'; end if;
  select * into old from league_results where league_id = lid and game_key = k for update;
  if old.disputed then
    update league_results set result = r, reported_by = auth.uid(), disputed = false, confirmed = false, created_at = now() where league_id = lid and game_key = k;
    return 'posted';
  end if;
  if old.reported_by = auth.uid() or old.confirmed then return 'kept'; end if;
  if old.result -> 'score' = r -> 'score' then update league_results set confirmed = true where league_id = lid and game_key = k; return 'confirmed'; end if;
  update league_results set disputed = true where league_id = lid and game_key = k;
  return 'disputed';
end $$;
revoke execute on function public.post_league_result(uuid, text, jsonb), public.good_league_result(uuid, text, jsonb) from public, anon;
grant execute on function public.post_league_result(uuid, text, jsonb), public.good_league_result(uuid, text, jsonb) to authenticated;

-- Older copies of the game insert the row themselves: same rules.
drop policy if exists "members post results" on public.league_results;
create policy "members post results" on public.league_results for insert with check (
  reported_by = auth.uid() and not confirmed and not disputed and public.good_league_result(league_id, game_key, result));

-- ---- Lost passwords ----
-- Accounts have no email, so the way back in is a recovery code: 100 random bits shown once, only its hash is kept, and it works once.
create table if not exists public.recovery_codes (
  user_id uuid primary key references public.profiles on delete cascade,
  hash text not null,
  created_at timestamptz not null default now()
);
alter table public.recovery_codes enable row level security; -- no policies: only the two functions below touch it
revoke all on public.recovery_codes from anon, authenticated;

create or replace function public.new_recovery_code() returns text language plpgsql security definer set search_path = public, extensions as $$
declare raw text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  raw := upper(encode(gen_random_bytes(13), 'hex'));
  raw := left(raw, 25);
  insert into recovery_codes (user_id, hash) values (auth.uid(), encode(digest(raw, 'sha256'), 'hex'))
    on conflict (user_id) do update set hash = excluded.hash, created_at = now();
  return regexp_replace(raw, '(.{5})(?=.)', '\1-', 'g');
end $$;
revoke execute on function public.new_recovery_code() from public, anon;
grant execute on function public.new_recovery_code() to authenticated;

create or replace function public.reset_password(name text, code text, new_password text) returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  if length(coalesce(new_password, '')) < 6 or octet_length(new_password) > 72 then raise exception 'Passwords need 6 to 72 characters.'; end if;
  delete from recovery_codes c using profiles p
    where p.id = c.user_id and lower(p.username) = lower(name) and c.hash = encode(digest(upper(regexp_replace(coalesce(code, ''), '[^0-9A-Za-z]', '', 'g')), 'sha256'), 'hex')
    returning c.user_id into uid;
  if uid is null then perform pg_sleep(0.5); return false; end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf', 10)), updated_at = now() where id = uid;
  delete from auth.sessions where user_id = uid; -- signed out everywhere
  return true;
end $$;
revoke execute on function public.reset_password(text, text, text) from public;
grant execute on function public.reset_password(text, text, text) to anon, authenticated;
