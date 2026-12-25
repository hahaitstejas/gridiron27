-- Gridiron 27 safety fixes. Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again.
-- Saves, files and leagues stay as they are.

-- 1. Friends, challenges, league seats: players may only change the fields the game changes.
revoke update on public.friendships, public.challenges, public.league_members from anon, authenticated;
grant update (status) on public.friendships, public.challenges to authenticated;
grant update (team, status, username) on public.league_members to authenticated;
drop policy if exists "update own moves" on public.league_moves;
create policy "update own moves" on public.league_moves for update using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.league_role(league_id) in ('owner', 'member'));

-- 2. A name shown next to something is always the real account name.
create or replace function public.own_username() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.username := (select username from public.profiles where id = new.user_id);
  return new;
end $$;
drop trigger if exists member_name on public.league_members;
create trigger member_name before insert or update on public.league_members for each row execute function public.own_username();
drop trigger if exists feedback_name on public.feedback;
create trigger feedback_name before insert on public.feedback for each row execute function public.own_username();

-- 3. A community file can only point at its uploader's own folder.
drop policy if exists "upload own" on public.community_files;
create policy "upload own" on public.community_files for insert with check (
  auth.uid() = user_id and username = (select username from public.profiles where id = auth.uid())
  and downloads = 0 and likes = 0 and reports = 0 and hidden = false
  and starts_with(path, auth.uid()::text || '/') and position('..' in path) = 0);

-- 4. Visitors who are not signed in no longer see when a player was last online.
revoke select on public.profiles from anon;
grant select (id, username, created_at) on public.profiles to anon;

-- 5. Limits, so one person cannot fill the free plan.
create or replace function public.files_in_folder(b text) returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from storage.objects where bucket_id = b and name like auth.uid()::text || '/%'
$$;
drop policy if exists "upload limit" on storage.objects;
create policy "upload limit" on storage.objects as restrictive for insert to authenticated with check (
  case bucket_id when 'community' then public.files_in_folder('community') < 150
                 when 'saves' then public.files_in_folder('saves') < 60 else true end);
update storage.buckets set allowed_mime_types = array['application/json'] where id in ('saves', 'community', 'leagues');

create or replace function public.row_limits() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'online_leagues' then
    if (select count(*) from online_leagues where owner = new.owner) >= 20 then raise exception 'You have 20 leagues already: delete one first.'; end if;
  elsif (select count(*) from error_reports where created_at > now() - interval '1 hour')
      + (select count(*) from feedback where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Too many reports right now. Try again later.';
  end if;
  return new;
end $$;
drop trigger if exists limit_leagues on public.online_leagues;
create trigger limit_leagues before insert on public.online_leagues for each row execute function public.row_limits();
drop trigger if exists limit_reports on public.error_reports;
create trigger limit_reports before insert on public.error_reports for each row execute function public.row_limits();
drop trigger if exists limit_feedback on public.feedback;
create trigger limit_feedback before insert on public.feedback for each row execute function public.row_limits();
