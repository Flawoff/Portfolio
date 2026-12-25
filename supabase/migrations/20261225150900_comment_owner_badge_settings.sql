create table public.comment_role_badges (
  role text primary key
    check (role = 'owner'),
  label text not null
    check (
      label = btrim(label)
      and char_length(label) between 1 and 24
    ),
  color text not null
    check (color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);

alter table public.comment_role_badges enable row level security;

revoke all on public.comment_role_badges
  from public, anon, authenticated;
grant select on public.comment_role_badges
  to anon, authenticated;
grant update on public.comment_role_badges
  to authenticated;
grant all on public.comment_role_badges
  to service_role;

create policy "Comment role badges are publicly readable"
  on public.comment_role_badges for select
  using (true);

create policy "Only comment admins can update role badges"
  on public.comment_role_badges for update to authenticated
  using (
    role = 'owner'
    and exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  )
  with check (role = 'owner');

insert into public.comment_role_badges (role, label, color)
values ('owner', 'Owner', '#4AA3DF');

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'comment_role_badges'
  ) then
    alter publication supabase_realtime
      add table public.comment_role_badges;
  end if;
end
$$;
