-- Gridiron 27: Quick Match (a game against a random player).
-- Supabase -> SQL Editor -> New query -> paste all -> Run. Safe to run again. Run after part6.sql.

-- Who is looking right now. No policies: only the two functions below touch it.
create table if not exists public.quick_queue (
  user_id uuid primary key references public.profiles on delete cascade,
  version text not null,
  seen timestamptz not null default now(),
  match jsonb
);
alter table public.quick_queue enable row level security;
revoke all on public.quick_queue from anon, authenticated;

-- The game calls this every 2 seconds while it searches. Null = nobody yet; else the game room.
-- A match is a normal challenge row (so part 6 lets both into its room), made here because strangers are not friends.
create or replace function public.quick_match(v text) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  mine jsonb; them uuid; c public.challenges; seed int;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  perform pg_advisory_xact_lock(hashtext('g27-quick')); -- one pairing at a time
  delete from quick_queue where seen < now() - interval '10 seconds';
  select q.match into mine from quick_queue q where q.user_id = me;
  if mine is not null then delete from quick_queue where user_id = me; return mine; end if;
  select q.user_id into them from quick_queue q
    where q.user_id <> me and q.match is null and q.version = v and q.seen > now() - interval '6 seconds' order by q.seen limit 1;
  if them is null then
    insert into quick_queue (user_id, version) values (me, left(v, 64))
      on conflict (user_id) do update set version = excluded.version, seen = now();
    return null;
  end if;
  delete from quick_queue where user_id = me;
  seed := floor(random() * 1000000000);
  insert into challenges (from_user, to_user, status) values (me, them, 'accepted') returning * into c;
  update quick_queue set match = jsonb_build_object('id', c.id, 'room', c.room, 'seed', seed, 'host', false,
    'other', (select username from profiles where id = me)) where user_id = them;
  return jsonb_build_object('id', c.id, 'room', c.room, 'seed', seed, 'host', true,
    'other', (select username from profiles where id = them));
end $$;

create or replace function public.quick_cancel() returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('g27-quick'));
  update challenges set status = 'cancelled' where id = (select (match ->> 'id')::bigint from quick_queue where user_id = auth.uid());
  delete from quick_queue where user_id = auth.uid();
end $$;

revoke execute on function public.quick_match(text), public.quick_cancel() from public, anon;
grant execute on function public.quick_match(text), public.quick_cancel() to authenticated;
