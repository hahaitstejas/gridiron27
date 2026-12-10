-- Gridiron 27 online, part 4 (Dec 2026): Community Files can also hold draft classes.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.
alter table public.community_files drop constraint if exists community_files_kind_check;
alter table public.community_files add constraint community_files_kind_check check (kind in ('league', 'playbook', 'look', 'draft'));
