-- Link previews for profile pages: /u/<handle> (worker/index.js) reads this row, the cover is stored in the public
-- "og" bucket (created by 018_post_previews.sql) as profile-<profile id>.jpg.
create table if not exists profile_previews (
  profile_id  uuid primary key references profiles (id) on delete cascade,
  handle      text not null,
  title       text not null,
  description text not null,
  image_path  text not null,
  updated_at  timestamptz not null default now()
);

alter table profile_previews enable row level security;
create unique index if not exists profile_previews_handle_key on profile_previews (handle);
create policy "public read" on profile_previews for select to anon, authenticated using (true);
create policy "admin insert" on profile_previews for insert to authenticated with check (is_admin());
create policy "admin update" on profile_previews for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin delete" on profile_previews for delete to authenticated using (is_admin());

grant select on profile_previews to anon, authenticated;
grant insert, update, delete on profile_previews to authenticated;
