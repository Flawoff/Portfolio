alter table public.comment_user_tags
  drop constraint comment_user_tags_pkey;

alter table public.comment_user_tags
  add constraint comment_user_tags_pkey primary key (user_id, tag_id);

revoke insert, update, delete on public.comment_user_tags from authenticated;

drop policy "Only comment admins can assign tags"
  on public.comment_user_tags;
drop policy "Only comment admins can change tag assignments"
  on public.comment_user_tags;
drop policy "Only comment admins can remove tag assignments"
  on public.comment_user_tags;

create function public.set_comment_user_tags(
  target_user_id uuid,
  tag_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_tag_ids uuid[] := coalesce(tag_ids, array[]::uuid[]);
begin
  if not exists (
    select 1
    from public.comment_admins
    where user_id = auth.uid()
  ) then
    raise exception using
      errcode = '42501',
      message = 'Only comment admins can assign tags.';
  end if;

  perform 1
  from public.profiles
  where id = target_user_id
  for update;
  if not found then
    raise exception using
      errcode = '23503',
      message = 'The target user does not exist.';
  end if;

  if cardinality(selected_tag_ids) > 3 then
    raise exception using
      errcode = '23514',
      message = 'A user can have at most 3 tags.';
  end if;

  if exists (
    select selected.tag_id
    from unnest(selected_tag_ids) as selected(tag_id)
    group by selected.tag_id
    having count(*) > 1
  ) then
    raise exception using
      errcode = '22023',
      message = 'The tag list contains duplicates.';
  end if;

  if exists (
    select 1
    from unnest(selected_tag_ids) as selected(tag_id)
    left join public.comment_tags as tags
      on tags.id = selected.tag_id
    where tags.id is null
  ) then
    raise exception using
      errcode = '23503',
      message = 'One or more selected tags do not exist.';
  end if;

  delete from public.comment_user_tags
  where user_id = target_user_id;

  insert into public.comment_user_tags (user_id, tag_id)
  select target_user_id, selected.tag_id
  from unnest(selected_tag_ids) as selected(tag_id);
end;
$$;

revoke all on function public.set_comment_user_tags(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.set_comment_user_tags(uuid, uuid[])
  to authenticated;
