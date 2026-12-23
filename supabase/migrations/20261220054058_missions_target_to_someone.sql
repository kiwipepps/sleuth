-- Mission wording: say "someone" instead of "a target".

update public.mission_library
set task_description = replace(replace(task_description, ' a target', ' someone'), 'A target', 'Someone')
where task_description ilike '%target%';
