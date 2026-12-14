-- Haha reactions replace visitor likes under a post. A visitor can Haha a post once (and take it back);
-- track_post() de-duplicates it and bumps posts.hahas. The old visitor_likes column and 'like' rows are kept, just unused.
-- Safe to run twice.

alter table posts add column if not exists hahas integer not null default 0;

alter table post_visitors drop constraint if exists post_visitors_kind_check;
alter table post_visitors add constraint post_visitors_kind_check check (kind in ('view', 'like', 'share', 'haha'));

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
    insert into post_visitors (post_id, visitor_id, kind, day)
    values (p_post_id, p_visitor, p_kind, case when p_kind = 'haha' then date '2000-01-01' else current_date end)
    on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      update posts set
        views  = views  + case when p_kind = 'view'  then 1 else 0 end,
        hahas  = hahas  + case when p_kind = 'haha'  then 1 else 0 end,
        shares = shares + case when p_kind = 'share' then 1 else 0 end
      where id = p_post_id;
    end if;
  end if;

  select views, shares, hahas into r from posts where id = p_post_id;
  return json_build_object('views', r.views, 'shares', r.shares, 'hahas', r.hahas);
end $$;

revoke all on function track_post(uuid, text, text) from public;
grant execute on function track_post(uuid, text, text) to anon, authenticated;
