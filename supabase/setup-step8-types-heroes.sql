-- pinned: golfers tag course types, and course hero photos
-- Safe to run more than once.

-- ---------- course type votes ----------
-- Most imported courses don't say whether they are links, parkland and so on.
-- Golfers tag them; for courses that aren't hand-checked, the most common answer wins
-- (the latest vote breaks a tie). Hand-checked courses keep their type.
create table if not exists public.course_type_votes (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  type      public.course_type not null,
  voted_at  timestamptz not null default now(),
  primary key (user_id, course_id)
);
alter table public.course_type_votes enable row level security;
drop policy if exists type_votes_read_own on public.course_type_votes;
create policy type_votes_read_own on public.course_type_votes for select to authenticated using (user_id = auth.uid());
grant select on public.course_type_votes to authenticated;

create or replace function public.vote_course_type(p_course text, p_type public.course_type) returns public.course_type
language plpgsql security definer set search_path = public as $$
declare winner public.course_type;
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '28000'; end if;
  insert into public.course_type_votes(user_id, course_id, type) values (auth.uid(), p_course, p_type)
  on conflict (user_id, course_id) do update set type = excluded.type, voted_at = now();
  select type into winner from public.course_type_votes where course_id = p_course
   group by type order by count(*) desc, max(voted_at) desc limit 1;
  update public.courses set type = winner where id = p_course and not verified and type <> winner;
  return (select type from public.courses where id = p_course);
end $$;
revoke execute on function public.vote_course_type(text, public.course_type) from public, anon;
grant execute on function public.vote_course_type(text, public.course_type) to authenticated;

-- ---------- course hero photos ----------
-- A public bucket the owner fills from the Supabase dashboard: one picture per course,
-- named <course id>.jpg (or .png / .webp). Anyone can view and list it; nobody can
-- upload through the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-heroes', 'course-heroes', true, 10485760, '{image/jpeg,image/png,image/webp}')
on conflict (id) do nothing;
drop policy if exists course_heroes_list on storage.objects;
create policy course_heroes_list on storage.objects for select using (bucket_id = 'course-heroes');
