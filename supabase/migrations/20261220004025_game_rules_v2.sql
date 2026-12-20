-- Game rules v2 (20 Dec 2026)
--   * Missions are dealt without duplicates while the pack lasts.
--   * games.live_feed: host's on/off switch for the live Intel feed.
--   * Pack ownership: mission_packs.is_free + pack_purchases; only the HOST must own a paid pack.
--   * game_results replaces the unused scores table: written by the server when a game ends,
--     ranked by missions completed, then catches, then fewest failed.
--   * delete_my_account(): in-app account deletion (App Store guideline 5.1.1(v)).

-- ================================================================ live feed switch
alter table public.games add column if not exists live_feed boolean not null default true;

-- ================================================================ pack ownership
alter table public.mission_packs add column if not exists is_free boolean not null default true;
alter table public.mission_packs add column if not exists store_product_id text unique;

create table if not exists public.pack_purchases (
  user_id uuid not null references public.profiles(id) on delete cascade,
  pack_id uuid not null references public.mission_packs(id) on delete cascade,
  store text,
  store_transaction_id text,
  purchased_at timestamptz not null default now(),
  primary key (user_id, pack_id)
);
create index if not exists idx_pack_purchases_pack_id on public.pack_purchases (pack_id);
alter table public.pack_purchases enable row level security;
revoke all on public.pack_purchases from anon;
revoke insert, update, delete on public.pack_purchases from authenticated;  -- written by the purchase webhook later
create policy "pack_purchases: read own" on public.pack_purchases
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function private.user_owns_pack(p_user_id uuid, p_pack_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mission_packs mp where mp.id = p_pack_id and mp.is_free)
      or exists (select 1 from public.pack_purchases pp where pp.user_id = p_user_id and pp.pack_id = p_pack_id);
$$;
grant execute on function private.user_owns_pack(uuid, uuid) to authenticated;

