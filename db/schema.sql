-- Facebuko schema for Supabase (PostgreSQL).
-- Mirrors the tables used by js/db/local.js, so porting is: run this file in the
-- Supabase SQL editor, set FB.config.backend = 'supabase' and add your keys.

create extension if not exists pgcrypto;

-- Actors: people and pages share one table. (Groups are separate: see `groups` below.)
create table profiles (
  id           uuid primary key default gen_random_uuid(),
  handle       text not null unique check (handle ~ '^[a-z0-9_]{2,30}$'),
  display_name text not null,
  kind         text not null default 'person' check (kind in ('person', 'page')),
  tagline      text,
  bio          text,
  location     text,
  website      text,
  avatar_class smallint not null default 1 check (avatar_class between 1 and 8),
  cover_class  smallint not null default 1 check (cover_class between 1 and 8),
  photo        text check (photo is null or photo ~ '^data:image/(png|jpeg|webp|gif);'),
  photo_source text,
  cover        text check (cover is null or cover ~ '^data:image/(png|jpeg|webp|gif);'), -- wide banner photo on the profile page
  cover_source text,
  pokes        integer not null default 0, -- only poke_profile() (below) changes it
  created_at   timestamptz not null default now()
);

create table categories (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  created_at timestamptz not null default now()
);

-- Groups are not profiles or pages: they collect people and pages as members.
-- A group's page shows a feed of its members' posts. A profile can be in many groups.
create table groups (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null,
  tagline      text,
  bio          text,
  location     text,
  avatar_class smallint not null default 1 check (avatar_class between 1 and 8),
  cover_class  smallint not null default 1 check (cover_class between 1 and 8),
  photo        text check (photo is null or photo ~ '^data:image/(png|jpeg|webp|gif);'),
  photo_source text,
  cover        text check (cover is null or cover ~ '^data:image/(png|jpeg|webp|gif);'),
  cover_source text,
  created_at   timestamptz not null default now()
);

create table group_members (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references groups (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, profile_id)
);
create index group_members_profile_idx on group_members (profile_id);

create table posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references profiles (id) on delete cascade,
  category_id uuid references categories (id) on delete set null, -- the first (primary) category
  category_ids uuid[] not null default '{}', -- every category of the post (includes category_id)
  title       text,                       -- optional heading shown on the post
  seo_title   text,                       -- title for search results and link previews (built on save when title is empty)
  slug        text,                       -- readable address: /p/<slug> (/p/<post id> redirects to it)
  body        text not null default '',  -- Facebuko markup (see js/markup.js); may be empty for media posts
  tags        text[] not null default '{}',
  -- Post type. photo/avatar/gallery: media.images; avatar also updates the author's profile picture;
  -- video: media.provider/ref/orientation
  -- (embeds only, nothing is uploaded); music: media.title/artist/album/cover/audio_url/link;
  -- checkin: media.place/address; friend: media.friend_id ("X added Y as a friend");
  -- share: media.what/url/source/title/excerpt/images ("X shared a photo from <source>");
  -- quote: media.text/by/bg (short text on a colored background);
  -- milestone: media.title/category/when/place/image (a life event; the story is the post body);
  -- join: media.group_id ("X joined the <group> group");
  -- feeling: media.feeling, an id from a fixed list in js/media.js ("X is ðŸ˜Š feeling happy");
  -- activity: media.action/object ("X is watching <object>" or "X is traveling to <place>");
  -- carousel: media.images (2 to 24 links) + media.shape (square | portrait | landscape thumbnail frame).
  kind        text not null default 'status' check (kind in ('status', 'feeling', 'wrote', 'quote', 'breaking', 'photo', 'avatar', 'gallery', 'carousel', 'video', 'music', 'activity', 'checkin', 'milestone', 'friend', 'follow', 'join', 'share')),
  media       jsonb not null default '{}'::jsonb,
  -- Profiles (people and pages) tagged with @handle in the text; the tagged profile's timeline shows the post.
  mentions    uuid[] not null default '{}',
  -- Counters for visitors who are not signed in; only track_post() (below) changes them.
  views         integer not null default 0,
  shares        integer not null default 0,
  visitor_likes integer not null default 0, -- no longer used (replaced by hahas)
  hahas         integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index posts_created_at_idx on posts (created_at desc);
