-- Pokes: a visitor (signed in or not) can poke a person or page once per day. The browser keeps a random visitor id
-- (localStorage) and calls poke_profile(); this function de-duplicates (one poke per visitor per profile per day)
-- and bumps profiles.pokes. Visitors never write to the tables. Safe to run twice.

alter table profiles add column if not exists pokes integer not null default 0;

create table if not exists profile_visitors (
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
