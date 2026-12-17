-- Add Avatar update posts, which also replace the author's profile picture.
alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'avatar', 'gallery', 'carousel', 'video', 'music', 'activity', 'checkin', 'milestone', 'friend', 'follow', 'join', 'share'));
