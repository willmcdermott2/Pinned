-- pinned: paste into Supabase → SQL Editor → New query, then press Run.

-- pinned: explicit API grants
-- Newer Supabase projects don't give the API roles access to new tables
-- automatically, so we grant exactly what the app needs. Row-level security
-- policies then decide which rows each person can touch.
grant usage on schema public to anon, authenticated;

grant select on public.courses, public.profiles, public.pins, public.reviews, public.photos,
               public.pin_scores, public.world_rankings to anon, authenticated;

grant insert (id, name, place, country, type, is_custom, verified, created_by) on public.courses to authenticated;
grant update (username, display_name, bio, avatar_path, home_course) on public.profiles to authenticated;
grant insert, update, delete on public.pins, public.reviews to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant insert, delete on public.photos to authenticated;
grant update (caption, visibility) on public.photos to authenticated;
grant insert (course_id, user_id) on public.booking_clicks to anon, authenticated;

grant execute on function public.pin_course(text, public.pin_band, integer, date) to authenticated;
grant execute on function public.unpin_course(text) to authenticated;
grant execute on function public.are_friends(uuid, uuid) to anon, authenticated;
grant execute on function public.can_see_photo(uuid, public.photo_visibility) to anon, authenticated;
