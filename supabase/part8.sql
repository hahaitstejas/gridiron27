-- Gridiron 27, part 8: one sender can no longer use up the report and feedback limits for everyone.
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again. Run after part7.sql.

-- Who sent something in the last hour, as a scrambled address. No policies: only the trigger below touches it.
create table if not exists public.report_hits (src text not null, at timestamptz not null default now());
create index if not exists report_hits_src on public.report_hits (src);
alter table public.report_hits enable row level security;
revoke all on public.report_hits from anon, authenticated;

create or replace function public.row_limits() returns trigger language plpgsql security definer set search_path = public as $$
declare h json := nullif(current_setting('request.headers', true), '')::json; who text; n bigint;
begin
  if tg_table_name = 'online_leagues' then
    if (select count(*) from online_leagues where owner = new.owner) >= 20 then raise exception 'You have 20 leagues already: delete one first.'; end if;
    return new;
  end if;
  new.created_at := now(); -- a sender's own date would slip past the hourly count
  who := md5(coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', 'none'));
  delete from report_hits where at < now() - interval '1 hour';
  execute format('select count(*) from %I where created_at > now() - interval ''1 hour''', tg_table_name) into n;
  if (select count(*) from report_hits where src = who) >= 30 or n >= 300 then
    raise exception 'Too many reports right now. Try again later.';
  end if;
  insert into report_hits (src) values (who);
  return new;
end $$;

-- Same for the daily challenge limit from part 7.
create or replace function public.challenge_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  if (select count(*) from challenges where from_user = new.from_user and created_at > now() - interval '1 day') >= 200 then
    raise exception 'Too many challenges today. Try again tomorrow.';
  end if;
  return new;
end $$;
