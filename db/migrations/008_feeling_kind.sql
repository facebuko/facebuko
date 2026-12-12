-- Upgrade for projects that already ran 007_comment_gifs.sql:
-- allows the "feeling" post type ("X is feeling happy"; media.feeling is an id from a fixed list).
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'gallery', 'video', 'music', 'checkin', 'milestone', 'friend', 'join', 'share'));
