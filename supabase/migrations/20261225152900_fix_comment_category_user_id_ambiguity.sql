create or replace function public.create_comment_category(category_name text)
returns table (
  category_id uuid,
  created_name text,
  creator_id uuid,
  category_created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  authenticated_user_id uuid := auth.uid();
  cleaned_name text := btrim(category_name);
  last_created_at timestamptz;
  created_id uuid;
  created_at_value timestamptz;
  current_time_value timestamptz;
begin
  if authenticated_user_id is null then
    raise exception using
      errcode = '42501',
      message = 'Sign in to create a category.';
  end if;

  if cleaned_name is null or char_length(cleaned_name) not between 1 and 32 then
    raise exception using
      errcode = '22023',
      message = 'Category names must be 1–32 characters.';
  end if;

  perform 1
  from public.profiles
  where id = authenticated_user_id
  for update;
  if not found then
    raise exception using
      errcode = '23503',
      message = 'The account profile does not exist.';
  end if;

  current_time_value := clock_timestamp();
  select cooldown.last_category_at
    into last_created_at
    from public.comment_user_cooldowns as cooldown
    where cooldown.user_id = authenticated_user_id;

  if last_created_at is not null
    and current_time_value < last_created_at + interval '5 minutes'
  then
    raise exception using
      errcode = 'P0001',
      message = 'Wait 5 minutes between creating categories.';
  end if;

  insert into public.comment_categories (name, created_by, created_at)
  values (cleaned_name, authenticated_user_id, current_time_value)
  returning id, created_at into created_id, created_at_value;

  insert into public.comment_user_cooldowns (user_id, last_category_at)
  values (authenticated_user_id, current_time_value)
  on conflict (user_id) do update
  set last_category_at = excluded.last_category_at;

  return query
  select created_id, cleaned_name, authenticated_user_id, created_at_value;
end;
$$;
