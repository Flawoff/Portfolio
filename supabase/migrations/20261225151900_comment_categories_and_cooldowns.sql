create table public.comment_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (name = btrim(name) and char_length(name) between 1 and 32),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index comment_categories_name_ci_unique
  on public.comment_categories (lower(btrim(name)));

insert into public.comment_categories (name)
values ('General');

alter table public.comment_categories enable row level security;

revoke all on public.comment_categories
  from public, anon, authenticated;
grant select on public.comment_categories to anon, authenticated;
grant all on public.comment_categories to service_role;

create policy "Comment categories are publicly readable"
  on public.comment_categories for select
  using (true);

alter table public.comments
  add column category_id uuid;

update public.comments
set category_id = category.id
from public.comment_categories as category
where lower(category.name) = 'general';

alter table public.comments
  alter column category_id set not null;

alter table public.comments
  add constraint comments_category_id_fkey
  foreign key (category_id)
  references public.comment_categories (id)
  on delete restrict;

create index comments_category_created_at_idx
  on public.comments (category_id, created_at desc);

create index comments_author_created_at_idx
  on public.comments (author_id, created_at desc);

create table public.comment_user_cooldowns (
  user_id uuid primary key
    references public.profiles (id) on delete cascade,
  last_message_at timestamptz,
  last_category_at timestamptz
);

alter table public.comment_user_cooldowns enable row level security;
revoke all on public.comment_user_cooldowns
  from public, anon, authenticated;
grant all on public.comment_user_cooldowns to service_role;

create function public.get_comment_message_cooldown()
returns table (next_message_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select cooldown.last_message_at + interval '3 seconds'
  from public.comment_user_cooldowns as cooldown
  where cooldown.user_id = auth.uid()
    and cooldown.last_message_at is not null;
$$;

revoke all on function public.get_comment_message_cooldown()
  from public, anon, authenticated;
grant execute on function public.get_comment_message_cooldown()
  to authenticated;

create or replace function public.reject_blocked_text()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  text_scope text;
  source_text text;
  words text[];
  candidate text;
  max_term_length integer;
  start_index integer;
  end_index integer;
begin
  if tg_table_name = 'profiles' then
    text_scope := 'nickname';
    source_text := new.username;
  elsif tg_table_name = 'comment_categories' then
    text_scope := 'comment';
    source_text := new.name;
  else
    text_scope := 'comment';
    source_text := new.body;
  end if;

  words := array_remove(
    regexp_split_to_array(
      replace(lower(source_text), 'ё', 'е'),
      '[^[:alnum:]]+'
    ),
    ''
  );
  select coalesce(max(char_length(term)), 0)
    into max_term_length
    from public.blocked_terms
    where scope = text_scope;

  for start_index in 1..coalesce(array_length(words, 1), 0) loop
    candidate := '';
    for end_index in start_index..array_length(words, 1) loop
      candidate := candidate || words[end_index];
      if char_length(candidate) > max_term_length then
        exit;
      end if;
      if exists (
        select 1
        from public.blocked_terms
        where scope = text_scope
          and term = candidate
      ) then
        raise exception using
          errcode = '23514',
          message = 'Text contains a blocked term.';
      end if;
    end loop;
  end loop;

  return new;
end;
$$;

create trigger reject_blocked_category_name
before insert on public.comment_categories
for each row execute function public.reject_blocked_text();

create function public.create_comment_category(category_name text)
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

revoke all on function public.create_comment_category(text)
  from public, anon, authenticated;
grant execute on function public.create_comment_category(text)
  to authenticated;

create function public.enforce_comment_cooldowns()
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

revoke all on function public.enforce_comment_cooldowns()
  from public, anon, authenticated;

create trigger enforce_comment_cooldowns
before insert on public.comments
for each row execute function public.enforce_comment_cooldowns();

drop policy "Signed-in users can post nested replies"
  on public.comments;

create policy "Signed-in users can post in categories"
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.comment_categories as category
      where category.id = comments.category_id
    )
    and (
      reply_to is null
      or exists (
        select 1
        from public.comments as parent
        where parent.id = comments.reply_to
          and parent.category_id = comments.category_id
      )
    )
  );

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'comment_categories'
  ) then
    alter publication supabase_realtime
      add table public.comment_categories;
  end if;
end
$$;
