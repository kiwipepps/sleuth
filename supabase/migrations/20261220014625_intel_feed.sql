-- Live intel feed: a log of what happened in a game, written by triggers.
--
-- Events:
--   mission_completed  an agent ticked off a mission (removed again if they untick it)
--   agent_exposed      a report was confirmed: the target was caught by the caller
--   false_report       a report was a wrong call
--
-- The feed never says what a mission was. Players in the game can read it while
-- the host has the feed switched on, and everyone in the game can read it once
-- the game is over. Nobody writes to it directly.

create table if not exists public.game_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games(id) on delete cascade,
  kind text not null check (kind in ('mission_completed', 'agent_exposed', 'false_report')),
  actor_name text,
  target_name text,
  user_mission_id uuid references public.user_missions(id) on delete cascade,
  call_out_id uuid references public.call_outs(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists game_events_game_id_idx on public.game_events (game_id, created_at desc);
create index if not exists game_events_user_mission_idx on public.game_events (user_mission_id);
create index if not exists game_events_call_out_idx on public.game_events (call_out_id);

alter table public.game_events enable row level security;
revoke all on public.game_events from anon, authenticated;
grant select on public.game_events to authenticated;

create policy "game_events: players read while the feed is on, or after the game"
  on public.game_events for select to authenticated
  using (
    (private.is_game_participant(game_id) or private.is_game_host(game_id))
    and exists (select 1 from public.games g
                where g.id = game_id and (g.live_feed or g.status = 'completed'))
  );

-- Display name of a participant: username for online players, the typed name in local games.
create or replace function private.participant_name(p_participant_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(p.username, gp.manual_name, 'An agent')
  from public.game_participants gp
  left join public.profiles p on p.id = gp.user_id
  where gp.id = p_participant_id;
$$;

create or replace function private.log_mission_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.completed and not coalesce(old.completed, false) then
    insert into public.game_events (game_id, kind, actor_name, user_mission_id)
    values (new.game_id, 'mission_completed', private.participant_name(new.participant_id), new.id);
  elsif not new.completed and coalesce(old.completed, false) then
    delete from public.game_events where user_mission_id = new.id and kind = 'mission_completed';
  end if;
  return new;
end;
$$;

create or replace function private.log_callout_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.is_resolved and not coalesce(old.is_resolved, false) and new.status in ('accepted', 'incorrect') then
    insert into public.game_events (game_id, kind, actor_name, target_name, call_out_id)
    values (new.game_id,
            case when new.status = 'accepted' then 'agent_exposed' else 'false_report' end,
            private.participant_name(new.caller_id),
            private.participant_name(new.target_id),
            new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists log_mission_event on public.user_missions;
create trigger log_mission_event after update of completed on public.user_missions
  for each row execute function private.log_mission_event();

drop trigger if exists log_callout_event on public.call_outs;
create trigger log_callout_event after update of is_resolved, status on public.call_outs
  for each row execute function private.log_callout_event();

revoke execute on function private.log_mission_event() from public, anon, authenticated;
revoke execute on function private.log_callout_event() from public, anon, authenticated;

alter publication supabase_realtime add table public.game_events;