-- ================================================================ dealing without duplicates
-- Shuffle the pack once and hand it out in turn: agent i gets cards i*limit .. i*limit+limit-1.
-- Unique across agents while the pack lasts, then it wraps; never a repeat within one agent.
create or replace function private.deal_missions(p_game_id uuid, p_pack_id uuid, p_limit int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pool uuid[];
  v_n int;
  v_i int := 0;
  v_p record;
begin
  select array_agg(id order by random()) into v_pool from public.mission_library where pack_id = p_pack_id;
  v_n := coalesce(array_length(v_pool, 1), 0);
  if v_n < p_limit then raise exception 'Not enough missions in this pack'; end if;

  for v_p in select id, user_id from public.game_participants where game_id = p_game_id order by joined_at, id loop
    insert into public.user_missions (game_id, participant_id, user_id, mission_id, completed, status)
    select p_game_id, v_p.id, v_p.user_id, v_pool[((v_i * p_limit + k) % v_n) + 1], false, 'active'
    from generate_series(0, p_limit - 1) k;
    v_i := v_i + 1;
  end loop;
end;
$$;
revoke execute on function private.deal_missions(uuid, uuid, int) from public, authenticated;

create or replace function public.start_game(p_game_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games%rowtype;
  v_ready int;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if not found then raise exception 'Game not found'; end if;
  if v_game.host_id is distinct from (select auth.uid()) then raise exception 'Only the host can start this game'; end if;
  if v_game.status <> 'lobby' then raise exception 'This game has already started'; end if;
  if v_game.is_local then raise exception 'Local games start from the reveal screen'; end if;
  if not private.user_owns_pack(v_game.host_id, v_game.pack_id) then raise exception 'You need to unlock this pack first'; end if;

  -- Invites nobody accepted are dropped so they don't get missions.
  delete from public.game_participants where game_id = p_game_id and is_ready is not true;
  select count(*) into v_ready from public.game_participants where game_id = p_game_id;
  if v_ready < 2 then raise exception 'You need at least 2 agents who have joined'; end if;

  perform private.deal_missions(p_game_id, v_game.pack_id, coalesce(v_game.mission_limit, 3));
  update public.games set status = 'active' where id = p_game_id;
end;
$$;

drop function if exists public.create_local_game(text, text, timestamptz, uuid, int, int, text[]);
create or replace function public.create_local_game(
  p_game_name text, p_cover_image text, p_end_time timestamptz, p_pack_id uuid,
  p_mission_limit int, p_callout_limit int, p_player_names text[], p_live_feed boolean default true
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_game_id uuid;
  v_names text[];
  v_name text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select array_agg(trim(n)) into v_names from unnest(p_player_names) n where trim(n) <> '';
  if coalesce(array_length(v_names, 1), 0) < 2 then raise exception 'Add at least 2 player names'; end if;
  if p_mission_limit not between 1 and 5 or p_callout_limit not between 1 and 5 then raise exception 'Invalid limits'; end if;
  if not private.user_owns_pack(v_uid, p_pack_id) then raise exception 'You need to unlock this pack first'; end if;

  insert into public.games (host_id, game_name, cover_image, is_local, end_time, pack_id, mission_limit, callout_limit, status, live_feed)
  values (v_uid, p_game_name, p_cover_image, true, p_end_time, p_pack_id, p_mission_limit, p_callout_limit, 'active', coalesce(p_live_feed, true))
  returning id into v_game_id;

  foreach v_name in array v_names loop
    insert into public.game_participants (game_id, manual_name, is_ready) values (v_game_id, v_name, true);
  end loop;

  perform private.deal_missions(v_game_id, p_pack_id, p_mission_limit);
  return v_game_id;
end;
$$;
revoke execute on function public.create_local_game(text, text, timestamptz, uuid, int, int, text[], boolean) from public, anon;
grant execute on function public.create_local_game(text, text, timestamptz, uuid, int, int, text[], boolean) to authenticated;

-- ================================================================ game results
drop table if exists public.scores;

create table if not exists public.game_results (
  game_id uuid not null references public.games(id) on delete cascade,
  participant_id uuid not null references public.game_participants(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  display_name text,
  missions_completed int not null default 0,
  missions_failed int not null default 0,
  catches int not null default 0,
  place int not null,
  recorded_at timestamptz not null default now(),
  primary key (game_id, participant_id)
);
create index if not exists idx_game_results_user_id on public.game_results (user_id);
alter table public.game_results enable row level security;
revoke all on public.game_results from anon;
revoke insert, update, delete on public.game_results from authenticated;  -- written only by the trigger below
create policy "game_results: own, or anyone in that game" on public.game_results
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_game_participant(game_id) or private.is_game_host(game_id));

create or replace function private.record_game_results()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    insert into public.game_results (game_id, participant_id, user_id, display_name,
                                     missions_completed, missions_failed, catches, place)
    select s.game_id, s.participant_id, s.user_id, s.display_name, s.done, s.failed, s.catches,
           rank() over (order by s.done desc, s.catches desc, s.failed asc)
    from (
      select gp.game_id, gp.id as participant_id, gp.user_id,
             coalesce(pr.username, gp.manual_name) as display_name,
             (select count(*) from public.user_missions um where um.participant_id = gp.id and um.completed) as done,
             (select count(*) from public.user_missions um where um.participant_id = gp.id and um.status = 'failed') as failed,
             (select count(*) from public.call_outs co where co.caller_id = gp.id and co.status = 'accepted') as catches
      from public.game_participants gp
      left join public.profiles pr on pr.id = gp.user_id
      where gp.game_id = new.id
    ) s
    on conflict (game_id, participant_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_game_completed on public.games;
create trigger on_game_completed after update of status on public.games
  for each row execute function private.record_game_results();

-- Results for games that already finished
insert into public.game_results (game_id, participant_id, user_id, display_name, missions_completed, missions_failed, catches, place)
select s.game_id, s.participant_id, s.user_id, s.display_name, s.done, s.failed, s.catches,
       rank() over (partition by s.game_id order by s.done desc, s.catches desc, s.failed asc)
from (
  select gp.game_id, gp.id as participant_id, gp.user_id, coalesce(pr.username, gp.manual_name) as display_name,
         (select count(*) from public.user_missions um where um.participant_id = gp.id and um.completed) as done,
         (select count(*) from public.user_missions um where um.participant_id = gp.id and um.status = 'failed') as failed,
         (select count(*) from public.call_outs co where co.caller_id = gp.id and co.status = 'accepted') as catches
  from public.game_participants gp
  join public.games g on g.id = gp.game_id and g.status = 'completed'
  left join public.profiles pr on pr.id = gp.user_id
) s
on conflict (game_id, participant_id) do nothing;

alter publication supabase_realtime add table public.game_results;

-- ================================================================ account deletion
-- Deletes the signed-in user. Cascades remove their profile, friendships, missions, results and
-- the games they host. Their uploaded avatar files stay in storage (clean up separately if needed).
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  delete from auth.users where id = v_uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
