-- Harden RLS and move game actions into server-side functions.
--
-- Rules after this migration:
--   * Players see only their own missions while a game runs. Local-game hosts see
--     all of them, and everyone in a game sees all missions once it is completed.
--   * Callouts are filed through file_callout(), which checks the caller and the
--     limit. Only the target (or the host in a local game) can resolve one.
--   * Players join through join_game() (lobby only). Hosts invite others while the
--     game is in the lobby.
--   * start_game() checks the host and the status, and deals only to accepted players.
--   * Local games are created atomically by create_local_game().
--   * Games end on the server: complete_game_if_expired() plus a pg_cron sweep.
--   * Profile emails are no longer readable through the API.

-- ================================================================ helpers
create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.is_game_host(p_game_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.games g where g.id = p_game_id and g.host_id = (select auth.uid()));
$$;

create or replace function private.is_game_participant(p_game_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_participants gp where gp.game_id = p_game_id and gp.user_id = (select auth.uid()));
$$;

create or replace function private.is_participant_me(p_participant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_participants gp where gp.id = p_participant_id and gp.user_id = (select auth.uid()));
$$;

create or replace function private.game_is_local_hosted_by_me(p_game_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.games g where g.id = p_game_id and g.is_local and g.host_id = (select auth.uid()));
$$;

create or replace function private.game_status(p_game_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select g.status from public.games g where g.id = p_game_id;
$$;

grant execute on all functions in schema private to authenticated;

-- ================================================================ drop old policies
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public'
             and tablename in ('call_outs','friends','game_participants','games','mission_library','mission_packs','profiles','user_missions')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

drop policy if exists "Allow authenticated uploads" on storage.objects;
drop policy if exists "Storage-gamecovers 143w0k7_0" on storage.objects;
drop policy if exists "Allow individual delete" on storage.objects;
drop policy if exists "Users can upload avatars" on storage.objects;

-- ================================================================ data fixes
-- Let a player who has callouts against them still be removed or leave.
alter table public.call_outs drop constraint call_outs_caller_id_fkey;
alter table public.call_outs drop constraint call_outs_target_id_fkey;
alter table public.call_outs add constraint call_outs_caller_id_fkey foreign key (caller_id) references public.game_participants(id) on delete cascade;
alter table public.call_outs add constraint call_outs_target_id_fkey foreign key (target_id) references public.game_participants(id) on delete cascade;

-- Indexes for the foreign keys used by policies and lookups.
create index if not exists idx_game_participants_user_id on public.game_participants (user_id);
create index if not exists idx_user_missions_game_id on public.user_missions (game_id);
create index if not exists idx_user_missions_participant_id on public.user_missions (participant_id);
create index if not exists idx_user_missions_user_id on public.user_missions (user_id);
create index if not exists idx_user_missions_mission_id on public.user_missions (mission_id);
create index if not exists idx_call_outs_game_id on public.call_outs (game_id);
create index if not exists idx_call_outs_caller_id on public.call_outs (caller_id);
create index if not exists idx_call_outs_target_id on public.call_outs (target_id);
create index if not exists idx_friends_friend_id on public.friends (friend_id);

-- ================================================================ table privileges
-- The anon role needs nothing: every screen is behind sign-in.
revoke all on public.call_outs, public.friends, public.game_participants, public.games,
  public.mission_library, public.mission_packs, public.profiles, public.user_missions, public.scores
  from anon;

-- profiles: hide email; limit which columns users can change.
revoke select, insert, update on public.profiles from authenticated;
grant select (id, username, first_name, last_name, avatar_url, updated_at) on public.profiles to authenticated;
grant insert (id, username, first_name, last_name, avatar_url) on public.profiles to authenticated;
grant update (username, first_name, last_name, avatar_url, updated_at) on public.profiles to authenticated;

-- game_participants: players may only flip their own is_ready.
revoke update on public.game_participants from authenticated;
grant update (is_ready) on public.game_participants to authenticated;

-- user_missions: only completion state is editable; rows are created by functions.
revoke insert, update on public.user_missions from authenticated;
grant update (completed, status) on public.user_missions to authenticated;

-- call_outs: created by file_callout(); only resolution fields are editable.
revoke insert, update on public.call_outs from authenticated;
grant update (is_resolved, status) on public.call_outs to authenticated;

-- ================================================================ policies
-- profiles
create policy "profiles: signed-in users can read" on public.profiles
  for select to authenticated using (true);
create policy "profiles: users create their own" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles: users update their own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- mission packs / library
create policy "mission_packs: signed-in users can read" on public.mission_packs
  for select to authenticated using (true);
create policy "mission_library: signed-in users can read" on public.mission_library
  for select to authenticated using (true);

-- games
create policy "games: host and players can read" on public.games
  for select to authenticated
  using (host_id = (select auth.uid()) or private.is_game_participant(id));
create policy "games: users create games they host" on public.games
  for insert to authenticated with check (host_id = (select auth.uid()));
create policy "games: host can update" on public.games
  for update to authenticated
  using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy "games: host can delete" on public.games
  for delete to authenticated using (host_id = (select auth.uid()));

-- game_participants
create policy "participants: host and players can read" on public.game_participants
  for select to authenticated
  using (private.is_game_host(game_id) or private.is_game_participant(game_id));
create policy "participants: host invites while in lobby" on public.game_participants
  for insert to authenticated
  with check (private.is_game_host(game_id) and private.game_status(game_id) = 'lobby');
create policy "participants: players update their own row" on public.game_participants
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "participants: players leave, host removes" on public.game_participants
  for delete to authenticated
  using (user_id = (select auth.uid()) or private.is_game_host(game_id));

-- user_missions
create policy "missions: own, local host, or everyone after the game" on public.user_missions
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.game_is_local_hosted_by_me(game_id)
    or (private.game_status(game_id) = 'completed'
        and (private.is_game_participant(game_id) or private.is_game_host(game_id)))
  );
