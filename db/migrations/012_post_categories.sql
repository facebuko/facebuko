-- Upgrade for projects that already ran 011_uploaded_activity.sql:
-- a post can be in several categories. posts.category_ids holds all of them
-- (category_id stays as the first, primary one) and category_counts counts each.
-- New projects do not need this (schema.sql already includes it).

alter table posts add column if not exists category_ids uuid[] not null default '{}';
update posts set category_ids = array[category_id] where category_id is not null and cardinality(category_ids) = 0;

create or replace view category_counts with (security_invoker = true) as
  select cid as category_id, count(*)::int as total
  from posts, unnest(category_ids) as cid
  where cid in (select id from categories)
  group by cid;
