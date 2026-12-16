-- Add Facebook-style Activity posts with an action and object/place in media.
alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'gallery', 'carousel', 'video', 'music', 'activity', 'checkin', 'milestone', 'friend', 'follow', 'join', 'share'));