create unique index posts_slug_key on posts (slug) where slug is not null;
create index posts_author_idx on posts (author_id);
create index posts_tags_idx on posts using gin (tags);
create index posts_mentions_idx on posts using gin (mentions);

-- Replies are comments with a parent_id.
create table comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references posts (id) on delete cascade,
  author_id  uuid not null references profiles (id) on delete cascade,
  parent_id  uuid references comments (id) on delete cascade,
  body       text not null default '',  -- may be empty when the comment is only a GIF
  gif_url    text not null default '',  -- optional direct link to a GIF (not uploaded)
  gif_alt    text not null default '',  -- describes the GIF (required when gif_url is set; shown as "*<alt>* [GIF]" in shared stories)
  image_url  text not null default '',  -- optional photo: an https link or a small uploaded image (data URL)
  image_source text not null default '', -- optional credit for the photo (https link or a link on this site)
  created_at timestamptz not null default now()
);
create index comments_post_idx on comments (post_id);

-- Likes target either a post or a comment, so target_id has no foreign key;
-- the trigger below cleans up orphans.
create table likes (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id   uuid not null,
  created_at  timestamptz not null default now(),
  unique (profile_id, target_type, target_id)
);
create index likes_target_idx on likes (target_type, target_id);

create table activities (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid not null references profiles (id) on delete cascade,
  verb        text not null check (verb in ('posted', 'commented', 'replied', 'liked', 'cited', 'uploaded', 'cover')),
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id   uuid not null,
  post_id     uuid references posts (id) on delete cascade, -- null for profile activities such as "uploaded"
  source_url  text,
  created_at  timestamptz not null default now()
);
create index activities_created_at_idx on activities (created_at desc);

create or replace function cleanup_target() returns trigger
language plpgsql as $$
begin
  delete from likes      where target_id = old.id;
  delete from activities where target_id = old.id;
  return old;
end $$;

create trigger posts_cleanup    after delete on posts    for each row execute function cleanup_target();
create trigger comments_cleanup after delete on comments for each row execute function cleanup_target();

-- "X added Y as a friend" posts disappear when Y's profile is deleted.
create or replace function cleanup_friend_posts() returns trigger
language plpgsql as $$
begin
  -- "X added Y as a friend" and "X > Y" (wrote to Y) posts disappear with Y; Y is also untagged elsewhere.
  delete from posts where (kind = 'friend' and media ->> 'friend_id' = old.id::text) or (kind = 'follow' and media ->> 'follow_id' = old.id::text) or (kind = 'wrote' and media ->> 'to_id' = old.id::text);
  update posts set mentions = array_remove(mentions, old.id) where mentions @> array[old.id];
  return old;
end $$;

create trigger profiles_cleanup after delete on profiles for each row execute function cleanup_friend_posts();

-- "X joined the <group> group" posts disappear when the group is deleted.
create or replace function cleanup_group_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where (kind = 'join' and media ->> 'group_id' = old.id::text) or (kind = 'wrote' and media ->> 'to_id' = old.id::text);
  return old;
end $$;

create trigger groups_cleanup after delete on groups for each row execute function cleanup_group_posts();

-- Aggregates used by the sidebars. security_invoker makes them respect the
-- caller's Row Level Security instead of bypassing it.
create view category_counts with (security_invoker = true) as
  select cid as category_id, count(*)::int as total
  from posts, unnest(category_ids) as cid
  where cid in (select id from categories)
  group by cid;

create view tag_counts with (security_invoker = true) as
  select tag, count(*)::int as total from posts, unnest(tags) as tag group by tag;

-- ---------------------------------------------------------------------------
-- Security: public read-only, administrator-only writes.
--
-- Passwords are handled entirely by Supabase Auth (bcrypt hashes in
-- auth.users, which the API never exposes). The browser only holds the public
-- anon key, so EVERYTHING below is what actually protects your data.
-- ---------------------------------------------------------------------------

