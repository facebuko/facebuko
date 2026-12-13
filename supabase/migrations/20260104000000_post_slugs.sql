-- Readable post addresses and SEO titles.
-- seo_title: the title used in search results and link previews. When a post has no title of its own it is built
--            on save as "<author> <what they did> <first sentence>", e.g. "Maria Santos posted an update: Coffee is life".
-- slug:      the address /p/<slug> (the same post is also reachable at /p/<post id>, which redirects to the slug).
-- title:     the optional heading shown on the post itself (older projects may not have this column yet).
-- Run it, then in the app: Admin -> Data -> "Create link previews for all posts" fills these in for existing posts.
-- Safe to run twice.

alter table posts
  add column if not exists title     text,
  add column if not exists seo_title text,
  add column if not exists slug      text;
create unique index if not exists posts_slug_key on posts (slug) where slug is not null;

alter table post_previews add column if not exists slug text;
create unique index if not exists post_previews_slug_key on post_previews (slug) where slug is not null;
