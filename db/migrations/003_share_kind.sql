-- Upgrade for projects that already ran 002_post_kinds.sql:
-- allows the "share" post type ("X shared a photo from <source>").
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'photo', 'gallery', 'video', 'music', 'checkin', 'friend', 'share'));
