-- Media library: images and videos the site can reference (carousels, posts and so on), with SEO fields.
-- The files live in the public "media" storage bucket; this table holds what describes them.
-- Safe to run more than once.
create table if not exists media_items (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('image', 'video')),
  title            text not null,
  alt_text         text,            -- images: what the picture shows (accessibility and image SEO)
  description      text,            -- longer SEO description
  caption          text,
  credit           text,
  source_url       text,
  tags             text[] not null default '{}',
  file_path        text not null unique, -- object name inside the "media" bucket, built from the title
  mime_type        text not null,
  size_bytes       bigint not null,
  width            integer,
  height           integer,
  duration_seconds numeric,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists media_items_created_idx on media_items (created_at desc);

alter table media_items enable row level security;
drop policy if exists "public read" on media_items;
drop policy if exists "admin insert" on media_items;
drop policy if exists "admin update" on media_items;
drop policy if exists "admin delete" on media_items;
create policy "public read" on media_items for select to anon, authenticated using (true);
create policy "admin insert" on media_items for insert to authenticated with check (is_admin());
create policy "admin update" on media_items for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on media_items for delete to authenticated using (is_admin());
grant select on media_items to anon, authenticated;
grant insert, update, delete on media_items to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
on conflict (id) do nothing;

drop policy if exists "media read" on storage.objects;
drop policy if exists "media admin insert" on storage.objects;
drop policy if exists "media admin update" on storage.objects;
drop policy if exists "media admin delete" on storage.objects;
create policy "media read"         on storage.objects for select to anon, authenticated using (bucket_id = 'media');
create policy "media admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.is_admin());
create policy "media admin update" on storage.objects for update to authenticated using (bucket_id = 'media' and public.is_admin()) with check (bucket_id = 'media' and public.is_admin());
create policy "media admin delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and public.is_admin());
