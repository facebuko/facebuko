-- Link previews for group pages: /g/<address> (worker/index.js) reads this row, the cover is stored in the public
-- "og" bucket (created by 018_post_previews.sql) as group-<group id>.jpg.
create table if not exists group_previews (
  group_id    uuid primary key references groups (id) on delete cascade,
  slug        text not null,
  title       text not null,
  description text not null,
  image_path  text not null,
  updated_at  timestamptz not null default now()
);

alter table group_previews enable row level security;
create unique index if not exists group_previews_slug_key on group_previews (slug);
drop policy if exists "public read" on group_previews;
drop policy if exists "admin insert" on group_previews;
drop policy if exists "admin update" on group_previews;
drop policy if exists "admin delete" on group_previews;
create policy "public read" on group_previews for select to anon, authenticated using (true);
create policy "admin insert" on group_previews for insert to authenticated with check (is_admin());
create policy "admin update" on group_previews for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on group_previews for delete to authenticated using (is_admin());

grant select on group_previews to anon, authenticated;
grant insert, update, delete on group_previews to authenticated;
