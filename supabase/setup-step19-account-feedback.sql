-- pinned: delete your own account, and send feedback from the app.

-- Deleting the auth user removes everything that hangs off it: profile, pins, reviews, rounds,
-- friendships, group memberships and photo records all cascade; comments and courses you added
-- stay but no longer point at you. The app removes your files from storage first.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from auth.users where id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Feedback from testers. Anyone signed in can send it; only we (the dashboard) can read it.
create table if not exists public.feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  message     text not null check (char_length(message) between 1 and 4000),
  app_version text check (char_length(app_version) <= 40),
  platform    text check (char_length(platform) <= 20),
  created_at  timestamptz not null default now()
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant insert (message, app_version, platform) on public.feedback to authenticated;
drop policy if exists "feedback: send as yourself" on public.feedback;
create policy "feedback: send as yourself" on public.feedback for insert to authenticated
  with check (user_id = auth.uid());

-- Tell the API about the new table and function straight away.
notify pgrst, 'reload schema';
