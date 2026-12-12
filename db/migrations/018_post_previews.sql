-- Link previews (Open Graph) for the live site.
-- When a post is published or edited, the admin's browser draws its 1200x630 cover, uploads it to the public
-- "og" storage bucket and saves what crawlers need in post_previews. The /p/<post id> page (functions/p/[id].js)
-- reads that row, so sharing a link never has to render anything. Rows go with their post (on delete cascade).
-- New projects do not need this (schema.sql already includes it).

create table if not exists post_previews (
  post_id       uuid primary key references posts (id) on delete cascade,
  author_handle text not null,
  title         text not null,
  description   text not null,
  image_path    text not null, -- object name inside the "og" bucket, e.g. <post id>.jpg
  updated_at    timestamptz not null default now()
);

alter table post_previews enable row level security;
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
