-- Baseline: snapshot of the live schema as it stood on 18 Dec 2026, before the
-- RLS hardening migration. It was built by hand in the Supabase dashboard, so
-- this file records it for the repo. It is already applied on the remote project
-- (recorded in supabase_migrations.schema_migrations), so `supabase db push`
-- will skip it. On a fresh database it recreates the old state; the next
-- migration then tightens it.

-- ---------------------------------------------------------------- tables
create table if not exists public.profiles (
  id uuid not null,
  email text,
  avatar_url text,
  updated_at timestamp with time zone,
  first_name text,
  last_name text,
  username text
);

create table if not exists public.mission_packs (
  id uuid not null default gen_random_uuid(),
  name text not null,
  description text,
  image_url text,
  created_at timestamp with time zone default now()
);

create table if not exists public.mission_library (
  id uuid not null default gen_random_uuid(),
  pack_id uuid,
  task_description text not null,
  difficulty_score integer default 10
);

create table if not exists public.games (
  id uuid not null default gen_random_uuid(),
  host_id uuid,
  pack_id uuid,
  status text default 'lobby'::text,
  is_local boolean default false,
  callout_limit integer default 2,
  game_name text,
  cover_image text,
  end_time timestamp with time zone,
  mission_limit integer default 3
);

create table if not exists public.game_participants (
  id uuid not null default gen_random_uuid(),
  game_id uuid,
  user_id uuid,
  is_ready boolean default false,
  joined_at timestamp with time zone default now(),
  manual_name text
);

create table if not exists public.user_missions (
  id uuid not null default gen_random_uuid(),
  game_id uuid,
  user_id uuid,
  mission_id uuid,
  created_at timestamp with time zone default now(),
  participant_id uuid,
  completed boolean default false,
  status text default 'active'::text
);

create table if not exists public.call_outs (
  id uuid not null default gen_random_uuid(),
  game_id uuid,
  caller_id uuid,
  target_id uuid,
  description text,
  status text default 'pending'::text,
  created_at timestamp with time zone default now(),
  is_resolved boolean default false
);

create table if not exists public.friends (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  friend_id uuid not null,
  created_at timestamp with time zone not null default timezone('utc'::text, now()),
  status text default 'pending'::text
);

create table if not exists public.scores (
  game_id uuid not null,
  user_id uuid not null,
  points integer default 0
);

