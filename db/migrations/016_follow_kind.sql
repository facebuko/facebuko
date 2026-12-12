-- Upgrade for projects that already ran 015_profile_cover.sql:
-- allows the "follow" post type (media.follow_id = the profile being followed) and
-- removes those posts when the followed profile is deleted.
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'gallery', 'carousel', 'video', 'music', 'checkin', 'milestone', 'friend', 'follow', 'join', 'share'));

create or replace function cleanup_friend_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where (kind = 'friend' and media ->> 'friend_id' = old.id::text) or (kind = 'follow' and media ->> 'follow_id' = old.id::text) or (kind = 'wrote' and media ->> 'to_id' = old.id::text);
  update posts set mentions = array_remove(mentions, old.id) where mentions @> array[old.id];
  return old;
end $$;
