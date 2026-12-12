-- Upgrade for projects that already ran 008_feeling_kind.sql:
-- allows the "carousel" post type (media.images = 2 to 24 links, media.shape = square | portrait | landscape).
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'gallery', 'carousel', 'video', 'music', 'checkin', 'milestone', 'friend', 'join', 'share'));
