alter table public.comments
  add column reply_to uuid
  constraint comments_reply_to_fkey
  references public.comments (id)
  on delete set null;

create index comments_reply_to_idx on public.comments (reply_to);

drop policy "Signed-in users can post as themselves"
  on public.comments;

create policy "Signed-in users can post comments and one-level replies"
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      reply_to is null
      or exists (
        select 1
        from public.comments as parent
        where parent.id = comments.reply_to
          and parent.reply_to is null
      )
    )
  );
