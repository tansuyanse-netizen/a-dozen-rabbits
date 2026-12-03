-- Lets a contributor follow the ideas they released (ids are kept in their browser).
-- Only status and catch count are returned, never the content of unapproved ideas.
create or replace function public.get_released(p_ids uuid[])
returns table (id uuid, status idea_status, discovery_count integer)
language sql stable security definer set search_path = public as $$
  select i.id, i.status, i.discovery_count
  from public.ideas i
  where i.source = 'community' and i.id = any (p_ids[1:100]);
$$;

revoke all on function public.get_released(uuid[]) from public;
grant execute on function public.get_released(uuid[]) to anon, authenticated;
