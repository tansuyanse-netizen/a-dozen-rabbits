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
