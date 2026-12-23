-- Five more Pub Spy missions (Josh's picks), taking the pack to 51.

insert into public.mission_library (pack_id, task_description, difficulty_score)
select (select id from public.mission_packs where name = 'Pub Spy'), m.t, 10 from (values
  ('Get someone to tell you the story behind their name.'),
  ('Get someone to guess the price of a drink, then tell them they''re spot on.'),
  ('Get the group to raise a glass to someone who isn''t there.'),
  ('Get someone to agree that you look "like a regular here".'),
  ('Get someone to tell you their most-played song this year.')
) as m(t);
