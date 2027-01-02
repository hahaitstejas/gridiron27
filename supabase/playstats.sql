-- Gridiron 27: anonymous play counts. Run once in Supabase: SQL Editor, New query, paste all of this, Run.
-- Read the results in Table Editor: play_days (one line a day for phone and computer and each mode).
-- One row per page load: how far it got and how many seconds it played. No name, account or address.
create table if not exists public.play_visits (
  id uuid primary key,
  created_at timestamptz not null default now(),
  device text not null check (device in ('phone', 'computer')),
  mode text not null check (char_length(mode) <= 20),
  step smallint not null check (step between 0 and 4),
  seconds int not null check (seconds between 0 and 21600)
);
create index if not exists play_visits_created on public.play_visits (created_at);
-- Which bio link brought them (site/visits.js): the app's name only. Empty for everyone else.
alter table public.play_visits add column if not exists source text check (source in ('ig', 'tt', 'yt'));
alter table public.play_visits enable row level security; -- no policies: players can neither read nor write it directly
revoke all on public.play_visits from anon, authenticated;

-- The only way in. It can add a visit or move it forward, never read or take back.
drop function if exists public.play_ping(uuid, text, text, int, int); -- two versions would make old pages' calls ambiguous
create or replace function public.play_ping(p_id uuid, p_device text, p_mode text, p_step int, p_seconds int, p_from text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from play_visits where id = p_id)
     and (select count(*) from play_visits where created_at > now() - interval '1 hour') >= 3000 then return; end if;
  insert into play_visits (id, device, mode, step, seconds, source)
    values (p_id, p_device, p_mode, p_step, least(greatest(p_seconds, 0), 21600), case when p_from in ('ig', 'tt', 'yt') then p_from end)
  on conflict (id) do update set mode = excluded.mode,
    step = greatest(play_visits.step, excluded.step), seconds = greatest(play_visits.seconds, excluded.seconds);
end $$;
grant execute on function public.play_ping(uuid, text, text, int, int, text) to anon, authenticated;

create or replace view public.play_days with (security_invoker = true) as
select (created_at at time zone 'America/Chicago')::date as day, device, mode,
  count(*) as opened,
  count(*) filter (where step >= 1) as started_a_game,
  count(*) filter (where step >= 2) as ran_a_play,
  count(*) filter (where step >= 3) as finished_a_drive,
  count(*) filter (where step >= 4) as finished_a_game,
  count(*) filter (where seconds >= 300) as played_5_min,
  round((percentile_cont(0.5) within group (order by seconds) filter (where step >= 1) / 60)::numeric, 1) as typical_minutes,
  round(sum(seconds) / 60.0) as total_minutes,
  source
from public.play_visits
group by 1, 2, 3, source
order by 1 desc, 2, 3;
revoke all on public.play_days from anon, authenticated;

-- Make the new function visible to the game right away.
notify pgrst, 'reload schema';