create policy "missions: owner or local host updates during the game" on public.user_missions
  for update to authenticated
  using ((user_id = (select auth.uid()) or private.game_is_local_hosted_by_me(game_id))
         and private.game_status(game_id) = 'active')
  with check (user_id = (select auth.uid()) or private.game_is_local_hosted_by_me(game_id));

-- call_outs
create policy "callouts: caller, target, or local host can read" on public.call_outs
  for select to authenticated
  using (private.is_participant_me(caller_id) or private.is_participant_me(target_id)
         or private.game_is_local_hosted_by_me(game_id));
create policy "callouts: target or local host resolves" on public.call_outs
  for update to authenticated
  using ((private.is_participant_me(target_id) or private.game_is_local_hosted_by_me(game_id))
         and not coalesce(is_resolved, false))
  with check (private.is_participant_me(target_id) or private.game_is_local_hosted_by_me(game_id));

-- friends
create policy "friends: read own" on public.friends
  for select to authenticated
  using ((select auth.uid()) in (user_id, friend_id));
create policy "friends: send requests" on public.friends
  for insert to authenticated
  with check (user_id = (select auth.uid()) and friend_id <> user_id and status = 'pending');
create policy "friends: recipient responds" on public.friends
  for update to authenticated
  using (friend_id = (select auth.uid()))
  with check (friend_id = (select auth.uid()) and status in ('accepted', 'declined'));
create policy "friends: either side removes" on public.friends
  for delete to authenticated
  using ((select auth.uid()) in (user_id, friend_id));

-- storage: uploads only into your own folder
--   avatars:     <uid>/<file>
--   game-covers: covers/<uid>/<file>
create policy "avatars: upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "game-covers: upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'game-covers' and (storage.foldername(name))[1] = 'covers'
              and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "game-covers: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'game-covers' and (storage.foldername(name))[2] = (select auth.uid())::text);

