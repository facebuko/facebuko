-- Upgrade for projects created from the earlier db/schema.sql:
-- adds post types (photo, gallery, video, music, check-in, friend) and their media.
-- Safe to run once. New projects do not need this (schema.sql already includes it).

alter table posts alter column body set default '';

alter table posts
  add column if not exists kind  text  not null default 'status'
    check (kind in ('status', 'photo', 'gallery', 'video', 'music', 'checkin', 'friend')),
  add column if not exists media jsonb not null default '{}'::jsonb;

create or replace function cleanup_friend_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where kind = 'friend' and media ->> 'friend_id' = old.id::text;
  return old;
end $$;

drop trigger if exists profiles_cleanup on profiles;
create trigger profiles_cleanup after delete on profiles for each row execute function cleanup_friend_posts();
