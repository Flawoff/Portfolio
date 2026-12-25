drop policy "Signed-in users can post comments and one-level replies"
  on public.comments;

create policy "Signed-in users can post nested replies"
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      reply_to is null
      or (
        reply_to <> id
        and exists (
          select 1
          from public.comments as parent
          where parent.id = comments.reply_to
        )
      )
    )
  );