-- Administrators are rows in this table. With RLS enabled and no policies, the
-- API cannot read or change it; only is_admin() (security definer) looks at it.
create table admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table admins enable row level security;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function is_admin() from public;
grant execute on function is_admin() to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'categories', 'groups', 'group_members', 'posts', 'comments', 'likes', 'activities'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
    execute format('create policy "admin insert" on %I for insert to authenticated with check (is_admin())', t);
    execute format('create policy "admin update" on %I for update to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('create policy "admin delete" on %I for delete to authenticated using (is_admin())', t);
  end loop;
end $$;

-- Link previews (Open Graph): the admin's browser draws each post's 1200x630 cover when the post is saved, uploads it
-- to the public "og" bucket and records what crawlers need here. /p/<post id> (worker/index.js) reads this row.
create table post_previews (
  post_id       uuid primary key references posts (id) on delete cascade,
  author_handle text not null,
  title         text not null,
  description   text not null,
  image_path    text not null, -- object name inside the "og" bucket, e.g. <post id>.jpg
  slug          text,          -- the post's readable address, /p/<slug>
  updated_at    timestamptz not null default now()
);

alter table post_previews enable row level security;
create unique index post_previews_slug_key on post_previews (slug) where slug is not null;
create policy "public read" on post_previews for select to anon, authenticated using (true);
create policy "admin insert" on post_previews for insert to authenticated with check (is_admin());
create policy "admin update" on post_previews for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on post_previews for delete to authenticated using (is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('og', 'og', true, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

create policy "og read"         on storage.objects for select to anon, authenticated using (bucket_id = 'og');
create policy "og admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'og' and public.is_admin());
create policy "og admin update" on storage.objects for update to authenticated using (bucket_id = 'og' and public.is_admin()) with check (bucket_id = 'og' and public.is_admin());
create policy "og admin delete" on storage.objects for delete to authenticated using (bucket_id = 'og' and public.is_admin());

-- The same for a profile page: /u/<handle>, cover stored as profile-<profile id>.jpg in the "og" bucket.
create table profile_previews (
  profile_id  uuid primary key references profiles (id) on delete cascade,
  handle      text not null,
  title       text not null,
  description text not null,
  image_path  text not null,
  updated_at  timestamptz not null default now()
);

alter table profile_previews enable row level security;
create unique index profile_previews_handle_key on profile_previews (handle);
create policy "public read" on profile_previews for select to anon, authenticated using (true);
create policy "admin insert" on profile_previews for insert to authenticated with check (is_admin());
create policy "admin update" on profile_previews for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on profile_previews for delete to authenticated using (is_admin());
grant select on profile_previews to anon, authenticated;
grant insert, update, delete on profile_previews to authenticated;

-- The same for a group page: /g/<address>, cover stored as group-<group id>.jpg in the "og" bucket.
create table group_previews (
  group_id    uuid primary key references groups (id) on delete cascade,
  slug        text not null,
  title       text not null,
  description text not null,
  image_path  text not null,
  updated_at  timestamptz not null default now()
);

alter table group_previews enable row level security;
create unique index group_previews_slug_key on group_previews (slug);
create policy "public read" on group_previews for select to anon, authenticated using (true);
create policy "admin insert" on group_previews for insert to authenticated with check (is_admin());
create policy "admin update" on group_previews for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on group_previews for delete to authenticated using (is_admin());
grant select on group_previews to anon, authenticated;
grant insert, update, delete on group_previews to authenticated;

-- Views, Hahas and shares from visitors who are not signed in: the browser sends a random visitor id to track_post(),
-- which de-duplicates (one view and one share per visitor per post per day, one Haha per visitor) and bumps the counters.
create table post_visitors (
  post_id    uuid not null references posts (id) on delete cascade,
  visitor_id text not null check (char_length(visitor_id) between 16 and 64),
  kind       text not null check (kind in ('view', 'like', 'share', 'haha')),
  day        date not null, -- Hahas use a fixed day, so a visitor reacts to a post once
  primary key (post_id, visitor_id, kind, day)
);
alter table post_visitors enable row level security; -- no policies: only track_post() reads or writes it
revoke all on post_visitors from anon, authenticated;

create or replace function track_post(p_post_id uuid, p_visitor text, p_kind text) returns json
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  r record;
begin
  if p_kind not in ('view', 'haha', 'unhaha', 'share') then raise exception 'Unknown kind'; end if;
  if p_visitor is null or char_length(p_visitor) not between 16 and 64 then raise exception 'Unknown visitor'; end if;

  if p_kind = 'unhaha' then
    delete from post_visitors where post_id = p_post_id and visitor_id = p_visitor and kind = 'haha';
    get diagnostics n = row_count;
    if n > 0 then update posts set hahas = greatest(hahas - 1, 0) where id = p_post_id; end if;
  else
    if p_kind = 'view' then
      -- A view is a page view, not a unique visitor: every load counts.
      update posts set views = views + 1 where id = p_post_id;
    else
    insert into post_visitors (post_id, visitor_id, kind, day)
    values (p_post_id, p_visitor, p_kind, case when p_kind = 'haha' then date '2000-01-01' else current_date end)
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      update posts set
        hahas  = hahas  + case when p_kind = 'haha'  then 1 else 0 end,
        shares = shares + case when p_kind = 'share' then 1 else 0 end
      where id = p_post_id;
    end if;
    end if;
  end if;

  select views, shares, hahas into r from posts where id = p_post_id;
  return json_build_object('views', r.views, 'shares', r.shares, 'hahas', r.hahas);
end $$;

revoke all on function track_post(uuid, text, text) from public;
grant execute on function track_post(uuid, text, text) to anon, authenticated;

-- Pokes: one per visitor per profile per day; poke_profile() de-duplicates and bumps profiles.pokes.
create table profile_visitors (
  profile_id uuid not null references profiles (id) on delete cascade,
  visitor_id text not null check (char_length(visitor_id) between 16 and 64),
  day        date not null,
  primary key (profile_id, visitor_id, day)
);
alter table profile_visitors enable row level security; -- no policies: only poke_profile() reads or writes it
revoke all on profile_visitors from anon, authenticated;

create or replace function poke_profile(p_profile_id uuid, p_visitor text) returns json
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  total integer;
begin
  if p_visitor is null or char_length(p_visitor) not between 16 and 64 then raise exception 'Unknown visitor'; end if;
  if not exists (select 1 from profiles where id = p_profile_id) then raise exception 'Unknown profile'; end if;

  insert into profile_visitors (profile_id, visitor_id, day)
  values (p_profile_id, p_visitor, current_date)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then update profiles set pokes = pokes + 1 where id = p_profile_id; end if;

  select pokes into total from profiles where id = p_profile_id;
  return json_build_object('pokes', total, 'poked', n > 0);
end $$;

revoke all on function poke_profile(uuid, text) from public;
grant execute on function poke_profile(uuid, text) to anon, authenticated;

-- Media library: images and videos the site can reference (carousels, posts, ...), with SEO fields. Files live in the
-- public "media" bucket (object name built from the title); see db/migrations/028_media_library.sql.
create table media_items (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('image', 'video')),
  title            text not null,
  alt_text         text,
  description      text,
  caption          text,
  credit           text,
  source_url       text,
  tags             text[] not null default '{}',
  file_path        text not null unique,
  mime_type        text not null,
  size_bytes       bigint not null,
  width            integer,
  height           integer,
  duration_seconds numeric,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index media_items_created_idx on media_items (created_at desc);
alter table media_items enable row level security;
create policy "public read" on media_items for select to anon, authenticated using (true);
create policy "admin insert" on media_items for insert to authenticated with check (is_admin());
create policy "admin update" on media_items for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on media_items for delete to authenticated using (is_admin());
grant select on media_items to anon, authenticated;
grant insert, update, delete on media_items to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;
create policy "media read"         on storage.objects for select to anon, authenticated using (bucket_id = 'media');
create policy "media admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_admin());
create policy "media admin update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_admin()) with check (bucket_id = 'media' and public.is_admin());
create policy "media admin delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_admin());

-- Table privileges for the API roles. Row Level Security above decides which rows; newer Supabase projects no longer
-- grant these automatically. The admins table is deliberately left out (only is_admin() reads it).
grant usage on schema public to anon, authenticated;
grant select on profiles, categories, groups, group_members, posts, comments, likes, activities, post_previews, category_counts, tag_counts to anon, authenticated;
grant insert, update, delete on profiles, categories, groups, group_members, posts, comments, likes, activities, post_previews to authenticated;

-- After creating your user in Supabase (Authentication -> Users -> Add user),
-- make that user the administrator (replace the email), then turn OFF public
-- sign-ups in Authentication settings:
--
--   insert into admins (user_id) select id from auth.users where email = 'you@example.com';
