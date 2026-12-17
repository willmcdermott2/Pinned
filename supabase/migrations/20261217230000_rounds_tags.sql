-- pinned: rounds (every time you play a course), friend tags, recommendations, app settings,
-- and rankings for signed-in golfers only. Safe to run more than once.

-- ---------- rankings are for signed-in golfers ----------
drop policy if exists pins_read on public.pins;
create policy pins_read on public.pins for select to authenticated using (true);
revoke select on public.world_rankings from anon;

-- ---------- rounds ----------
create table if not exists public.rounds (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id  text not null references public.courses(id) on delete cascade,
  played_on  date not null check (played_on > date '1900-01-01' and played_on <= current_date + 1),
  note       text check (char_length(note) <= 280),
  created_at timestamptz not null default now()
);
create index if not exists rounds_user_idx on public.rounds(user_id, played_on desc);
create index if not exists rounds_course_idx on public.rounds(course_id);
create unique index if not exists rounds_once_a_day on public.rounds(user_id, course_id, played_on);
alter table public.rounds enable row level security;
drop policy if exists rounds_read on public.rounds;
create policy rounds_read on public.rounds for select to authenticated using (true);
drop policy if exists rounds_add on public.rounds;
create policy rounds_add on public.rounds for insert to authenticated with check (user_id = auth.uid());
drop policy if exists rounds_edit on public.rounds;
create policy rounds_edit on public.rounds for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists rounds_delete on public.rounds;
create policy rounds_delete on public.rounds for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.rounds to authenticated;

-- Every pin with a date played becomes its first round.
insert into public.rounds (user_id, course_id, played_on, created_at)
select user_id, course_id, played_on, created_at from public.pins where played_on is not null and played_on <= current_date
on conflict do nothing;

-- Removing a course from your list removes its rounds too.
create or replace function public.rounds_follow_pins() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.rounds where user_id = old.user_id and course_id = old.course_id;
  return old;
end $$;
drop trigger if exists rounds_follow_pins on public.pins;
create trigger rounds_follow_pins after delete on public.pins for each row execute function public.rounds_follow_pins();

-- ---------- tagging friends in a round ----------
create table if not exists public.pin_tags (
  id         uuid primary key default gen_random_uuid(),
  tagger     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tagged     uuid not null references auth.users(id) on delete cascade,
  course_id  text not null references public.courses(id) on delete cascade,
  played_on  date,
  status     text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  created_at timestamptz not null default now(),
  check (tagger <> tagged)
);
create unique index if not exists pin_tags_once on public.pin_tags(tagger, tagged, course_id, coalesce(played_on, date '1900-01-01'));
create index if not exists pin_tags_tagged_idx on public.pin_tags(tagged, status);
alter table public.pin_tags enable row level security;
drop policy if exists tags_read on public.pin_tags;
create policy tags_read on public.pin_tags for select to authenticated using (tagged = auth.uid() or tagger = auth.uid());
drop policy if exists tags_add on public.pin_tags;
create policy tags_add on public.pin_tags for insert to authenticated with check (tagger = auth.uid() and public.are_friends(tagger, tagged));
drop policy if exists tags_answer on public.pin_tags;
create policy tags_answer on public.pin_tags for update to authenticated using (tagged = auth.uid()) with check (tagged = auth.uid());
drop policy if exists tags_remove on public.pin_tags;
create policy tags_remove on public.pin_tags for delete to authenticated using (tagger = auth.uid() or tagged = auth.uid());
grant select, insert, delete on public.pin_tags to authenticated;
grant update (status) on public.pin_tags to authenticated;

-- ---------- recommendations ----------
-- Courses you haven't played that golfers with similar taste loved. Similarity: how closely your
-- scores agree on courses you've both played (at least 3 in common). Falls back to friends' favourites.
create or replace function public.recommendations(p_limit int default 20)
returns table (course_id text, strength numeric, golfers int)
language sql stable security definer set search_path = public as $$
  with me as (select course_id, score from public.pin_scores where user_id = auth.uid()),
  peers as (
    select o.user_id, count(*) as common, avg(abs(o.score - m.score)) as gap
    from public.pin_scores o join me m on m.course_id = o.course_id
    where o.user_id <> auth.uid()
    group by o.user_id
    having count(*) >= 3
  ),
  weights as (
    select user_id, greatest(0, 1 - gap / 4) * least(1, common / 8.0) as w from peers
    union all
    select case when f.requester = auth.uid() then f.addressee else f.requester end, 0.15
    from public.friendships f where f.status = 'accepted' and auth.uid() in (f.requester, f.addressee)
  ),
  w as (select user_id, max(w) as w from weights group by user_id having max(w) > 0)
  select s.course_id, round(sum(w.w * (s.score - 6.8))::numeric, 3) as strength, count(*)::int as golfers
  from public.pin_scores s join w on w.user_id = s.user_id
  where s.score >= 6.8 and not exists (select 1 from me where me.course_id = s.course_id)
  group by s.course_id
  order by 2 desc, 3 desc
  limit greatest(1, least(p_limit, 50))
$$;
revoke all on function public.recommendations(int) from public, anon;
grant execute on function public.recommendations(int) to authenticated;

-- ---------- app settings ----------
-- wrapped_from: the day (MM-DD) each year when the Wrapped prompt starts showing.
create table if not exists public.app_settings (
  key   text primary key,
  value text not null
);
insert into public.app_settings(key, value) values ('wrapped_from', '12-14') on conflict (key) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select using (true);
grant select on public.app_settings to anon, authenticated;
