create table public.comment_tags (
  id uuid primary key default gen_random_uuid(),
  label text not null
    check (label = btrim(label) and char_length(label) between 1 and 24),
  created_at timestamptz not null default now()
);

create unique index comment_tags_label_ci_unique
  on public.comment_tags (lower(btrim(label)));

create table public.comment_user_tags (
  user_id uuid primary key
    references public.profiles (id) on delete cascade,
  tag_id uuid not null
    references public.comment_tags (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.comment_tags enable row level security;
alter table public.comment_user_tags enable row level security;

revoke all on public.comment_tags, public.comment_user_tags
  from public, anon, authenticated;
grant select on public.comment_tags, public.comment_user_tags
  to anon, authenticated;
grant insert, update, delete on public.comment_tags, public.comment_user_tags
  to authenticated;
grant all on public.comment_tags, public.comment_user_tags to service_role;

create policy "Comment tags are publicly readable"
  on public.comment_tags for select
  using (true);

create policy "Only comment admins can create tags"
  on public.comment_tags for insert to authenticated
  with check (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Only comment admins can rename tags"
  on public.comment_tags for update to authenticated
  using (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Only comment admins can delete tags"
  on public.comment_tags for delete to authenticated
  using (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Comment user tags are publicly readable"
  on public.comment_user_tags for select
  using (true);

create policy "Only comment admins can assign tags"
  on public.comment_user_tags for insert to authenticated
  with check (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Only comment admins can change tag assignments"
  on public.comment_user_tags for update to authenticated
  using (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Only comment admins can remove tag assignments"
  on public.comment_user_tags for delete to authenticated
  using (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

insert into public.comment_tags (label)
values ('QA Tester')
on conflict do nothing;

insert into public.comment_user_tags (user_id, tag_id)
select profile.id, tag.id
from public.profiles as profile
cross join public.comment_tags as tag
where lower(profile.username) = 'd_avidos'
  and lower(tag.label) = 'qa tester'
on conflict (user_id) do update
  set tag_id = excluded.tag_id;

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'comment_tags'
    ) then
      alter publication supabase_realtime add table public.comment_tags;
    end if;
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'comment_user_tags'
    ) then
      alter publication supabase_realtime add table public.comment_user_tags;
    end if;
  end if;
end
$$;
