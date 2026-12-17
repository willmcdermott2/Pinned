-- pinned: licensed course hero photos with their credits.
-- One row per course: the image address, who took it and the licence it's shared under.
-- Used when the course-heroes bucket has no <course id>.jpg of its own. Every photo here must
-- allow use in the app (e.g. Wikimedia Commons CC BY / CC BY-SA, or the club's written permission),
-- and the app shows the credit on the photo. Set from the dashboard or SQL only.
create table if not exists public.course_hero_photos (
  course_id  text primary key references public.courses(id) on delete cascade,
  url        text not null check (url ~ '^https://'),
  credit     text not null check (char_length(credit) between 1 and 200),
  licence    text not null check (char_length(licence) between 1 and 60),
  source_url text check (source_url ~ '^https://'),
  updated_at timestamptz not null default now()
);
alter table public.course_hero_photos enable row level security;
drop policy if exists hero_photos_read on public.course_hero_photos;
create policy hero_photos_read on public.course_hero_photos for select using (true);
grant select on public.course_hero_photos to anon, authenticated;
