create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,24}$'),
  created_at timestamptz not null default now()
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null
    constraint comments_author_id_fkey references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create table public.comment_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.comments enable row level security;
alter table public.comment_admins enable row level security;

revoke all on public.profiles, public.comments, public.comment_admins
  from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.profiles, public.comments to anon, authenticated;
grant insert, delete on public.comments to authenticated;
grant select on public.comment_admins to authenticated;
grant all on public.profiles, public.comments, public.comment_admins to service_role;

create policy "Profiles are publicly readable"
  on public.profiles for select
  using (true);

create policy "Comments are publicly readable"
  on public.comments for select
  using (true);

create policy "Signed-in users can post as themselves"
  on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()));

create policy "Only comment admins can delete comments"
  on public.comments for delete to authenticated
  using (
    exists (
      select 1
      from public.comment_admins
      where user_id = (select auth.uid())
    )
  );

create policy "Users can see their own admin role"
  on public.comment_admins for select to authenticated
  using (user_id = (select auth.uid()));

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'comments'
  ) then
    alter publication supabase_realtime add table public.comments;
  end if;
end
$$;
