-- pinned: group polls: how many courses for a trip, which trip to take, and which courses make
-- the cut (tick any you'd like; the most-ticked courses win). Members only.
-- Safe to run more than once.
create table if not exists public.group_polls (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups(id) on delete cascade,
  kind       text not null default 'other' check (kind in ('count', 'trip', 'courses', 'other')),
  question   text not null check (char_length(question) between 2 and 140),
  options    jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pick       smallint check (pick between 1 and 8),    -- 'courses' polls: how many make the trip
  closed     boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists group_polls_group_idx on public.group_polls(group_id, created_at desc);
create table if not exists public.poll_votes (
  poll_id  uuid not null references public.group_polls(id) on delete cascade,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  choice   smallint not null check (choice between 0 and 7),
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id, choice)
);
-- One vote each, except 'courses' polls where you tick as many as you like.
create or replace function public.poll_one_vote() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select kind from public.group_polls where id = new.poll_id) <> 'courses'
     and exists (select 1 from public.poll_votes where poll_id = new.poll_id and user_id = new.user_id and choice <> new.choice) then
    raise exception 'one vote per poll' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists poll_one_vote on public.poll_votes;
create trigger poll_one_vote before insert or update on public.poll_votes for each row execute function public.poll_one_vote();

alter table public.group_polls enable row level security;
alter table public.poll_votes enable row level security;
drop policy if exists polls_read on public.group_polls;
create policy polls_read on public.group_polls for select using (public.is_group_member(group_id, auth.uid()));
drop policy if exists polls_add on public.group_polls;
create policy polls_add on public.group_polls for insert to authenticated
  with check (created_by = auth.uid() and public.is_group_member(group_id, auth.uid()));
drop policy if exists polls_close on public.group_polls;
create policy polls_close on public.group_polls for update to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid()));
drop policy if exists polls_delete on public.group_polls;
create policy polls_delete on public.group_polls for delete to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid()));

create or replace function public.poll_open_for_me(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_polls g where g.id = p and not g.closed and public.is_group_member(g.group_id, auth.uid()))
$$;
create or replace function public.poll_choice_ok(p uuid, ch smallint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_polls g where g.id = p and ch < jsonb_array_length(g.options))
$$;
drop policy if exists votes_read on public.poll_votes;
create policy votes_read on public.poll_votes for select
  using (exists (select 1 from public.group_polls g where g.id = poll_id and public.is_group_member(g.group_id, auth.uid())));
drop policy if exists votes_cast on public.poll_votes;
create policy votes_cast on public.poll_votes for insert to authenticated
  with check (user_id = auth.uid() and public.poll_open_for_me(poll_id) and public.poll_choice_ok(poll_id, choice));
drop policy if exists votes_change on public.poll_votes;
create policy votes_change on public.poll_votes for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.poll_open_for_me(poll_id) and public.poll_choice_ok(poll_id, choice));
drop policy if exists votes_remove on public.poll_votes;
create policy votes_remove on public.poll_votes for delete to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.group_polls to authenticated;
grant update (closed) on public.group_polls to authenticated;
grant select, insert, update, delete on public.poll_votes to authenticated;
revoke all on public.group_polls, public.poll_votes from anon;
grant execute on function public.poll_open_for_me(uuid), public.poll_choice_ok(uuid, smallint) to authenticated;

-- Golf travel partners for "Book this trip" (affiliate links later). Set from the dashboard only.
-- A partner shows on trips in any of its countries or regions; empty lists mean everywhere.
-- Partners never affect which courses or trips are suggested.
create table if not exists public.travel_partners (
  id        uuid primary key default gen_random_uuid(),
  name      text not null check (char_length(name) between 2 and 60),
  url       text not null check (url ~ '^https://'),
  blurb     text check (char_length(blurb) <= 140),
  countries text[] not null default '{}',
  regions   text[] not null default '{}',
  active    boolean not null default true
);
alter table public.travel_partners enable row level security;
drop policy if exists partners_read on public.travel_partners;
create policy partners_read on public.travel_partners for select using (active);
grant select on public.travel_partners to anon, authenticated;
