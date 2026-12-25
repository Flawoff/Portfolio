create function public.get_comment_admin_ids(author_ids uuid[])
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select admins.user_id
  from public.comment_admins as admins
  where admins.user_id = any (author_ids);
$$;

revoke all on function public.get_comment_admin_ids(uuid[]) from public;
grant execute on function public.get_comment_admin_ids(uuid[]) to anon, authenticated;