-- ================================================================ functions
-- Signup trigger: pin search_path and keep it off the API.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, username, first_name, last_name, avatar_url)
  values (
    new.id,
    new.email,
    lower(trim(new.raw_user_meta_data->>'username')),
    new.raw_user_meta_data->>'first_name',
    new.raw_user_meta_data->>'last_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
exception when unique_violation then
  raise exception 'USERNAME_TAKEN' using errcode = '23505';
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Start an online game: host only, lobby only, deals to accepted players.
create or replace function public.start_game(p_game_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games%rowtype;
  v_pool int;
  v_ready int;
  v_p record;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if not found then raise exception 'Game not found'; end if;
  if v_game.host_id is distinct from (select auth.uid()) then raise exception 'Only the host can start this game'; end if;
  if v_game.status <> 'lobby' then raise exception 'This game has already started'; end if;
  if v_game.is_local then raise exception 'Local games start from the reveal screen'; end if;

  v_game.mission_limit := coalesce(v_game.mission_limit, 3);
  select count(*) into v_pool from public.mission_library where pack_id = v_game.pack_id;
  if v_pool < v_game.mission_limit then raise exception 'Not enough missions in this pack'; end if;

  -- Invites nobody accepted are dropped so they don't get missions.
  delete from public.game_participants where game_id = p_game_id and is_ready is not true;

  select count(*) into v_ready from public.game_participants where game_id = p_game_id;
  if v_ready < 2 then raise exception 'You need at least 2 agents who have joined'; end if;

  for v_p in select id, user_id from public.game_participants where game_id = p_game_id loop
    insert into public.user_missions (game_id, participant_id, user_id, mission_id, completed, status)
    select p_game_id, v_p.id, v_p.user_id, ml.id, false, 'active'
    from public.mission_library ml where ml.pack_id = v_game.pack_id
    order by random() limit v_game.mission_limit;
  end loop;

  update public.games set status = 'active' where id = p_game_id;
end;
$$;

-- Create a pass-and-play game with players and missions in one transaction.
create or replace function public.create_local_game(
  p_game_name text, p_cover_image text, p_end_time timestamptz, p_pack_id uuid,
  p_mission_limit int, p_callout_limit int, p_player_names text[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_game_id uuid;
  v_names text[];
  v_name text;
  v_pid uuid;
  v_pool int;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select array_agg(trim(n)) into v_names from unnest(p_player_names) n where trim(n) <> '';
  if coalesce(array_length(v_names, 1), 0) < 2 then raise exception 'Add at least 2 player names'; end if;
  if p_mission_limit not between 1 and 5 or p_callout_limit not between 1 and 5 then raise exception 'Invalid limits'; end if;
  select count(*) into v_pool from public.mission_library where pack_id = p_pack_id;
  if v_pool < p_mission_limit then raise exception 'Not enough missions in this pack'; end if;

  insert into public.games (host_id, game_name, cover_image, is_local, end_time, pack_id, mission_limit, callout_limit, status)
  values (v_uid, p_game_name, p_cover_image, true, p_end_time, p_pack_id, p_mission_limit, p_callout_limit, 'active')
  returning id into v_game_id;

  foreach v_name in array v_names loop
    insert into public.game_participants (game_id, manual_name, is_ready)
    values (v_game_id, v_name, true) returning id into v_pid;
    insert into public.user_missions (game_id, participant_id, mission_id, completed, status)
    select v_game_id, v_pid, ml.id, false, 'active'
    from public.mission_library ml where ml.pack_id = p_pack_id
    order by random() limit p_mission_limit;
  end loop;

  return v_game_id;
end;
$$;

-- Join an online game from its QR code.
create or replace function public.join_game(p_game_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_game public.games%rowtype;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into v_game from public.games where id = p_game_id;
  if not found or v_game.is_local then raise exception 'Invalid or expired Operation Code'; end if;
  if exists (select 1 from public.game_participants where game_id = p_game_id and user_id = v_uid) then
    update public.game_participants set is_ready = true where game_id = p_game_id and user_id = v_uid;
    return json_build_object('game_id', p_game_id, 'host_id', v_game.host_id, 'status', v_game.status, 'already_joined', true);
  end if;
  if v_game.status <> 'lobby' then raise exception 'This Operation has already begun or ended'; end if;
  insert into public.game_participants (game_id, user_id, is_ready) values (p_game_id, v_uid, true);
  return json_build_object('game_id', p_game_id, 'host_id', v_game.host_id, 'status', v_game.status, 'already_joined', false);
end;
$$;

-- File a callout. Checks who is calling, the target, game state and the limit.
create or replace function public.file_callout(
  p_game_id uuid, p_caller_id uuid, p_target_id uuid, p_description text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_game public.games%rowtype;
  v_used int;
  v_id uuid;
begin
  select * into v_game from public.games where id = p_game_id;
  if not found then raise exception 'Game not found'; end if;
  if v_game.status <> 'active' or (v_game.end_time is not null and v_game.end_time < now()) then
    raise exception 'This Operation is not active';
  end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'Describe what happened'; end if;
  if p_caller_id = p_target_id then raise exception 'You cannot report yourself'; end if;

  -- Caller must be you (online) or any player in your local game (host's device).
  if v_game.is_local then
    if v_game.host_id is distinct from v_uid then raise exception 'Not allowed'; end if;
    if not exists (select 1 from public.game_participants where id = p_caller_id and game_id = p_game_id) then raise exception 'Not allowed'; end if;
  else
    if not exists (select 1 from public.game_participants where id = p_caller_id and game_id = p_game_id and user_id = v_uid) then raise exception 'Not allowed'; end if;
  end if;
  if not exists (select 1 from public.game_participants where id = p_target_id and game_id = p_game_id) then
    raise exception 'That agent is not in this Operation';
  end if;

  perform 1 from public.game_participants where id = p_caller_id for update;
  select count(*) into v_used from public.call_outs where caller_id = p_caller_id;
  if v_used >= coalesce(v_game.callout_limit, 2) then raise exception 'No reports remaining'; end if;

  insert into public.call_outs (game_id, caller_id, target_id, description, status)
  values (p_game_id, p_caller_id, p_target_id, trim(p_description), 'pending')
  returning id into v_id;
  return v_id;
end;
$$;

-- Counts for the Intel dashboard, without revealing anyone's missions.
create or replace function public.get_game_stats(p_game_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_game_host(p_game_id) or private.is_game_participant(p_game_id)) then
    raise exception 'Not allowed';
  end if;
  return (
    select json_build_object(
      'total', count(*),
      'completed', count(*) filter (where completed),
      'failed', count(*) filter (where status = 'failed'))
    from public.user_missions where game_id = p_game_id
  );
end;
$$;

-- End a game whose deadline has passed. Anyone in the game may call it.
create or replace function public.complete_game_if_expired(p_game_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if not (private.is_game_host(p_game_id) or private.is_game_participant(p_game_id)) then
    raise exception 'Not allowed';
  end if;
  update public.games set status = 'completed'
   where id = p_game_id and status = 'active' and end_time is not null and end_time <= now();
  select status into v_status from public.games where id = p_game_id;
  return v_status;
end;
$$;

-- Username check for the signup screen (runs before sign-in, so anon needs it).
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles where username = lower(trim(p_username)));
$$;
revoke execute on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

revoke execute on function public.start_game(uuid) from public, anon;
revoke execute on function public.create_local_game(text, text, timestamptz, uuid, int, int, text[]) from public, anon;
revoke execute on function public.join_game(uuid) from public, anon;
revoke execute on function public.file_callout(uuid, uuid, uuid, text) from public, anon;
revoke execute on function public.get_game_stats(uuid) from public, anon;
revoke execute on function public.complete_game_if_expired(uuid) from public, anon;
grant execute on function public.start_game(uuid) to authenticated;
grant execute on function public.create_local_game(text, text, timestamptz, uuid, int, int, text[]) to authenticated;
grant execute on function public.join_game(uuid) to authenticated;
grant execute on function public.file_callout(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.get_game_stats(uuid) to authenticated;
grant execute on function public.complete_game_if_expired(uuid) to authenticated;

-- ================================================================ scheduled game end
create extension if not exists pg_cron;
select cron.schedule(
  'sleuth-complete-expired-games',
  '* * * * *',
  $$update public.games set status = 'completed' where status = 'active' and end_time is not null and end_time <= now()$$
);
