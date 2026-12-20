-- Pack review round 2 (20 Dec 2026): grow Pub Spy, Big Day and Home Turf; drop unused missions Josh rejected.

delete from public.mission_library where id = 'ad7334e4-7c14-4c4a-bba7-e46d7d7db4fd' and task_description like '%local mystery%' and not exists (select 1 from public.user_missions um where um.mission_id = 'ad7334e4-7c14-4c4a-bba7-e46d7d7db4fd');
delete from public.mission_library where id = 'b051c2d6-373b-4d4b-aed1-8cc550fd06aa' and task_description like '%vouch for your identity%' and not exists (select 1 from public.user_missions um where um.mission_id = 'b051c2d6-373b-4d4b-aed1-8cc550fd06aa');
delete from public.mission_library where id = 'd24303fc-5ef7-486c-aa68-3a1f46184bfd' and task_description like '%Sleuth Special%' and not exists (select 1 from public.user_missions um where um.mission_id = 'd24303fc-5ef7-486c-aa68-3a1f46184bfd');
delete from public.mission_library where id = 'a311d798-433a-4eac-8a90-7dd9ec8e4917' and task_description like '%tracking device%' and not exists (select 1 from public.user_missions um where um.mission_id = 'a311d798-433a-4eac-8a90-7dd9ec8e4917');
delete from public.mission_library where id = '287bd2b9-76a3-4fd4-945d-99277dc63f23' and task_description like '%live cover band%' and not exists (select 1 from public.user_missions um where um.mission_id = '287bd2b9-76a3-4fd4-945d-99277dc63f23');
delete from public.mission_library where id = 'd6c5505d-ea8f-42d1-83f0-1f3d36819be0' and task_description like '%decipher a secret message%' and not exists (select 1 from public.user_missions um where um.mission_id = 'd6c5505d-ea8f-42d1-83f0-1f3d36819be0');
delete from public.mission_library where id = '35c8ad47-a577-4def-8657-ef3b61ab26ae' and task_description like '%secret handshake%' and not exists (select 1 from public.user_missions um where um.mission_id = '35c8ad47-a577-4def-8657-ef3b61ab26ae');
delete from public.mission_library where id = '3adf42f4-631f-41ae-b8bf-ff43585bf7a7' and task_description like '%Extraction Point%' and not exists (select 1 from public.user_missions um where um.mission_id = '3adf42f4-631f-41ae-b8bf-ff43585bf7a7');
delete from public.mission_library where id = 'feec3ea6-2765-4701-94b9-3d2cd74cd6b4' and task_description like '%thumbs up%' and not exists (select 1 from public.user_missions um where um.mission_id = 'feec3ea6-2765-4701-94b9-3d2cd74cd6b4');
delete from public.mission_library where id = '44b79d2f-f4cd-4563-aa77-a654372ec2f2' and task_description like '%monitor height%' and not exists (select 1 from public.user_missions um where um.mission_id = '44b79d2f-f4cd-4563-aa77-a654372ec2f2');
delete from public.mission_library where id = '62f391da-5b59-4ae3-a200-a6bd476852ee' and task_description like '%got that memo%' and not exists (select 1 from public.user_missions um where um.mission_id = '62f391da-5b59-4ae3-a200-a6bd476852ee');

insert into public.mission_library (pack_id, task_description, difficulty_score)
select (select id from public.mission_packs where name = 'Pub Spy'), m.t, 10 from (values
  ('Get someone to offer to buy the next round.'),
  ('Get someone to tell you their go-to drink and why they love it.'),
  ('Convince someone the pub used to be something strange, like a courthouse.'),
  ('Get someone to make a toast in another language.'),
  ('Get someone to rate the music out of ten.'),
  ('Get someone to tell you what they''d order as their last meal.'),
  ('Get someone to tell you about their worst ever date.'),
  ('Convince someone you were once banned from a pub.'),
  ('Clink glasses with the same person three separate times.'),
  ('Get someone to guess your drink, then tell them they''re wrong whatever they say.'),
  ('Slip the word "pineapple" into a conversation.'),
  ('Get someone to do an impression of a celebrity.'),
  ('Get the group to agree on a pub quiz team name.'),
  ('Get someone to swap seats with you.'),
  ('Convince someone you know the owner.'),
  ('Get someone to say "just one more".'),
  ('Get someone to tell you about their favourite pub ever.'),
  ('Get someone to teach you a table game.'),
  ('Point out a stranger to someone and invent their whole life story.'),
  ('Get someone to agree the table is "a bit wobbly".'),
  ('Get someone to dance, even for a few seconds.'),
  ('Talk in an accent for a whole conversation without anyone mentioning it.'),
  ('Get someone to take a photo of the group.'),
  ('Get someone to tell you a joke.'),
  ('Get someone to order something you suggested.'),
  ('Get someone to sing along to a song that comes on.'),
  ('Get someone to say "it''s a school night".'),
  ('Make someone laugh while they''re taking a sip.'),
  ('Get someone to name their three dream dinner guests.'),
  ('Get someone to say cheers with a stranger.'),
  ('Get someone to make a silly bet with you (no money).'),
  ('Give the place a made-up nickname and use it until someone asks why.'),
  ('Get someone to tell you the best piece of advice they''ve ever had.'),
  ('Get someone to do their best evil laugh.'),
  ('Convince someone you''re a professional taste tester.')
) as m(t);

