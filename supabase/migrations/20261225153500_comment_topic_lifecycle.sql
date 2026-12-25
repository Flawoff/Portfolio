alter table public.comment_categories
  add column is_closed boolean not null default false;

create or replace function public.enforce_comment_cooldowns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  authenticated_user_id uuid := auth.uid();
  current_time_value timestamptz;
  last_message_at timestamptz;
  parent_category_id uuid;
  topic_is_closed boolean;
begin
  if authenticated_user_id is not null
    and authenticated_user_id <> new.author_id
  then
    raise exception using
      errcode = '42501',
      message = 'You can only post as your own account.';
  end if;

  perform 1
  from public.profiles
  where id = new.author_id
  for update;
  if not found then
    raise exception using
      errcode = '23503',
      message = 'The account profile does not exist.';
  end if;

  current_time_value := clock_timestamp();
  if new.category_id is null then
    select category.id
      into new.category_id
      from public.comment_categories as category
      where lower(category.name) = 'general';
    if not found then
      raise exception using
        errcode = '23514',
        message = 'The General category does not exist.';
    end if;
  end if;

  select category.is_closed
    into topic_is_closed
    from public.comment_categories as category
    where category.id = new.category_id
    for share;
  if not found then
    raise exception using
      errcode = '23503',
      message = 'The selected topic does not exist.';
  end if;
  if topic_is_closed then
    raise exception using
      errcode = 'P0001',
      message = 'This topic is closed. You can read its messages, but cannot post.';
  end if;

  if new.reply_to is not null then
    select comment.category_id
      into parent_category_id
      from public.comments as comment
      where comment.id = new.reply_to;
    if not found or parent_category_id <> new.category_id then
      raise exception using
        errcode = '23514',
        message = 'Replies must stay in the same category as their parent.';
    end if;
  end if;

  select cooldown.last_message_at
    into last_message_at
    from public.comment_user_cooldowns as cooldown
    where cooldown.user_id = new.author_id;

  if last_message_at is not null
    and current_time_value < last_message_at + interval '3 seconds'
  then
    raise exception using
      errcode = 'P0001',
      message = 'Wait 3 seconds between messages.';
  end if;

  insert into public.comment_user_cooldowns (user_id, last_message_at)
  values (new.author_id, current_time_value)
  on conflict (user_id) do update
  set last_message_at = excluded.last_message_at;

  new.created_at := current_time_value;
  return new;
end;
$$;

create function public.set_comment_category_closed(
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

revoke all on function public.set_comment_category_closed(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.set_comment_category_closed(uuid, boolean)
  to authenticated;

create function public.delete_comment_category(target_category_id uuid)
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
      message = 'Sign in to delete a topic.';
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

  if lower(topic_name) = 'general' then
    raise exception using
      errcode = '42501',
      message = 'The General topic cannot be deleted.';
  end if;

  select exists (
    select 1
    from public.comment_admins as admin
    where admin.user_id = authenticated_user_id
  )
  into is_site_owner;

  if not is_site_owner
    and topic_creator_id is distinct from authenticated_user_id
  then
    raise exception using
      errcode = '42501',
      message = 'Only the topic creator or site owner can delete this topic.';
  end if;

  delete from public.comments
  where category_id = target_category_id;
  delete from public.comment_categories
  where id = target_category_id;

  return true;
end;
$$;

revoke all on function public.delete_comment_category(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_comment_category(uuid)
  to authenticated;
