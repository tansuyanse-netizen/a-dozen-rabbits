-- A Dozen Rabbits: ideas, moderation, reporting, rate limiting.
-- All writes from the public site go through SECURITY DEFINER functions;
-- anon/authenticated roles can only read approved ideas.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- types
do $$ begin
  create type idea_category as enum (
    'writing', 'build', 'make', 'together', 'adventures',
    'everyday-magic', 'curiosity', 'what-if', 'kindness'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type idea_status as enum ('pending', 'approved', 'rejected', 'hidden');
exception when duplicate_object then null; end $$;

do $$ begin
  create type idea_source as enum ('curated', 'community');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- tables
create table if not exists public.ideas (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (char_length(title) between 3 and 80),
  description      text not null check (char_length(description) between 10 and 400),
  category         idea_category not null,
  contributor_name text check (contributor_name is null or char_length(contributor_name) <= 40),
  created_at       timestamptz not null default now(),
  status           idea_status not null default 'pending',
  source           idea_source not null default 'community',
  parent_id        uuid references public.ideas(id) on delete set null,
  discovery_count  integer not null default 0,
  report_count     integer not null default 0,
  moderated_at     timestamptz,
  moderated_by     uuid references auth.users(id) on delete set null,
  moderation_note  text
);

create index if not exists ideas_status_category_idx on public.ideas (status, category);
create index if not exists ideas_parent_idx on public.ideas (parent_id);
create unique index if not exists ideas_title_unique_idx
  on public.ideas (lower(regexp_replace(title, '[^a-zA-Z0-9]+', '', 'g')))
  where status in ('pending', 'approved');

create table if not exists public.idea_reports (
  id         uuid primary key default gen_random_uuid(),
  idea_id    uuid not null references public.ideas(id) on delete cascade,
  reason     text check (reason is null or char_length(reason) <= 300),
  reporter   text not null,          -- salted hash of the requester's IP
  created_at timestamptz not null default now(),
  resolved   boolean not null default false,
  unique (idea_id, reporter)
);

create table if not exists public.submission_log (
  id         bigint generated always as identity primary key,
  reporter   text not null,          -- salted hash of the requester's IP
  kind       text not null,          -- 'submit' | 'report'
  created_at timestamptz not null default now()
);
create index if not exists submission_log_lookup_idx on public.submission_log (reporter, kind, created_at desc);

create table if not exists public.blocked_terms (
  term text primary key
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id                  boolean primary key default true check (id),
  auto_approve        boolean not null default false,
  hide_after_reports  integer not null default 3,
  hash_salt           text not null default encode(extensions.gen_random_bytes(16), 'hex')
);
insert into public.app_settings (id) values (true) on conflict do nothing;

-- ---------------------------------------------------------------- RLS
alter table public.ideas          enable row level security;
alter table public.idea_reports   enable row level security;
alter table public.submission_log enable row level security;
alter table public.blocked_terms  enable row level security;
alter table public.admins         enable row level security;
alter table public.app_settings   enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

drop policy if exists "approved ideas are public" on public.ideas;
create policy "approved ideas are public" on public.ideas
  for select using (status = 'approved' or public.is_admin());

drop policy if exists "admins moderate ideas" on public.ideas;
create policy "admins moderate ideas" on public.ideas
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins read reports" on public.idea_reports;
create policy "admins read reports" on public.idea_reports
  for select using (public.is_admin());

drop policy if exists "admins resolve reports" on public.idea_reports;
create policy "admins resolve reports" on public.idea_reports
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins see admins" on public.admins;
create policy "admins see admins" on public.admins
  for select using (public.is_admin());

drop policy if exists "admins manage blocked terms" on public.blocked_terms;
create policy "admins manage blocked terms" on public.blocked_terms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins manage settings" on public.app_settings;
create policy "admins manage settings" on public.app_settings
  for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.ideas, public.idea_reports, public.submission_log,
  public.blocked_terms, public.admins, public.app_settings from anon, authenticated;
grant select (id, title, description, category, contributor_name, created_at, source, parent_id, discovery_count)
  on public.ideas to anon, authenticated;
grant select, update on public.ideas to authenticated;          -- RLS limits this to admins
grant select, update on public.idea_reports to authenticated;   -- RLS limits this to admins
grant select on public.admins to authenticated;
grant select, insert, delete on public.blocked_terms to authenticated;
grant select, update on public.app_settings to authenticated;

-- ---------------------------------------------------------------- helpers
-- Salted hash of the caller's IP, taken from the PostgREST request headers.
create or replace function public.requester_fingerprint() returns text
language plpgsql stable security definer set search_path = public as $$
declare
  headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  ip text;
  salt text;
begin
  ip := coalesce(
    split_part(headers ->> 'x-forwarded-for', ',', 1),
    headers ->> 'x-real-ip',
    headers ->> 'cf-connecting-ip',
    'unknown'
  );
  select hash_salt into salt from public.app_settings where id;
  return encode(extensions.digest(salt || trim(ip), 'sha256'), 'hex');
end $$;

-- ---------------------------------------------------------------- public RPCs
create or replace function public.get_ideas(
  p_categories idea_category[] default null,
  p_exclude uuid[] default '{}',
  p_limit integer default 24
) returns table (
  id uuid, title text, description text, category idea_category,
  contributor_name text, created_at timestamptz, source idea_source,
  parent_id uuid, parent_title text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.title, i.description, i.category, i.contributor_name, i.created_at,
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
  id uuid, title text, description text, category idea_category,
  contributor_name text, created_at timestamptz, source idea_source,
  parent_id uuid, parent_title text
)
language sql stable security definer set search_path = public as $$
  select i.id, i.title, i.description, i.category, i.contributor_name, i.created_at,
         i.source, i.parent_id, p.title
  from public.ideas i
  left join public.ideas p on p.id = i.parent_id and p.status = 'approved'
  where i.id = p_id and i.status = 'approved';
$$;

create or replace function public.record_discovery(p_id uuid) returns void
language sql volatile security definer set search_path = public as $$
  update public.ideas set discovery_count = discovery_count + 1
  where id = p_id and status = 'approved';
$$;

create or replace function public.submit_idea(
  p_title text,
  p_description text,
  p_category idea_category,
  p_contributor_name text default null,
  p_parent_id uuid default null,
  p_honeypot text default null,
  p_elapsed_ms integer default 0
) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  fp text := public.requester_fingerprint();
  t text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  d text := btrim(regexp_replace(coalesce(p_description, ''), '[ \t]+', ' ', 'g'));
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
  if n is not null and char_length(n) > 40 then
    return json_build_object('ok', false, 'error', 'invalid', 'field', 'name', 'message', 'Names should be 40 characters or fewer.');
  end if;

  haystack := lower(t || ' ' || d || ' ' || coalesce(n, ''));
  if haystack ~ '(https?://|www\.|\.(com|net|org|io|ru|xyz)\b|@[a-z0-9-]+\.)' then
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
  insert into public.ideas (title, description, category, contributor_name, status, source, parent_id)
  values (t, d, p_category, n, new_status, 'community', p_parent_id)
  returning id into new_id;

  return json_build_object('ok', true, 'id', new_id, 'status', new_status);
end $$;

create or replace function public.report_idea(p_id uuid, p_reason text default null) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  fp text := public.requester_fingerprint();
  threshold integer;
  total integer;
begin
  if (select count(*) from public.submission_log
      where reporter = fp and kind = 'report' and created_at > now() - interval '1 hour') >= 20 then
    return json_build_object('ok', false, 'error', 'rate_limited');
  end if;
  insert into public.submission_log (reporter, kind) values (fp, 'report');

  if not exists (select 1 from public.ideas where id = p_id and status = 'approved') then
    return json_build_object('ok', true);
  end if;

  insert into public.idea_reports (idea_id, reason, reporter)
  values (p_id, left(nullif(btrim(p_reason), ''), 300), fp)
  on conflict (idea_id, reporter) do nothing;

  select count(*) into total from public.idea_reports where idea_id = p_id and not resolved;
  select hide_after_reports into threshold from public.app_settings where id;
  update public.ideas
     set report_count = total,
         status = case when total >= threshold then 'hidden'::idea_status else status end
   where id = p_id;
  return json_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- admin RPCs
create or replace function public.moderate_idea(p_id uuid, p_status idea_status, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  update public.ideas
     set status = p_status, moderated_at = now(), moderated_by = auth.uid(), moderation_note = p_note,
         report_count = case when p_status = 'approved' then 0 else report_count end
   where id = p_id;
  if p_status = 'approved' then
    update public.idea_reports set resolved = true where idea_id = p_id;
  end if;
end $$;

revoke all on function public.requester_fingerprint() from public, anon, authenticated;
revoke all on function public.moderate_idea(uuid, idea_status, text) from public, anon;
grant execute on function public.get_ideas(idea_category[], uuid[], integer) to anon, authenticated;
grant execute on function public.get_idea(uuid) to anon, authenticated;
grant execute on function public.record_discovery(uuid) to anon, authenticated;
grant execute on function public.submit_idea(text, text, idea_category, text, uuid, text, integer) to anon, authenticated;
grant execute on function public.report_idea(uuid, text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.moderate_idea(uuid, idea_status, text) to authenticated;
