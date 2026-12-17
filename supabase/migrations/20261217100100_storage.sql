-- pinned: photo storage
-- Private bucket; files live at <user id>/<file name>. Who can view a file follows the
-- matching photos row (public, friends-only or private).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-photos', 'course-photos', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create policy "photos: upload into own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "photos: view if the photo is visible" on storage.objects for select
  using (bucket_id = 'course-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.photos p
               where p.storage_path = storage.objects.name
                 and public.can_see_photo(p.user_id, p.visibility))));

create policy "photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'course-photos' and (storage.foldername(name))[1] = auth.uid()::text);
