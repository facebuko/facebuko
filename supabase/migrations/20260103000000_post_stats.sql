-- Views, likes and shares of a post from visitors who are not signed in. The browser keeps a random visitor id
-- (localStorage) and calls track_post(); this function de-duplicates (one view and one share per visitor per post
-- per day, one like per visitor per post) and bumps the counters on posts. Visitors never write to the tables.
-- Safe to run twice.

alter table posts
  add column if not exists views         integer not null default 0,
  add column if not exists shares        integer not null default 0,
  add column if not exists visitor_likes integer not null default 0;

create table if not exists post_visitors (
  post_id    uuid not null references posts (id) on delete cascade,
  visitor_id text not null check (char_length(visitor_id) between 16 and 64),
  kind       text not null check (kind in ('view', 'like', 'share')),
  day        date not null, -- likes use a fixed day, so a visitor likes a post once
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
  if p_kind not in ('view', 'like', 'unlike', 'share') then raise exception 'Unknown kind'; end if;
  if p_visitor is null or char_length(p_visitor) not between 16 and 64 then raise exception 'Unknown visitor'; end if;

  if p_kind = 'unlike' then
    delete from post_visitors where post_id = p_post_id and visitor_id = p_visitor and kind = 'like';
    get diagnostics n = row_count;
    if n > 0 then update posts set visitor_likes = greatest(visitor_likes - 1, 0) where id = p_post_id; end if;
  else
    insert into post_visitors (post_id, visitor_id, kind, day)
    values (p_post_id, p_visitor, p_kind, case when p_kind = 'like' then date '2000-01-01' else current_date end)
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      update posts set
        views         = views + case when p_kind = 'view' then 1 else 0 end,
        visitor_likes = visitor_likes + case when p_kind = 'like' then 1 else 0 end,
        shares        = shares + case when p_kind = 'share' then 1 else 0 end
      where id = p_post_id;
    end if;
  end if;

  select views, shares, visitor_likes into r from posts where id = p_post_id;
  return json_build_object('views', r.views, 'shares', r.shares, 'visitor_likes', r.visitor_likes);
end $$;

revoke all on function track_post(uuid, text, text) from public;
grant execute on function track_post(uuid, text, text) to anon, authenticated;
