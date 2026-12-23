-- Two new free mission packs, reviewed by Josh on 20 Dec 2026.

with p as (
  insert into public.mission_packs (name, description, is_free)
  values ('Big Day', 'Undercover at a wedding: mingle, dance and bluff your way through the reception.', true)
  returning id
)
insert into public.mission_library (pack_id, task_description, difficulty_score)
select p.id, m.t, 10 from p, (values
  ('Get a guest to tell you how they know the couple, then tell the story to someone else as if it happened to you.'),
  ('Convince someone the cake has a secret flavour layer.'),
  ('Get a guest you''ve never met to dance with you for a whole song.'),
  ('Slip the word "flamingo" into a chat with one of the couple''s relatives.'),
  ('Start a round of applause for something that isn''t the couple.'),
  ('Get a guest to show you a photo of their pet.'),
  ('Convince someone you''re helping the photographer today.'),
  ('Get someone to teach you a dance move, then do it on the dance floor.'),
  ('Get a guest to guess how long the couple has been together, and tell them they''re exactly right.'),
  ('Get a guest to tell you their best wedding-disaster story.'),
  ('Get someone to take a selfie with you and a guest neither of you knows.'),
  ('Convince a guest the couple first met somewhere ridiculous, like a llama farm.'),
  ('Get someone to show you their best dance move from school discos.'),
  ('Get a guest to give you serious marriage advice.'),
  ('Start a conga line, or get at least three people to join one.'),
  ('Convince someone you''re a distant cousin of the couple from "the other side".'),
  ('Get someone to say "happily ever after" without you saying it first.'),
  ('Get the person next to you at dinner to swap a bite of food with you.'),
  ('Make up a family wedding tradition and convince someone it''s real.'),
  ('Get a guest to sing along with you on the dance floor.'),
  ('Call the wedding cake "the monument" until someone asks why.'),
  ('Get someone to rate the speeches out of ten.'),
  ('Get a guest you don''t know to tell you their middle name.'),
  ('Get someone to toast with you to something oddly specific, like the chair covers.'),
  ('Act like you recognise a guest from somewhere and get them to guess where.'),
  ('Get someone to lend you their jacket for a minute.'),
  ('Get a guest to show you the couple''s best photo on their phone.'),
  ('Get someone to tell you who they think will cry first.')
) as m(t);

with p as (
  insert into public.mission_packs (name, description, is_free)
  values ('Home Turf', 'Secret missions for a night in at someone''s place, from dinner parties to family gatherings.', true)
  returning id
)
insert into public.mission_library (pack_id, task_description, difficulty_score)
select p.id, m.t, 10 from p, (values
  ('Get someone to make you a cup of tea without asking for one.'),
  ('Hide a spoon in someone''s pocket or bag without them noticing.'),
  ('Convince someone the TV remote is "acting up" and get them to try it.'),
  ('Get someone to sing a line from a song.'),
  ('Slip the word "spatula" into three separate conversations.'),
  ('Start a chat about a childhood TV show and get two people to join in.'),
  ('Get someone to sit in a different chair from the one they were in.'),
  ('Get someone to agree the house might have a ghost.'),
  ('Do a dramatic slow-motion walk across the room and get someone to comment on it.'),
  ('Get someone to fetch you something from another room.'),
  ('Turn one picture or ornament the wrong way and leave it until someone fixes it.'),
  ('Get someone to show you a photo from their last holiday.'),
  ('Convince someone you heard a strange noise outside.'),
  ('Get someone to do an impression of a family member.'),
  ('Swap two things on the table and keep it unnoticed for ten minutes.'),
  ('Get someone to hand you the remote without asking for it.'),
  ('Start a debate about the right way to load a dishwasher.'),
  ('Get someone to agree a houseplant looks "a bit sad".'),
  ('Convince someone you''ve taken up a strange new hobby.'),
  ('Get the same person to high-five you three times in one evening.'),
  ('Get someone to tell you what they''d name a boat.'),
  ('Get someone to try on a hat, glasses or jacket that isn''t theirs.'),
  ('Get someone to make a wish.'),
  ('Switch off a light in a room people are in and wait for someone to switch it back on.'),
  ('Get someone to tell you the worst present they''ve ever been given.'),
  ('Hum the theme tune of a TV show until someone names it.'),
  ('Slip the word "kangaroo" into a conversation.'),
  ('Get someone to open the fridge and tell you what''s in it.')
) as m(t);
