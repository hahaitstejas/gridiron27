-- Gridiron 27, part 6: game rooms for players and their friends, and "Delete Account".
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again. Saves, files and leagues stay as they are.

-- A room id is always made by the server.
create or replace function public.new_room() returns trigger language plpgsql as $$
begin
  new.room := replace(gen_random_uuid()::text, '-', '');
  return new;
end $$;
drop trigger if exists challenge_room on public.challenges;
create trigger challenge_room before insert on public.challenges for each row execute function public.new_room();

-- Who may use which live channel. Signed-out visitors: none.
create or replace function public.can_join(topic text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when topic = 'g27-online' then true
    when topic ~ '^g27-league-[0-9a-f-]{36}$' then public.league_role(substr(topic, 12)::uuid) is not null
    else exists (
      select 1 from public.challenges c where topic = 'g27-room-' || c.room and (
        auth.uid() in (c.from_user, c.to_user) or exists (
          select 1 from public.friendships f where f.status = 'accepted' and (
            (f.requester = auth.uid() and f.addressee in (c.from_user, c.to_user)) or
            (f.addressee = auth.uid() and f.requester in (c.from_user, c.to_user))))))
  end
$$;
revoke execute on function public.can_join(text) from public, anon;
grant execute on function public.can_join(text) to authenticated;

drop policy if exists "g27 listen" on realtime.messages;
create policy "g27 listen" on realtime.messages for select to authenticated using (public.can_join(realtime.topic()));
drop policy if exists "g27 send" on realtime.messages;
create policy "g27 send" on realtime.messages for insert to authenticated with check (public.can_join(realtime.topic()));

-- The game looks for this to know part 6 has run.
create or replace function public.private_rooms() returns boolean language sql stable as $$ select true $$;
revoke execute on function public.private_rooms() from public, anon;
grant execute on function public.private_rooms() to authenticated;

-- A player deletes their own account. Everything tied to it goes with it (the game removes their files first).
create or replace function public.delete_account() returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  delete from public.feedback where user_id = auth.uid();
  delete from public.error_reports where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- Fix: making a new online league was refused (the owner couldn't see the row in the same step).
drop policy if exists "see my leagues" on public.online_leagues;
create policy "see my leagues" on public.online_leagues for select using (owner = auth.uid() or public.league_role(id) is not null);

-- Public file sharing off (for now). Nothing is deleted: the files and rows stay, players just can't reach them.
-- Running schema.sql again would open it back up.
update storage.buckets set public = false where id = 'community';
drop policy if exists "read community files" on storage.objects;
create policy "read community files" on storage.objects for select to authenticated
  using (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text); -- so Delete Account can clear your own
drop policy if exists "upload own community files" on storage.objects;
revoke all on public.community_files, public.community_likes, public.community_reports from anon, authenticated;
revoke execute on function public.count_download(bigint), public.report_file(bigint) from public, anon, authenticated;
