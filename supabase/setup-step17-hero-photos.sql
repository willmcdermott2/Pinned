-- pinned setup step 17: licensed course hero photos with credits. Paste into the SQL editor and Run. Safe to re-run.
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

-- pinned: licensed hero photos for courses (safe to re-run).
-- All from Wikimedia Commons (originally Geograph Britain and Ireland), CC BY-SA 2.0:
-- https://creativecommons.org/licenses/by-sa/2.0/ . The app shows "Photo: <credit>, <licence>" on each.
insert into public.course_hero_photos (course_id, url, credit, licence, source_url) values
('royal-birkdale', 'https://upload.wikimedia.org/wikipedia/commons/3/30/12th_Hole%2C_Royal_Birkdale_-_geograph.org.uk_-_888486.jpg',
  'Sue Adair', 'CC BY-SA 2.0', 'https://commons.wikimedia.org/wiki/File:12th_Hole,_Royal_Birkdale_-_geograph.org.uk_-_888486.jpg'),
('the-west-lancashire-golf-club', 'https://upload.wikimedia.org/wikipedia/commons/2/21/West_Lancs_Golf_Course%2C_Blundellsands_-_geograph.org.uk_-_4126262.jpg',
  'Mike Pennington', 'CC BY-SA 2.0', 'https://commons.wikimedia.org/wiki/File:West_Lancs_Golf_Course,_Blundellsands_-_geograph.org.uk_-_4126262.jpg'),
('hillside-golf-club', 'https://upload.wikimedia.org/wikipedia/commons/6/6b/Hillside_Golf_Course%2C_Birkdale_-_geograph.org.uk_-_5889686.jpg',
  'Mike Pennington', 'CC BY-SA 2.0', 'https://commons.wikimedia.org/wiki/File:Hillside_Golf_Course,_Birkdale_-_geograph.org.uk_-_5889686.jpg'),
('formby-golf-club', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Formby_Golf_Club_-_geograph.org.uk_-_7040374.jpg/1920px-Formby_Golf_Club_-_geograph.org.uk_-_7040374.jpg',
  'Bill Boaden', 'CC BY-SA 2.0', 'https://commons.wikimedia.org/wiki/File:Formby_Golf_Club_-_geograph.org.uk_-_7040374.jpg')
on conflict (course_id) do update set url = excluded.url, credit = excluded.credit, licence = excluded.licence,
  source_url = excluded.source_url, updated_at = now();
