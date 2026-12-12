-- Upgrade for projects created from an earlier schema:
--  * brands and organizations become "page" profiles;
--  * groups and group membership (a person or page can join many groups);
--  * the "quote" and "join" post types.
-- Run once, after 002 and 003. New projects do not need this (schema.sql includes it).

-- Profiles: only people and pages remain.
alter table profiles drop constraint if exists profiles_kind_check;
update profiles set kind = 'page' where kind in ('brand', 'entity');
alter table profiles add constraint profiles_kind_check check (kind in ('person', 'page'));

-- Post types.
alter table posts drop constraint if exists posts_kind_check;
alter table posts add constraint posts_kind_check
  check (kind in ('status', 'quote', 'photo', 'gallery', 'video', 'music', 'checkin', 'friend', 'join', 'share'));

-- Groups and members.
create table if not exists groups (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null,
  tagline      text,
  bio          text,
  location     text,
  avatar_class smallint not null default 1 check (avatar_class between 1 and 8),
  cover_class  smallint not null default 1 check (cover_class between 1 and 4),
  created_at   timestamptz not null default now()
);

create table if not exists group_members (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references groups (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, profile_id)
);
create index if not exists group_members_profile_idx on group_members (profile_id);

create or replace function cleanup_group_posts() returns trigger
language plpgsql as $$
begin
  delete from posts where kind = 'join' and media ->> 'group_id' = old.id::text;
  return old;
end $$;

drop trigger if exists groups_cleanup on groups;
create trigger groups_cleanup after delete on groups for each row execute function cleanup_group_posts();

-- Same security model as the other tables: public read, administrator-only writes.
do $$
declare t text;
begin
  foreach t in array array['groups', 'group_members'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "public read" on %I', t);
    execute format('drop policy if exists "admin insert" on %I', t);
    execute format('drop policy if exists "admin update" on %I', t);
    execute format('drop policy if exists "admin delete" on %I', t);
    execute format('create policy "public read" on %I for select to anon, authenticated using (true)', t);
    execute format('create policy "admin insert" on %I for insert to authenticated with check (is_admin())', t);
    execute format('create policy "admin update" on %I for update to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('create policy "admin delete" on %I for delete to authenticated using (is_admin())', t);
  end loop;
end $$;
