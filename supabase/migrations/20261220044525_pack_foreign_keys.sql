-- Link missions and games to their mission pack properly.
-- Without these the API can't join a game or mission to its pack (the app now looks
-- pack names up separately, so this is for data integrity).
-- ON DELETE RESTRICT: a pack still used by missions or games can't be deleted by
-- accident, which would otherwise wipe out game history.

alter table public.mission_library
  add constraint mission_library_pack_id_fkey
  foreign key (pack_id) references public.mission_packs(id) on delete restrict;

alter table public.games
  add constraint games_pack_id_fkey
  foreign key (pack_id) references public.mission_packs(id) on delete restrict;

create index if not exists mission_library_pack_id_idx on public.mission_library (pack_id);
create index if not exists games_pack_id_idx on public.games (pack_id);
