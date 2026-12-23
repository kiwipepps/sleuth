-- Remove the Office Infiltration and Cotswolds Trip packs (Josh, 20 Dec 2026).
-- Their only games were 4 test games, deleted with them.

delete from public.games where pack_id in (select id from public.mission_packs where name in ('Office Infiltration','Cotswolds Trip'));
delete from public.mission_library where pack_id in (select id from public.mission_packs where name in ('Office Infiltration','Cotswolds Trip'));
delete from public.mission_packs where name in ('Office Infiltration','Cotswolds Trip');
