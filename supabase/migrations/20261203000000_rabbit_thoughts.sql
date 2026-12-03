-- Rabbit thoughts: a short teaser hinting at each idea before it is caught.
alter table public.ideas add column if not exists teaser text
  check (teaser is null or char_length(teaser) between 1 and 80);

grant select (teaser) on public.ideas to anon, authenticated;

-- return types change, so the old functions have to go first
drop function if exists public.get_ideas(idea_category[], uuid[], integer);
drop function if exists public.get_idea(uuid);
drop function if exists public.submit_idea(text, text, idea_category, text, uuid, text, integer);

create or replace function public.get_ideas(
  p_categories idea_category[] default null,
  p_exclude uuid[] default '{}',
  p_limit integer default 24
) returns table (
  id uuid, title text, description text, teaser text, category idea_category,
  contributor_name text, created_at timestamptz, source idea_source,
  parent_id uuid, parent_title text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.title, i.description, i.teaser, i.category, i.contributor_name, i.created_at,
         i.source, i.parent_id, p.title as parent_title
  from public.ideas i
  left join public.ideas p on p.id = i.parent_id and p.status = 'approved'
  where i.status = 'approved'
    and (p_categories is null or cardinality(p_categories) = 0 or i.category = any(p_categories))
    and not (i.id = any(coalesce(p_exclude, '{}')))
  order by random()
  limit least(greatest(coalesce(p_limit, 24), 1), 60);
$$;

create or replace function public.get_idea(p_id uuid)
returns table (
  id uuid, title text, description text, teaser text, category idea_category,
  contributor_name text, created_at timestamptz, source idea_source,
  parent_id uuid, parent_title text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.title, i.description, i.teaser, i.category, i.contributor_name, i.created_at,
         i.source, i.parent_id, p.title
  from public.ideas i
  left join public.ideas p on p.id = i.parent_id and p.status = 'approved'
  where i.id = p_id and i.status = 'approved';
$$;

create or replace function public.submit_idea(
  p_title text,
  p_description text,
  p_category idea_category,
  p_contributor_name text default null,
  p_parent_id uuid default null,
  p_honeypot text default null,
  p_elapsed_ms integer default 0,
  p_teaser text default null
) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  fp text := public.requester_fingerprint();
  t text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  d text := btrim(regexp_replace(coalesce(p_description, ''), '[ \t]+', ' ', 'g'));
  th text := nullif(btrim(regexp_replace(coalesce(p_teaser, ''), '\s+', ' ', 'g')), '');
  n text := nullif(btrim(regexp_replace(coalesce(p_contributor_name, ''), '\s+', ' ', 'g')), '');
  settings public.app_settings;
  new_status idea_status;
  new_id uuid;
  haystack text;
begin
  select * into settings from public.app_settings where id;

  -- bots: hidden field filled in, or the form was submitted implausibly fast
  if coalesce(p_honeypot, '') <> '' or coalesce(p_elapsed_ms, 0) < 3000 then
    return json_build_object('ok', false, 'error', 'spam', 'message', 'That was a little too quick. Take a breath and try again.');
  end if;

  if (select count(*) from public.submission_log
      where reporter = fp and kind = 'submit' and created_at > now() - interval '10 minutes') >= 3
  or (select count(*) from public.submission_log
      where reporter = fp and kind = 'submit' and created_at > now() - interval '1 day') >= 12
  or (select count(*) from public.submission_log
      where kind = 'submit' and created_at > now() - interval '1 hour') >= 300 then
    return json_build_object('ok', false, 'error', 'rate_limited', 'message', 'The meadow is full for now. Please come back a little later.');
  end if;

  insert into public.submission_log (reporter, kind) values (fp, 'submit');

  if char_length(t) not between 3 and 80 then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'title', 'message', 'Titles should be between 3 and 80 characters.');
  end if;
  if char_length(d) not between 10 and 400 then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'description', 'message', 'Descriptions should be between 10 and 400 characters.');
  end if;
  if th is not null and char_length(th) > 80 then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'teaser', 'message', 'Thoughts should be 80 characters or fewer.');
  end if;
  if n is not null and char_length(n) > 40 then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'name', 'message', 'Names should be 40 characters or fewer.');
  end if;

  if th is not null and lower(th) ~ '(https?://|www\.|\.(com|net|org|io|ru|xyz)\y|@[a-z0-9-]+\.)' then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'teaser', 'message', 'Links and email addresses can''t be released into the meadow.');
  end if;
  haystack := lower(t || ' ' || d || ' ' || coalesce(th, '') || ' ' || coalesce(n, ''));
  if haystack ~ '(https?://|www\.|\.(com|net|org|io|ru|xyz)\y|@[a-z0-9-]+\.)' then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'description', 'message', 'Links and email addresses can''t be released into the meadow.');
  end if;
  if exists (select 1 from public.blocked_terms b where haystack ~ ('\m' || b.term || '\M')) then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'description', 'message', 'This idea can''t be released. Please keep things kind.');
  end if;
  if exists (select 1 from public.ideas i
             where i.status in ('pending', 'approved')
               and lower(regexp_replace(i.title, '[^a-zA-Z0-9]+', '', 'g')) = lower(regexp_replace(t, '[^a-zA-Z0-9]+', '', 'g'))) then
    return json_build_object('ok', false, 'error', 'duplicate', 'field', 'title', 'message', 'A rabbit with that name is already in the meadow. Could you give yours a different title?');
  end if;
  if p_parent_id is not null and not exists (select 1 from public.ideas where id = p_parent_id and status = 'approved') then
    p_parent_id := null;
  end if;

  new_status := case when settings.auto_approve then 'approved' else 'pending' end;
  insert into public.ideas (title, description, teaser, category, contributor_name, status, source, parent_id)
  values (t, d, th, p_category, n, new_status, 'community', p_parent_id)
  returning id into new_id;

  return json_build_object('ok', true, 'id', new_id, 'status', new_status);