insert into public.mission_library (pack_id, task_description, difficulty_score)
select (select id from public.mission_packs where name = 'Big Day'), m.t, 10 from (values
  ('Get a guest to tell you their favourite thing about one of the couple.'),
  ('Get someone to guess where the honeymoon is.'),
  ('Get someone to say "they''re perfect for each other".'),
  ('Get a guest to show you their best photo from today.'),
  ('Convince someone you''ve been to five weddings this year.'),
  ('Get someone to describe their own dream wedding.'),
  ('Get a guest to name a song they''d love to hear today.'),
  ('Get someone to compliment your outfit.'),
  ('Get a guest to tell you a funny story about one of the couple.'),
  ('Get someone to take a group photo with you in the middle.'),
  ('Slip the word "penguin" into a conversation.'),
  ('Get a guest to tell you how they met their partner.'),
  ('Convince someone you caught the bouquet at the last wedding you went to.'),
  ('Get two other guests to dance together.'),
  ('Get someone to tell you the most romantic thing that''s ever happened to them.'),
  ('Get someone to say "I do" in normal conversation.'),
  ('Convince someone you''re in charge of the music.'),
  ('Get someone to fix your tie, collar or hair.'),
  ('Get someone to tell you about the best wedding they''ve ever been to.'),
  ('Get a guest to tell you their favourite love song.'),
  ('Make a guest laugh within a minute of meeting them.'),
  ('Get someone to rate the couple''s outfits out of ten.'),
  ('Convince someone the couple are getting a pet as a wedding present.'),
  ('Get two guests who don''t know each other to shake hands.'),
  ('Get someone to tell you where they''d go on their dream honeymoon.'),
  ('Get someone to raise a glass to "the love of their life".'),
  ('Get a guest to tell you who they think will be next to get married.')
) as m(t);

insert into public.mission_library (pack_id, task_description, difficulty_score)
select (select id from public.mission_packs where name = 'Home Turf'), m.t, 10 from (values
  ('Get someone to tell you their favourite meal growing up.'),
  ('Get someone to show you a funny video on their phone.'),
  ('Get someone to play rock, paper, scissors with you.'),
  ('Convince someone you saw a famous person nearby.'),
  ('Get someone to help you with a made-up problem on your phone.'),
  ('Get someone to tell you about the best house they''ve ever lived in.'),
  ('Get someone to do a little dance.'),
  ('Narrate what someone is doing like a nature documentary until they notice.'),
  ('Get someone to agree it''s "too quiet in here".'),
  ('Get two people to argue about the best biscuit.'),
  ('Get someone to name the superpower they''d pick.'),
  ('Get someone to guess your favourite colour, then tell them they''re right.'),
  ('Get someone to give you a hug.'),
  ('Convince someone you can''t stand a hugely popular food.'),
  ('Get someone to tell you about their first job.'),
  ('Get someone to agree to a staring contest.'),
  ('Get someone to take a photo of you posing with something random.'),
  ('Slip the word "trombone" into a conversation.'),
  ('Get someone to say "that''s what I said".'),
  ('Get someone to tell you what they''d do with a lottery win.'),
  ('Talk in an accent for a whole conversation without anyone mentioning it.'),
  ('Get someone to admit they talk to their pets or plants.'),
  ('Get someone to put some music on.'),
  ('Get someone to guess how old something in the room is.'),
  ('Get someone to recommend you a film.'),
  ('Get someone to tell you about a secret talent they have.')
) as m(t);
