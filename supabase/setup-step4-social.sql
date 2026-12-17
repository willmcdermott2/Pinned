-- pinned: profiles, friends and sign-in with a username
-- Safe to run more than once.

-- ---------- profile: self-reported handicap ----------
alter table public.profiles add column if not exists handicap numeric(3,1)
  check (handicap is null or handicap between -10 and 54);
grant update (username, display_name, bio, avatar_path, home_course, handicap) on public.profiles to authenticated;

-- ---------- sign in with email or username ----------
-- The app signs in with an email address. When someone types a username instead,
-- this returns that account's email, but only if the password is right, so nobody
-- can look up another golfer's email. Failed tries are capped at 10 per username
-- per 15 minutes.
create table if not exists public.login_attempts (
  username text not null,
  at       timestamptz not null default now()
);
create index if not exists login_attempts_idx on public.login_attempts(username, at);
alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

create or replace function public.login_email(p_username text, p_password text) returns text
language plpgsql volatile security definer set search_path = public, extensions, auth as $$
declare
  u text := lower(trim(coalesce(p_username, '')));
  e text;
  h text;
begin
  if u !~ '^[a-z0-9_]{3,20}$' or coalesce(p_password, '') = '' then return null; end if;
  delete from public.login_attempts where at < now() - interval '1 day';
  if (select count(*) from public.login_attempts where username = u and at > now() - interval '15 minutes') >= 10 then
    return null;
  end if;
  select au.email, au.encrypted_password into e, h
    from public.profiles p join auth.users au on au.id = p.id where p.username = u;
  if h is not null and extensions.crypt(p_password, h) = h then
    delete from public.login_attempts where username = u;
    return e;
  end if;
  insert into public.login_attempts(username) values (u);
  return null;
end $$;
revoke execute on function public.login_email(text, text) from public;
grant execute on function public.login_email(text, text) to anon, authenticated;

-- ---------- friends ----------
-- Send a request, or accept theirs if they already asked you.
create or replace function public.add_friend(p_user uuid) returns public.friend_status
language plpgsql security invoker set search_path = public as $$
declare st public.friend_status;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_user = auth.uid() then raise exception 'that is you'; end if;
  select status into st from public.friendships where requester = auth.uid() and addressee = p_user;
  if found then return st; end if;
  update public.friendships set status = 'accepted' where requester = p_user and addressee = auth.uid();
  if found then return 'accepted'; end if;
  insert into public.friendships(requester, addressee) values (auth.uid(), p_user);
  return 'pending';
end $$;
revoke execute on function public.add_friend(uuid) from public, anon;
grant execute on function public.add_friend(uuid) to authenticated;

-- When a request is accepted, remember when, for the "accepted your request" notice.
alter table public.friendships add column if not exists responded_at timestamptz;
create or replace function public.friendships_touch() returns trigger
language plpgsql as $$
begin
  if new.status = 'accepted' and old.status <> 'accepted' then new.responded_at := now(); end if;
  return new;
end $$;
drop trigger if exists friendships_touch on public.friendships;
create trigger friendships_touch before update on public.friendships
  for each row execute function public.friendships_touch();

-- ---------- bucket list: courses you want to play ----------
-- You and your friends can see it; only you change it.
create table if not exists public.bucket_list (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  note      text check (char_length(note) <= 280),
  added_at  timestamptz not null default now(),
  primary key (user_id, course_id)
);
alter table public.bucket_list enable row level security;
drop policy if exists bucket_read on public.bucket_list;
create policy bucket_read on public.bucket_list for select to authenticated
  using (user_id = auth.uid() or public.are_friends(user_id, auth.uid()));
drop policy if exists bucket_insert_own on public.bucket_list;
create policy bucket_insert_own on public.bucket_list for insert to authenticated with check (user_id = auth.uid());
drop policy if exists bucket_delete_own on public.bucket_list;
create policy bucket_delete_own on public.bucket_list for delete to authenticated using (user_id = auth.uid());
grant select, insert, delete on public.bucket_list to authenticated;