end $$;

revoke all on function public.get_ideas(idea_category[], uuid[], integer) from public;
revoke all on function public.get_idea(uuid) from public;
revoke all on function public.submit_idea(text, text, idea_category, text, uuid, text, integer, text) from public;
grant execute on function public.get_ideas(idea_category[], uuid[], integer) to anon, authenticated;
grant execute on function public.get_idea(uuid) to anon, authenticated;
grant execute on function public.submit_idea(text, text, idea_category, text, uuid, text, integer, text) to anon, authenticated;

-- curated ideas seeded before teasers existed get their thought
update public.ideas i set teaser = v.teaser
from (values
  ('The group chat novel', 'Someone left the group. Plot twist.'),
  ('Your unsent texts', 'I typed it. I deleted it. Again.'),
  ('A cover letter for your dream life', 'Applying for a life. References available.'),
  ('Reviews of your exes'' playlists', 'Four stars, would not date again.'),
  ('The 2am notes app', 'What did past me mean by ''eels''?'),
  ('Manifesto for your twenties', 'I have rules now. Ten of them.'),
  ('Overheard on the commute', 'I wasn''t eavesdropping. Mostly.'),
  ('A eulogy for an old phone', 'It held every selfie. Rest well.'),
  ('The flatshare chronicles', 'Who keeps eating the fancy cheese?'),
  ('Letters to your future boss', 'Dear person I haven''t met yet...'),
  ('Newsletter of one', 'Extremely exclusive. Circulation: one.'),
  ('A side project in a weekend', 'This annoys me. I could fix it.'),
  ('A shared flat dashboard', 'Whose turn is it? Finally, proof.'),
  ('A personal website that feels like you', 'The internet, but it smells like my room.'),
  ('The friend birthday bot', 'Never again the 11pm birthday panic.'),
  ('A budget you''ll actually open', 'Money, but less scary. Hear me out.'),
  ('A playlist from the weather', 'Drizzle deserves a better soundtrack.'),
  ('A habit tracker with mercy', 'A to-do list that forgives me.'),
  ('Restore something secondhand', 'This lamp deserves a second chance.'),
  ('A tiny game in an evening', 'One button. Unreasonable amounts of fun.'),
  ('The meal-plan randomiser', 'I''ve been overthinking dinner.'),
  ('A map of your favourite spots', 'X marks the best bench in town.'),
  ('A film photo month', 'No previews. Pure suspense.'),
  ('Mend it visibly', 'This hole is now a feature.'),
  ('A zine about your neighbourhood', 'Breaking news from my street.'),
  ('Ceramics, badly', 'This might require more glue.'),
  ('A soundtrack for your commute', 'The 8:14 has a surprisingly good beat.'),
  ('Thrift flip', 'Scissors, dye and a little audacity.'),
  ('Sketch your coffee orders', 'A tiny gallery of oat lattes.'),
  ('A cookbook of your mum''s (or your own) recipes', 'Grandma never wrote it down.'),
  ('Plant propagation station', 'Plants that multiply when nobody''s looking.'),
  ('Self-portrait every birthday', 'A very slow selfie, one year per frame.'),
  ('Make a candle for a memory', 'What does last August smell like?'),
  ('A supper club for six', 'Six chairs. One slightly ambitious menu.'),
  ('Run club, but slow', 'Nobody said running had to be fast.'),
  ('Playlist swap night', 'This song explains my entire year.'),
  ('A skills swap afternoon', 'I''ll trade you knife skills for spreadsheets.'),
  ('Presentation night', 'Five slides on my love of bridges.'),
  ('The flat dinner rota', 'Tonight''s chef has strong opinions.'),
  ('A friendship time capsule', 'Bold predictions, sealed. No peeking.'),
  ('Board game café crawl', 'Nobody knows the rules. Perfect.'),
  ('Co-working Sundays', 'Productivity, but with snacks and company.'),
  ('Book club with a twist', 'Everyone read something different. Chaos ensues.'),
  ('A picnic with strangers', 'A blanket, some snacks, a few strangers.'),
  ('A one-way train ticket', 'Destination: somewhere.'),
  ('Solo dinner date', 'Table for one, and I''m excellent company.'),
  ('Sunrise somewhere high', 'An excellent excuse to wake up absurdly early.'),
  ('Tourist in your own city', 'I''ve lived here for years. Never done this.'),
  ('Wild swim season', 'Cold. Very cold. Worth it, apparently.'),
  ('Weekend with no plan', 'Packed a bag. Forgot to plan. Deliberately.'),
  ('Night bus to the end of the line', 'Where does the night bus actually go?'),
  ('Gig of a band you''ve never heard', 'Never heard of them. Buying a ticket.'),
  ('Learn to camp properly', 'How hard can a tent be?'),
  ('A city break on a tiny budget', 'Champagne taste, meal-deal budget.'),
  ('Say yes for a day', 'A small act of organised chaos.'),
  ('A Sunday reset ritual', 'Future Monday me will be so grateful.'),
  ('Phone-free first hour', 'What were mornings like before notifications?'),
  ('A desk that feels like yours', 'My desk has no personality. Yet.'),
  ('Romanticise your commute', 'Pretend the bus is in a film.'),
  ('The good-days jar', 'Collecting tiny wins in a jar.'),
  ('Fancy dinner for one', 'Getting the nice plates out. For me.'),
  ('A new way home', 'Turning left where I always turn right.'),
  ('Main character morning', 'Twenty minutes of being the protagonist.'),
  ('Seasonal bucket list', 'Before the leaves fall, I must...'),
  ('Rearrange your room', 'The sofa wants to see the window.'),
  ('A playlist for every mood', 'Today feels like a ''need to cry'' playlist.'),
  ('A deep-dive weekend', 'Down the rabbit hole. Naturally.'),
  ('Where your clothes come from', 'My jumper has a passport, apparently.'),
  ('Learn a language for a trip', 'Fifty phrases and a confident shrug.'),
  ('The history of your street', 'Who lived in my flat in 1925?'),
  ('How your money works', 'That pension letter isn''t going away.'),
  ('Take a free online course', 'Learning astronomy for absolutely no reason.'),
  ('Learn to cook one cuisine', 'Takeaway, but I made it.'),
  ('Read outside your algorithm', 'Judging a book by its lover.'),
  ('Identify the birds outside', 'Who is that bird, and why so loud?'),
  ('Ask your parents the big questions', 'Mum has stories I''ve never heard.'),
  ('Watch films from your birth year', 'What was cinema doing when I arrived?'),
  ('Map your own week', 'Where do all the hours go?'),
  ('Four-day weeks everywhere', 'Imagine every Friday was secretly Saturday.'),
  ('Rent paid in skills', 'Could I pay rent in lasagne?'),
  ('A social network with no likes', 'Posting things nobody can count.'),
  ('Swap lives for a week', 'Your life, my commute. Just a week.'),
  ('If you didn''t need money', 'If money vanished, I''d still...'),
  ('A city designed by your generation', 'More benches. Fewer empty shops. Discuss.'),
  ('Sabbaticals for everyone', 'Three months off. I''ve already planned it.'),
  ('If animals voted', 'The foxes have a manifesto.'),
  ('Phones only worked at home', 'What if the signal stopped at the door?'),
  ('A library for everything', 'Hear me out. A library, but different.'),
  ('Your job as a video game', 'My boss fight is the Monday meeting.'),
  ('Voice note a friend', 'An unnecessarily elaborate way to say hello.'),
  ('Pay the coffee forward', 'A mysterious stranger bought your latte.'),
  ('Review a small business', 'Five stars and a paragraph of love.'),
  ('Check on your quiet friend', 'Haven''t heard from them in a while.'),
  ('Teach someone a skill', 'I know one thing worth passing on.'),
  ('Leave a book with a note', 'A book on a bench, waiting.'),
  ('Cook for someone going through it', 'Soup says what words can''t.'),
  ('Give the compliment', 'I thought it. Should I say it?'),
  ('Mentor someone younger', 'Everything I wish someone had told me.'),
  ('Donate a skill, not just money', 'Turns out my spreadsheets could help someone.'),
  ('Thank a former teacher', 'A thank-you that''s a few years late.')
) as v(title, teaser)
where i.source = 'curated' and i.title = v.title and i.teaser is null;
