alter table public.comment_tags
  add column color text not null default '#4AA3DF'
  constraint comment_tags_color_hex_check
  check (color ~ '^#[0-9A-Fa-f]{6}$');
