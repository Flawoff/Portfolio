create table public.blocked_terms (
  scope text not null check (scope in ('nickname', 'comment')),
  term text not null check (term ~ '^[[:alnum:]]+$'),
  primary key (scope, term)
);

revoke all on public.blocked_terms from public, anon, authenticated, service_role;

insert into public.blocked_terms (scope, term) values
  ('nickname', 'bitch'),
  ('nickname', 'bitches'),
  ('nickname', 'bastard'),
  ('nickname', 'bastards'),
  ('nickname', 'fuck'),
  ('nickname', 'fucked'),
  ('nickname', 'fucker'),
  ('nickname', 'fuckers'),
  ('nickname', 'fucking'),
  ('nickname', 'motherfucker'),
  ('nickname', 'motherfuckers'),
  ('nickname', 'sonofabitch'),
  ('nickname', 'shit'),
  ('nickname', 'shits'),
  ('nickname', 'shitty'),
  ('nickname', 'bullshit'),
  ('nickname', 'asshole'),
  ('nickname', 'assholes'),
  ('nickname', 'dick'),
  ('nickname', 'dicks'),
  ('nickname', 'cunt'),
  ('nickname', 'cunts'),
  ('nickname', 'cock'),
  ('nickname', 'cocks'),
  ('nickname', 'pussy'),
  ('nickname', 'pussies'),
  ('comment', 'bitch'),
  ('comment', 'bitches'),
  ('comment', 'bastard'),
  ('comment', 'bastards'),
  ('comment', 'fuck'),
  ('comment', 'fucked'),
  ('comment', 'fucker'),
  ('comment', 'fuckers'),
  ('comment', 'fucking'),
  ('comment', 'motherfucker'),
  ('comment', 'motherfuckers'),
  ('comment', 'sonofabitch'),
  ('comment', 'shit'),
  ('comment', 'shits'),
  ('comment', 'shitty'),
  ('comment', 'bullshit'),
  ('comment', 'asshole'),
  ('comment', 'assholes'),
  ('comment', 'dick'),
  ('comment', 'dicks'),
  ('comment', 'cunt'),
  ('comment', 'cunts'),
  ('comment', 'cock'),
  ('comment', 'cocks'),
  ('comment', 'pussy'),
  ('comment', 'pussies'),
  ('comment', 'бля'),
  ('comment', 'блядь'),
  ('comment', 'бляд'),
  ('comment', 'блять'),
  ('comment', 'бляди'),
  ('comment', 'блядский'),
  ('comment', 'блядство'),
  ('comment', 'хуй'),
  ('comment', 'нахуй'),
  ('comment', 'похуй'),
  ('comment', 'хуя'),
  ('comment', 'хуе'),
  ('comment', 'хуи'),
  ('comment', 'хую'),
  ('comment', 'хуев'),
  ('comment', 'хуево'),
  ('comment', 'хуевый'),
  ('comment', 'хуевая'),
  ('comment', 'хуйня'),
  ('comment', 'хуями'),
  ('comment', 'пизда'),
  ('comment', 'пизде'),
  ('comment', 'пизду'),
  ('comment', 'пизды'),
  ('comment', 'пиздец'),
  ('comment', 'пиздеть'),
  ('comment', 'пиздит'),
  ('comment', 'пиздишь'),
  ('comment', 'пиздой'),
  ('comment', 'пиздеж'),
  ('comment', 'ебать'),
  ('comment', 'ебу'),
  ('comment', 'ебет'),
  ('comment', 'ебал'),
  ('comment', 'ебала'),
  ('comment', 'ебали'),
  ('comment', 'ебись'),
  ('comment', 'ебаный'),
  ('comment', 'ебанный'),
  ('comment', 'ебанутый'),
  ('comment', 'заебал'),
  ('comment', 'заебись'),
  ('comment', 'заебало'),
  ('comment', 'наебал'),
  ('comment', 'выебал'),
  ('comment', 'уебок'),
  ('comment', 'сука'),
  ('comment', 'суки'),
  ('comment', 'суку'),
  ('comment', 'сукой'),
  ('comment', 'сучка'),
  ('comment', 'сучки'),
  ('comment', 'мудак'),
  ('comment', 'мудаки'),
  ('comment', 'мудила'),
  ('comment', 'долбоеб'),
  ('comment', 'гандон'),
  ('comment', 'говно'),
  ('comment', 'говнюк'),
  ('comment', 'говнючий');

create function public.reject_blocked_text()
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

revoke all on function public.reject_blocked_text() from public, anon, authenticated;

create trigger reject_blocked_nickname
before insert on public.profiles
for each row execute function public.reject_blocked_text();

create trigger reject_blocked_comment
before insert on public.comments
for each row execute function public.reject_blocked_text();
