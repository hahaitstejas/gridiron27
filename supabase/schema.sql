-- Gridiron 27 online (UPDATE 6.0): accounts, cloud saves, community files.
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Safe to run again.

-- Profiles: one per account, the public username.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
alter table public.profiles enable row level security;
drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);

-- A new login gets its profile from the username it signed up with.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username) values (new.id, new.raw_user_meta_data->>'username');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Cloud saves: the list (the save itself is a file in the private "saves" bucket, <user id>/<slot>.json).
create table if not exists public.cloud_saves (
  user_id uuid not null references auth.users on delete cascade,
  slot text not null,
  name text not null default '',
  size integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot)
);
alter table public.cloud_saves enable row level security;
drop policy if exists "own saves" on public.cloud_saves;
create policy "own saves" on public.cloud_saves for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Community files: the list (files live in the public "community" bucket, <user id>/<name>.json).
create table if not exists public.community_files (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles on delete cascade,
  username text not null,
  title text not null check (char_length(title) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  kind text not null default 'league' check (kind in ('league', 'playbook')),
  path text not null,
  size integer not null default 0,
  downloads integer not null default 0,
  likes integer not null default 0,
  reports integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists community_files_new on public.community_files (created_at desc);
alter table public.community_files enable row level security;
drop policy if exists "files are public" on public.community_files;
create policy "files are public" on public.community_files for select using (not hidden or auth.uid() = user_id);
drop policy if exists "upload own" on public.community_files;
create policy "upload own" on public.community_files for insert with check (
  auth.uid() = user_id and username = (select username from public.profiles where id = auth.uid())
  and downloads = 0 and likes = 0 and reports = 0 and hidden = false);
drop policy if exists "delete own" on public.community_files;
create policy "delete own" on public.community_files for delete using (auth.uid() = user_id);

-- Likes: one per player per file; the count on the file follows.
create table if not exists public.community_likes (
  file_id bigint not null references public.community_files on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (file_id, user_id)
);
alter table public.community_likes enable row level security;
drop policy if exists "likes are public" on public.community_likes;
create policy "likes are public" on public.community_likes for select using (true);
drop policy if exists "like as yourself" on public.community_likes;
create policy "like as yourself" on public.community_likes for insert with check (auth.uid() = user_id);
drop policy if exists "unlike your own" on public.community_likes;
create policy "unlike your own" on public.community_likes for delete using (auth.uid() = user_id);

create or replace function public.likes_count() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.community_files set likes = likes + 1 where id = new.file_id;
  else update public.community_files set likes = greatest(0, likes - 1) where id = old.file_id; end if;
  return null;
end $$;
drop trigger if exists likes_count on public.community_likes;
create trigger likes_count after insert or delete on public.community_likes for each row execute function public.likes_count();

-- Downloads count (anyone, best effort) and reports (signed in, once each; 5 reports hide a file).
create table if not exists public.community_reports (
  file_id bigint not null references public.community_files on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (file_id, user_id)
);
alter table public.community_reports enable row level security;

create or replace function public.count_download(fid bigint) returns void language sql security definer set search_path = public as $$
  update public.community_files set downloads = downloads + 1 where id = fid;
$$;
create or replace function public.report_file(fid bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into public.community_reports (file_id, user_id) values (fid, auth.uid()) on conflict do nothing;
  update public.community_files f set reports = (select count(*) from public.community_reports r where r.file_id = fid),
    hidden = (select count(*) from public.community_reports r where r.file_id = fid) >= 5 where f.id = fid;
end $$;
grant execute on function public.count_download(bigint) to anon, authenticated;
grant execute on function public.report_file(bigint) to authenticated;

-- Storage buckets: private saves, public community files (10 MB each).
insert into storage.buckets (id, name, public, file_size_limit) values ('saves', 'saves', false, 20971520)
  on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public, file_size_limit) values ('community', 'community', true, 10485760)
  on conflict (id) do update set public = true;

drop policy if exists "own save files" on storage.objects;
create policy "own save files" on storage.objects for all to authenticated
  using (bucket_id = 'saves' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'saves' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "read community files" on storage.objects;
create policy "read community files" on storage.objects for select using (bucket_id = 'community');
drop policy if exists "upload own community files" on storage.objects;
create policy "upload own community files" on storage.objects for insert to authenticated
  with check (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own community files" on storage.objects;
create policy "delete own community files" on storage.objects for delete to authenticated
  using (bucket_id = 'community' and (storage.foldername(name))[1] = auth.uid()::text);
