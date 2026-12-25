update public.comment_categories
set is_closed = false
where lower(name) = 'general' and is_closed;

alter table public.comment_categories
  add constraint comment_categories_general_must_stay_open
  check (lower(name) <> 'general' or not is_closed);

create or replace function public.set_comment_category_closed(
  target_category_id uuid,
  should_close boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  authenticated_user_id uuid := auth.uid();
  topic_creator_id uuid;
  topic_name text;
  is_site_owner boolean;
begin
  if authenticated_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'Sign in to manage a topic.';
  end if;

  select category.created_by, category.name
    into topic_creator_id, topic_name
    from public.comment_categories as category
    where category.id = target_category_id
    for update;
  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'This topic no longer exists.';
  end if;

  select exists (
    select 1
    from public.comment_admins as admin
    where admin.user_id = authenticated_user_id
  )
  into is_site_owner;

  if lower(topic_name) = 'general' and should_close then
    raise exception using
      errcode = '42501',
      message = 'The General topic cannot be closed.';
  end if;

  if should_close
    and not is_site_owner
    and topic_creator_id is distinct from authenticated_user_id
  then
    raise exception using
      errcode = '42501',
      message = 'Only the topic creator or site owner can close this topic.';
  elsif not should_close and not is_site_owner then
    raise exception using
      errcode = '42501',
      message = 'Only the site owner can reopen a topic.';
  end if;

  update public.comment_categories
  set is_closed = should_close
  where id = target_category_id;

  return true;
end;
$$;
