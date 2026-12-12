-- For projects where the API reports "permission denied for table ...": newer Supabase projects do not grant table
-- access to the API roles automatically. Row Level Security still decides which rows are visible or writable.
-- New projects do not need this (schema.sql already includes it). Safe to run twice.

grant usage on schema public to anon, authenticated;
grant select on profiles, categories, groups, group_members, posts, comments, likes, activities, post_previews, category_counts, tag_counts to anon, authenticated;
grant insert, update, delete on profiles, categories, groups, group_members, posts, comments, likes, activities, post_previews to authenticated;
