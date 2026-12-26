-- Gridiron 27: Play by Link (send a friend a link, they tap it, you play; no account).
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again. Stores nothing.
-- It lets anyone who knows a link's random 32-letter code use that one live channel, signed in or not.
-- To switch it off again: drop policy "g27 link listen" on realtime.messages; drop policy "g27 link send" on realtime.messages;
drop policy if exists "g27 link listen" on realtime.messages;
create policy "g27 link listen" on realtime.messages for select to anon, authenticated using (realtime.topic() ~ '^g27-link-[0-9a-f]{32}$');
drop policy if exists "g27 link send" on realtime.messages;
create policy "g27 link send" on realtime.messages for insert to anon, authenticated with check (realtime.topic() ~ '^g27-link-[0-9a-f]{32}$');