-- ---------------------------------------------------------------- constraints
alter table public.call_outs add constraint call_outs_pkey PRIMARY KEY (id);
alter table public.friends add constraint friends_pkey PRIMARY KEY (id);
alter table public.game_participants add constraint game_participants_pkey PRIMARY KEY (id);
alter table public.games add constraint games_pkey PRIMARY KEY (id);
alter table public.mission_library add constraint mission_library_pkey PRIMARY KEY (id);
alter table public.mission_packs add constraint mission_packs_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.scores add constraint scores_pkey PRIMARY KEY (game_id, user_id);
alter table public.user_missions add constraint user_missions_pkey PRIMARY KEY (id);
alter table public.friends add constraint friends_user_id_friend_id_key UNIQUE (user_id, friend_id);
alter table public.profiles add constraint profiles_username_key UNIQUE (email);
alter table public.game_participants add constraint unique_game_user UNIQUE (game_id, user_id);
alter table public.profiles add constraint unique_username UNIQUE (username);
alter table public.friends add constraint friends_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])));
alter table public.call_outs add constraint call_outs_caller_id_fkey FOREIGN KEY (caller_id) REFERENCES game_participants(id);
alter table public.call_outs add constraint call_outs_game_id_fkey FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE;
alter table public.call_outs add constraint call_outs_target_id_fkey FOREIGN KEY (target_id) REFERENCES game_participants(id);
alter table public.friends add constraint friends_friend_id_fkey FOREIGN KEY (friend_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.friends add constraint friends_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.game_participants add constraint game_participants_game_id_fkey FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE;
alter table public.game_participants add constraint game_participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.games add constraint games_host_id_fkey FOREIGN KEY (host_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.scores add constraint scores_game_id_fkey FOREIGN KEY (game_id) REFERENCES games(id);
alter table public.scores add constraint scores_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id);
alter table public.user_missions add constraint user_missions_game_id_fkey FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE;
alter table public.user_missions add constraint user_missions_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES mission_library(id) ON DELETE CASCADE;
alter table public.user_missions add constraint user_missions_participant_id_fkey FOREIGN KEY (participant_id) REFERENCES game_participants(id) ON DELETE CASCADE;
alter table public.user_missions add constraint user_missions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

CREATE INDEX idx_games_host_id ON public.games USING btree (host_id);

-- ---------------------------------------------------------------- functions
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, username, first_name, last_name, avatar_url)
  VALUES (
    new.id,
    new.email,
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'first_name',
    new.raw_user_meta_data->>'last_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  RETURN new;
END;
$function$;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

CREATE OR REPLACE FUNCTION public.start_game(p_game_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_pack_id        UUID;
    v_mission_limit  INT;
    v_pool_count     INT;
    v_participant    RECORD;
BEGIN
    SELECT pack_id, mission_limit INTO v_pack_id, v_mission_limit FROM games WHERE id = p_game_id;
    v_mission_limit := COALESCE(v_mission_limit, 3);
    SELECT COUNT(*) INTO v_pool_count FROM mission_library WHERE pack_id = v_pack_id;
    IF v_pool_count < v_mission_limit THEN
        RAISE EXCEPTION 'Not enough missions in pack to start game';
    END IF;
    FOR v_participant IN SELECT id, user_id FROM game_participants WHERE game_id = p_game_id LOOP
        INSERT INTO user_missions (game_id, participant_id, user_id, mission_id, completed, status)
        SELECT p_game_id, v_participant.id, v_participant.user_id, ml.id, false, 'active'
        FROM mission_library ml WHERE ml.pack_id = v_pack_id ORDER BY random() LIMIT v_mission_limit;
    END LOOP;
    UPDATE games SET status = 'active' WHERE id = p_game_id;
END;
$function$;

-- ---------------------------------------------------------------- RLS
alter table public.game_participants enable row level security;
alter table public.scores enable row level security;
alter table public.mission_packs enable row level security;
alter table public.call_outs enable row level security;
alter table public.user_missions enable row level security;
alter table public.friends enable row level security;
alter table public.mission_library enable row level security;
alter table public.games enable row level security;
alter table public.profiles enable row level security;

create policy "Allow accused to update status" on public.call_outs as PERMISSIVE for UPDATE to public using (true) with check (true);
create policy "Allow authenticated call outs" on public.call_outs as PERMISSIVE for INSERT to authenticated with check (true);
create policy "Allow public read call outs" on public.call_outs as PERMISSIVE for SELECT to public using (true);
create policy "Hosts can resolve callouts in local games" on public.call_outs as PERMISSIVE for UPDATE to public using ((game_id IN ( SELECT games.id FROM games WHERE ((games.host_id = auth.uid()) AND (games.is_local = true)))));
create policy "Participants can update call outs" on public.call_outs as PERMISSIVE for UPDATE to public using (((EXISTS ( SELECT 1 FROM game_participants WHERE ((game_participants.id = call_outs.target_id) AND (game_participants.user_id = auth.uid())))) OR (EXISTS ( SELECT 1 FROM games WHERE ((games.id = call_outs.game_id) AND (games.host_id = auth.uid()))))));
create policy "Targets can resolve callouts against them" on public.call_outs as PERMISSIVE for UPDATE to public using ((target_id IN ( SELECT game_participants.id FROM game_participants WHERE (game_participants.user_id = auth.uid()))));
create policy "Users can add friends" on public.friends as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can delete their own friendships" on public.friends as PERMISSIVE for DELETE to public using (((auth.uid() = user_id) OR (auth.uid() = friend_id)));
create policy "Users can remove friends" on public.friends as PERMISSIVE for DELETE to public using (((auth.uid() = user_id) OR (auth.uid() = friend_id)));
create policy "Users can update their own friend requests" on public.friends as PERMISSIVE for UPDATE to public using ((auth.uid() = friend_id));
create policy "Users can view their friendships" on public.friends as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR (auth.uid() = friend_id)));
create policy "Allow authenticated users to join games" on public.game_participants as PERMISSIVE for INSERT to authenticated with check (true);
create policy "Allow authenticated users to view participants" on public.game_participants as PERMISSIVE for SELECT to authenticated using (true);
create policy "Allow join" on public.game_participants as PERMISSIVE for INSERT to authenticated with check (true);
create policy "Hosts can add participants" on public.game_participants as PERMISSIVE for INSERT to public with check (((auth.uid() = user_id) OR (EXISTS ( SELECT 1 FROM games WHERE ((games.id = game_participants.game_id) AND (games.host_id = auth.uid()))))));
create policy "Hosts can manage manual participants" on public.game_participants as PERMISSIVE for ALL to authenticated using ((EXISTS ( SELECT 1 FROM games WHERE ((games.id = game_participants.game_id) AND (games.host_id = auth.uid())))));
create policy "Users and Hosts can remove participants" on public.game_participants as PERMISSIVE for DELETE to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1 FROM games WHERE ((games.id = game_participants.game_id) AND (games.host_id = auth.uid()))))));
create policy "Users can update their own participant rows" on public.game_participants as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Allow authenticated users to insert games" on public.games as PERMISSIVE for INSERT to authenticated with check (true);
create policy "Allow authenticated users to select games" on public.games as PERMISSIVE for SELECT to authenticated using (true);
create policy "Allow hosts to delete their own games" on public.games as PERMISSIVE for DELETE to public using ((auth.uid() = host_id));
create policy "Enable delete for hosts" on public.games as PERMISSIVE for DELETE to public using ((auth.uid() = host_id));
create policy "Only host can update status" on public.games as PERMISSIVE for UPDATE to authenticated using ((auth.uid() = host_id)) with check ((auth.uid() = host_id));
create policy "Allow all users to view mission library" on public.mission_library as PERMISSIVE for SELECT to public using (true);
create policy "Allow all users to view mission packs" on public.mission_packs as PERMISSIVE for SELECT to public using (true);
create policy "Public profiles are viewable by everyone" on public.profiles as PERMISSIVE for SELECT to public using (true);
create policy "Users can update own profile" on public.profiles as PERMISSIVE for UPDATE to public using ((auth.uid() = id));
create policy "Allow mission status updates" on public.user_missions as PERMISSIVE for UPDATE to public using (true) with check (true);
create policy "Hosts can assign missions" on public.user_missions as PERMISSIVE for INSERT to authenticated with check ((EXISTS ( SELECT 1 FROM games WHERE ((games.id = user_missions.game_id) AND (games.host_id = ( SELECT auth.uid() AS uid))))));
create policy "Hosts can update anything in local games" on public.user_missions as PERMISSIVE for UPDATE to public using ((game_id IN ( SELECT games.id FROM games WHERE ((games.host_id = auth.uid()) AND (games.is_local = true)))));
create policy "Hosts can view missions" on public.user_missions as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1 FROM games WHERE ((games.id = user_missions.game_id) AND (games.host_id = ( SELECT auth.uid() AS uid))))));
create policy "Participants can view game missions" on public.user_missions as PERMISSIVE for SELECT to public using (((EXISTS ( SELECT 1 FROM game_participants WHERE ((game_participants.game_id = user_missions.game_id) AND (game_participants.user_id = auth.uid())))) OR (EXISTS ( SELECT 1 FROM games WHERE ((games.id = user_missions.game_id) AND (games.host_id = auth.uid()))))));
create policy "Users can update own missions" on public.user_missions as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can update their own missions" on public.user_missions as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('game-covers', 'game-covers', true), ('avatars', 'avatars', true) on conflict (id) do nothing;

create policy "Allow authenticated uploads" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'game-covers'::text));
create policy "Allow individual delete" on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'game-covers'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Allow public view" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'game-covers'::text));
create policy "Avatars are publicly accessible" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'avatars'::text));
create policy "Storage-gamecovers 143w0k7_0" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'game-covers'::text));
create policy "Users can delete their own avatars" on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
create policy "Users can update their own avatars" on storage.objects as PERMISSIVE for UPDATE to authenticated using (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
create policy "Users can upload avatars" on storage.objects as PERMISSIVE for INSERT to authenticated with check ((bucket_id = 'avatars'::text));

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table public.games, public.game_participants, public.scores, public.user_missions, public.call_outs;
