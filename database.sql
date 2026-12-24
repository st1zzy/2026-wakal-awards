create table nominees(id bigint generated always as identity primary key, cat text not null,
  name text not null check (length(name) between 1 and 60), photo text check (length(photo) < 60000));
create table votes(voter text, cat text, nominee bigint references nominees on delete cascade, primary key(voter, cat));
create table admins(uid uuid primary key);
alter table nominees enable row level security;
alter table votes enable row level security;
alter table admins enable row level security;

create function is_admin() returns boolean language sql security definer set search_path = public
as $$ select exists(select 1 from admins where uid = auth.uid()) $$;

create policy read_all on nominees for select using (true);
create policy adm_n on nominees for all to authenticated using (is_admin()) with check (is_admin());
create policy adm_v on votes for select to authenticated using (is_admin());
grant select on nominees to anon, authenticated;
grant insert, delete on nominees to authenticated;
grant select on votes to authenticated;

create function my_votes(p_voter text) returns table(cat text, nominee bigint)
language sql security definer set search_path = public as $$
  select v.cat, v.nominee from votes v where v.voter = p_voter $$;

create function submit_votes(p_voter text, p_nominees bigint[]) returns void
language plpgsql security definer set search_path = public as $$
declare n bigint; k text;
begin
  if length(p_voter) < 16 then raise exception 'Неверный идентификатор'; end if;
  if exists(select 1 from votes where voter = p_voter) then raise exception 'Вы уже проголосовали'; end if;
  foreach n in array p_nominees loop
    select cat into k from nominees where id = n;
    if k is null then raise exception 'Номинант не найден'; end if;
    insert into votes values (p_voter, k, n) on conflict (voter, cat) do update set nominee = excluded.nominee;
  end loop;
end $$;
grant execute on function my_votes(text), submit_votes(text, bigint[]), is_admin() to anon, authenticated;
