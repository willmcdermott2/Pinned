-- pinned: groups (golf societies, clubs, mates) with their own ranking
-- Safe to run more than once.

create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 60),
  description text check (char_length(description) <= 280),
  is_private  boolean not null default true,      -- private: join with the code; public: anyone can find and join
  join_code   text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id  uuid not null references public.groups(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members(user_id);

create or replace function public.is_group_member(g uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = g and user_id = u)
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
drop policy if exists groups_read on public.groups;
create policy groups_read on public.groups for select using (not is_private or public.is_group_member(id, auth.uid()));
drop policy if exists groups_update_owner on public.groups;
create policy groups_update_owner on public.groups for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists groups_delete_owner on public.groups;
create policy groups_delete_owner on public.groups for delete to authenticated using (created_by = auth.uid());
drop policy if exists members_read on public.group_members;
create policy members_read on public.group_members for select
  using (public.is_group_member(group_id, auth.uid()) or exists (select 1 from public.groups g where g.id = group_id and not g.is_private));
drop policy if exists members_leave on public.group_members;
create policy members_leave on public.group_members for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid()));

-- The join code is only for members: hide the column from everyone else.
revoke all on public.groups from anon, authenticated;
grant select (id, name, description, is_private, created_by, created_at) on public.groups to anon, authenticated;
grant update (name, description, is_private) on public.groups to authenticated;
grant delete on public.groups to authenticated;
grant select, delete on public.group_members to anon, authenticated;
revoke delete on public.group_members from anon;

create or replace function public.create_group(p_name text, p_description text default null, p_private boolean default true) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '28000'; end if;
  insert into public.groups(name, description, is_private, created_by) values (trim(p_name), nullif(trim(p_description), ''), p_private, auth.uid()) returning id into g;
  insert into public.group_members(group_id, user_id, role) values (g, auth.uid(), 'owner');
  return g;
end $$;

-- Join by code (any group) or by id (public groups only).
create or replace function public.join_group(p_code text default null, p_group uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if p_code is not null then select id into g from public.groups where join_code = upper(trim(p_code));
  else select id into g from public.groups where id = p_group and not is_private; end if;
  if g is null then raise exception 'no group with that code' using errcode = 'P0002'; end if;
  insert into public.group_members(group_id, user_id) values (g, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- Members see the code to invite others.
create or replace function public.group_code(p_group uuid) returns text
language sql stable security definer set search_path = public as $$
  select join_code from public.groups where id = p_group and public.is_group_member(p_group, auth.uid())
$$;

-- The group's own ranking, from its members' pins. Same fair weighting as the Top 100,
-- with m = 2 so a course one member raves about can't top the list on its own.
create or replace function public.group_ranking(p_group uuid)
returns table (course_id text, score numeric, mean_score numeric, golfers bigint, members bigint, group_rank bigint)
language sql stable security definer set search_path = public as $$
  with ok as (select 1 from public.groups g where g.id = p_group and (not g.is_private or public.is_group_member(p_group, auth.uid()))),
       m as (select user_id from public.group_members where group_id = p_group and exists (select 1 from ok)),
       ps as (select s.* from public.pin_scores s join m on m.user_id = s.user_id),
       c as (select coalesce(avg(score), 6) as c from ps),
       a as (select course_id, avg(score) as r, count(*) as v from ps group by course_id)
  select a.course_id,
         round(((a.v::numeric / (a.v + 2)) * a.r + (2::numeric / (a.v + 2)) * c.c)::numeric, 2),
         round(a.r::numeric, 2), a.v, (select count(*) from m),
         rank() over (order by (a.v::numeric / (a.v + 2)) * a.r + (2::numeric / (a.v + 2)) * c.c desc)
  from a cross join c
$$;

revoke execute on function public.create_group(text, text, boolean), public.join_group(text, uuid), public.group_code(uuid) from public, anon;
grant execute on function public.create_group(text, text, boolean), public.join_group(text, uuid), public.group_code(uuid) to authenticated;
grant execute on function public.group_ranking(uuid), public.is_group_member(uuid, uuid) to anon, authenticated;
