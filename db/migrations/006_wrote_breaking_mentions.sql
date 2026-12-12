-- Upgrade for projects that already ran 005_milestone_kind.sql:
--  * "wrote" posts ("Maria > Juan": a post written to a profile or a group);
--  * "breaking" posts (square Breaking News art card);
--  * @mentions: posts.mentions lists the people and pages tagged in the text.
-- New projects do not need this (schema.sql already includes it).

alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'wrote', 'quote', 'breaking', 'photo', 'gallery', 'video', 'music', 'checkin', 'milestone', 'friend', 'join', 'share'));

alter table posts add column if not exists mentions uuid[] not null default '{}';
create index if not exists posts_mentions_idx on posts using gin (mentions);

-- Index mentions for existing posts (handles written as @handle in the text).
update posts p
   set mentions = coalesce((
     select array_agg(distinct pr.id)
       from profiles pr
      where p.body ~* ('(^|[^[:alnum:]_])@' || pr.handle || '([^[:alnum:]_]|$)')
   ), '{}');

-- Deleting a profile or group also removes posts written to it, and untags the profile elsewhere.
create or replace function cleanup_friend_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where (kind = 'friend' and media ->> 'friend_id' = old.id::text) or (kind = 'wrote' and media ->> 'to_id' = old.id::text);
  update posts set mentions = array_remove(mentions, old.id) where mentions @> array[old.id];
  return old;
end $$;

create or replace function cleanup_group_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where (kind = 'join' and media ->> 'group_id' = old.id::text) or (kind = 'wrote' and media ->> 'to_id' = old.id::text);
  return old;
end $$;
