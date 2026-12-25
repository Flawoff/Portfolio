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
