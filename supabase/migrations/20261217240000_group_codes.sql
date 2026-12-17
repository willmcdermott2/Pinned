-- pinned: stronger group codes. 10 characters from an alphabet with no look-alikes (no 0/O, 1/I/L),
-- shown as ABCDE-FGHJK: about 10^14 possibilities instead of 16 million. Joining is also capped at
-- 10 wrong codes per golfer per hour (a wrong code returns null). Existing groups get new codes (members see them on the group page).
create or replace function public.new_group_code() returns text
language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; s text := ''; b bytea := extensions.gen_random_bytes(10);
begin
  for i in 0..9 loop s := s || substr(a, 1 + (get_byte(b, i) % length(a)), 1); end loop;
  return s;
end $$;
alter table public.groups alter column join_code set default public.new_group_code();
update public.groups set join_code = public.new_group_code() where char_length(join_code) < 10;

create table if not exists public.group_join_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists group_join_attempts_idx on public.group_join_attempts(user_id, at);
alter table public.group_join_attempts enable row level security;
revoke all on public.group_join_attempts from anon, authenticated;

create or replace function public.join_group(p_code text default null, p_group uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid; code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_code is not null then
    if (select count(*) from public.group_join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
      raise exception 'too many tries: wait an hour' using errcode = '54000';
    end if;
    select id into g from public.groups where join_code = code;
    -- a wrong code returns null (no error), so this record of the attempt is kept
    if g is null then insert into public.group_join_attempts(user_id) values (auth.uid()); return null; end if;
  else select id into g from public.groups where id = p_group and not is_private; end if;
  if g is null then raise exception 'no group with that code' using errcode = 'P0002'; end if;
  insert into public.group_members(group_id, user_id) values (g, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- Wrapped's "Uncovered gem": how many golfers have pinned each of the given courses (counts only, no names).
create or replace function public.course_golfer_counts(p_ids text[]) returns table (course_id text, golfers integer)
language sql stable security definer set search_path = public as $$
  select p.course_id, count(*)::int from public.pins p
  where auth.uid() is not null and p.course_id = any(p_ids[1:200]) group by p.course_id
$$;
revoke execute on function public.course_golfer_counts(text[]) from public, anon;
grant execute on function public.course_golfer_counts(text[]) to authenticated;
revoke execute on function public.new_group_code() from public, anon, authenticated;
