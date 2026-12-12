-- Upgrade for projects that already ran 004_groups_pages_quote.sql:
-- allows the "milestone" post type (a life event: title, category, date, place, optional photo).
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'quote', 'photo', 'gallery', 'video', 'music', 'checkin', 'milestone', 'friend', 'join', 'share'));
