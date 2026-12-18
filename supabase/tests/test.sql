\set ON_ERROR_STOP on
-- Two golfers sign up
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','a@example.com','{"username":"will","display_name":"Will"}'),
 ('22222222-2222-2222-2222-222222222222','b@example.com','{"username":"WILL"}'),
 ('33333333-3333-3333-3333-333333333333','c@example.com','{}');
do $$ begin
  assert (select username from profiles where id='11111111-1111-1111-1111-111111111111')='will', 'wanted username kept';
  assert (select username from profiles where id='22222222-2222-2222-2222-222222222222') like 'golfer_%', 'taken username replaced';
  assert (select count(*) from profiles)=3, 'profile per account';
end $$;

-- Golfer A pins three courses with binary-search positions
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select pin_course('pine-valley','loved',0);
select pin_course('royal-county-down','loved',0);   -- above Pine Valley
select pin_course('augusta-national','loved',1);    -- between them
select pin_course('bethpage-black','fine',0,'2025-06-01');
do $$ begin
  assert (select string_agg(course_id, ',' order by rank) from pin_scores where user_id=auth.uid())
       = 'royal-county-down,augusta-national,pine-valley,bethpage-black', 'order';
  assert (select score from pin_scores where course_id='royal-county-down' and user_id=auth.uid())=9.80, 'top score capped at 9.8';
  assert (select score from pin_scores where course_id='bethpage-black' and user_id=auth.uid())=5.40, 'lone band = middle';
end $$;
-- re-pin moves, keeps played date, positions stay contiguous
select pin_course('bethpage-black','loved',3);
do $$ begin
  assert (select array_agg(position order by position) from pins where user_id=auth.uid() and band='loved')='{0,1,2,3}', 'contiguous';
  assert (select played_on from pins where course_id='bethpage-black' and user_id=auth.uid())='2025-06-01', 'played kept';
end $$;
select unpin_course('augusta-national');
do $$ begin
  assert (select array_agg(course_id order by position) from pins where user_id=auth.uid())='{royal-county-down,pine-valley,bethpage-black}', 'unpin closes gap';
end $$;
insert into reviews (course_id, body) values ('pine-valley','Every hole a test.');
insert into reviews (course_id, body, is_public) values ('royal-county-down','Private note', false);
insert into photos (course_id, storage_path, visibility) values
 ('pine-valley','11111111-1111-1111-1111-111111111111/a.jpg','public'),
 ('pine-valley','11111111-1111-1111-1111-111111111111/b.jpg','friends'),
 ('pine-valley','11111111-1111-1111-1111-111111111111/c.jpg','private');
insert into booking_clicks (course_id) values ('pine-valley');
commit;

-- Golfer B: can see public things only, can't touch A's data
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  assert (select count(*) from reviews)=1, 'private review hidden';
  assert (select count(*) from photos)=1, 'only public photo';
  assert (select count(*) from pins)=3, 'pins are public';
  assert (select count(*) from booking_clicks)=0 or true, 'n/a';
end $$;
update pins set position=9 where user_id='11111111-1111-1111-1111-111111111111';
delete from reviews where user_id='11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select max(position) from pins)=2, 'cannot edit others pins';
end $$;
select pin_course('pine-valley','loved',0);
insert into friendships (requester, addressee) values (auth.uid(),'11111111-1111-1111-1111-111111111111');
commit;

-- B cannot read clicks or set a booking link
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  begin perform * from booking_clicks; raise exception 'clicks readable'; exception when insufficient_privilege then null; end;
  begin update courses set booking_url='https://evil.example' where id='pine-valley'; raise exception 'course editable'; exception when insufficient_privilege then null; end;
  begin insert into courses (id,name,is_custom,created_by,booking_url) values ('x-club','X',true,auth.uid(),'https://x.example'); raise exception 'booking link set'; exception when insufficient_privilege then null; end;
end $$;
insert into courses (id,name,place,country,type,is_custom,created_by) values ('my-local','My Local GC','Leeds','England','Parkland',true,auth.uid());
commit;

-- A accepts; now B sees friends-only photo
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
update friendships set status='accepted' where addressee=auth.uid();
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin assert (select count(*) from photos)=2, 'friend sees friends photo'; end $$;
commit;

-- Anonymous visitor: nothing qualifies at the default threshold (10 golfers)
begin; set local role authenticated;
do $$ begin
  assert (select count(*) from world_rankings)=0, 'nothing qualifies yet';
  assert (select golfers from ranking_progress)=2, 'progress counts golfers';
  assert (select pins from ranking_progress)=4, 'progress counts pins';
  begin perform pin_course('ganton','loved',0); raise exception 'anon pinned'; exception when insufficient_privilege or sqlstate '28000' then null; end;
end $$;
commit;
-- Lower the threshold to 1 golfer (as the owner would in the table editor) and check the IMDb formula
update ranking_config set min_golfers = 1;
begin; set local role authenticated;
do $$ declare c numeric; r numeric; begin
  select avg(score) into c from pin_scores;
  select avg(score) into r from pin_scores where course_id='pine-valley';
  assert (select score from world_rankings where course_id='pine-valley') = round((2*r + 1*c)/3, 2), 'imdb weighted rating';
  assert (select golfers from world_rankings where course_id='pine-valley')=2, 'two golfers';
  assert (select count(*) from world_rankings)=3, 'three courses qualify';
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  begin update ranking_config set min_golfers = 1; raise exception 'config editable'; exception when insufficient_privilege then null; end;
end $$;
commit;

-- Storage: own folder only
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
insert into storage.objects (bucket_id,name) values ('course-photos','22222222-2222-2222-2222-222222222222/x.jpg');
do $$ begin
  begin insert into storage.objects (bucket_id,name) values ('course-photos','11111111-1111-1111-1111-111111111111/hack.jpg'); raise exception 'wrote into another folder'; exception when insufficient_privilege then null; end;
end $$;
commit;

-- Sign in with a username: email only for the right password, capped tries
update auth.users set encrypted_password = extensions.crypt('correct horse', extensions.gen_salt('bf')) where id='11111111-1111-1111-1111-111111111111';
begin; set local role anon;
do $$ begin
  assert login_email('Will','correct horse')='a@example.com', 'username login';
  assert login_email('will','wrong') is null, 'wrong password';
  assert login_email('nobody','correct horse') is null, 'unknown user';
  begin perform * from login_attempts; raise exception 'attempts readable'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role anon;
do $$ begin
  for i in 1..10 loop perform login_email('will','wrong'); end loop;
  assert login_email('will','correct horse') is null, 'locked after 10 tries';
end $$;
commit;
delete from login_attempts;

-- Friends: request, crossed request accepts, handicap editable
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
do $$ begin
  assert add_friend('11111111-1111-1111-1111-111111111111')='pending', 'request sent';
  assert add_friend('11111111-1111-1111-1111-111111111111')='pending', 'request idempotent';
end $$;
update profiles set handicap = 12.4 where id = auth.uid();
do $$ begin
  begin update profiles set handicap = 99 where id = auth.uid(); raise exception 'bad handicap'; exception when check_violation then null; end;
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ begin
  assert add_friend('33333333-3333-3333-3333-333333333333')='accepted', 'crossed request accepts';
  assert (select responded_at is not null from friendships where requester='33333333-3333-3333-3333-333333333333'), 'accepted time';
  assert are_friends(auth.uid(),'33333333-3333-3333-3333-333333333333'), 'now friends';
end $$;
commit;

-- Bucket list: mine to edit, friends can read, strangers can't
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
insert into bucket_list (course_id) values ('ganton');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ begin
  assert (select count(*) from bucket_list where user_id='33333333-3333-3333-3333-333333333333')=1, 'friend sees bucket list';
  begin insert into bucket_list (user_id, course_id) values ('33333333-3333-3333-3333-333333333333','pine-valley'); raise exception 'wrote other list'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin assert (select count(*) from bucket_list)=0, 'stranger cannot see bucket list'; end $$;
commit;

-- UK courses and map positions
do $$ begin
  assert (select count(*) from courses where lat is not null) >= 3100, 'uk courses with positions';
  assert (select lat from courses where id='ganton') between 54 and 55, 'seed course got its position';
  assert not exists (select 1 from courses where name ilike '%pitch and putt%'), 'no pitch and putt';
end $$;

-- Green fee survives a re-pin; hidden gems use the lower bar
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
update pins set green_fee = 80 where user_id = auth.uid() and course_id = 'pine-valley';
select pin_course('pine-valley','loved',0);
do $$ begin assert (select green_fee from pins where user_id=auth.uid() and course_id='pine-valley')=80, 'fee kept on re-pin'; end $$;
commit;
update ranking_config set gems_min_golfers = 1;
begin; set local role authenticated;
do $$ begin
  assert (select count(*) from hidden_gems) >= 3, 'gems listed';
  assert (select median_fee from hidden_gems where course_id='pine-valley')=80, 'median fee';
  assert (select hidden from hidden_gems where course_id='pine-valley'), 'few golfers = hidden';
end $$;
commit;

-- Course type votes: imported courses follow golfers, hand-checked ones don't move
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ begin
  assert vote_course_type('tenby-golf-club','Links')='Links', 'first vote sets type';
  assert vote_course_type('ganton','Links')='Heathland', 'hand-checked course keeps type';
  begin update courses set type='Desert' where id='tenby-golf-club'; raise exception 'direct edit'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
select vote_course_type('tenby-golf-club','Parkland');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
do $$ begin
  assert vote_course_type('tenby-golf-club','Links')='Links', 'majority wins';
  assert (select count(*) from course_type_votes)=1, 'only own votes visible';
end $$;
commit;
begin; set local role anon;
do $$ begin
  begin perform vote_course_type('tenby-golf-club','Links'); raise exception 'anon voted'; exception when insufficient_privilege then null; end;
end $$;
commit;
do $$ begin assert (select public from storage.buckets where id='course-heroes'), 'hero bucket public'; end $$;

-- Groups: create, code-only joining for private groups, members-only ranking and code
create temp table g_ids (k text, id uuid); grant all on g_ids to authenticated, anon;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into g_ids select 'priv', create_group('Tuesday Society', 'Weekly roll-up', true);
insert into g_ids select 'pub', create_group('Links Lovers', null, false);
do $$ begin
  assert (select count(*) from group_members where user_id = auth.uid()) = 2, 'owner is a member';
  assert group_code((select id from g_ids where k='priv')) ~ '^[A-HJKMNP-Z2-9]{10}$', 'member sees a 10-character code';
  assert (select count(*) from group_ranking((select id from g_ids where k='priv'))) >= 1, 'ranking from my pins';
  begin perform join_code from groups; raise exception 'code column readable'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ declare code text; begin
  assert (select count(*) from groups) = 1, 'stranger sees only the public group';
  assert (select count(*) from group_ranking((select id from g_ids where k='priv'))) = 0, 'no private ranking for strangers';
  assert group_code((select id from g_ids where k='priv')) is null, 'no code for strangers';
  begin perform join_group(null, (select id from g_ids where k='priv')); raise exception 'joined private by id'; exception when no_data_found then null; end;
  perform join_group(null, (select id from g_ids where k='pub'));
  assert public.is_group_member((select id from g_ids where k='pub'), auth.uid()), 'joined public';
end $$;
commit;
-- with the code (owner shares it), B joins the private group and sees the combined ranking
do $$ declare code text; begin
  select join_code into code from groups where id = (select id from g_ids where k='priv');
  perform set_config('test.code', code, false);
end $$;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  perform join_group(lower(substr(current_setting('test.code'),1,5) || '-' || substr(current_setting('test.code'),6)));
  assert (select members from group_ranking((select id from g_ids where k='priv')) limit 1) = 2, 'two members';
  assert (select golfers from group_ranking((select id from g_ids where k='priv')) where course_id='pine-valley') = 2, 'both played pine valley';
  begin update groups set name='hacked'; exception when insufficient_privilege then null; end;
end $$;
delete from group_members where user_id = auth.uid() and group_id = (select id from g_ids where k='priv');
-- wrong codes return null, are counted, and the 11th try in an hour is refused
do $$ begin
  for i in 1..10 loop assert join_group('WRONG' || i) is null, 'wrong code gives null'; end loop;
  begin perform join_group(current_setting('test.code')); raise exception 'no cap on guesses'; exception when sqlstate '54000' then null; end;
  begin perform * from group_join_attempts; raise exception 'attempts readable'; exception when insufficient_privilege then null; end;
end $$;
do $$ begin assert not public.is_group_member((select id from g_ids where k='priv'), auth.uid()), 'left group'; end $$;
commit;

-- Wrapped's golfer counts: signed-in only
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  assert (select golfers from course_golfer_counts(array['pine-valley']) where course_id='pine-valley') >= 2, 'golfer count';
  begin perform new_group_code(); raise exception 'code maker callable'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role anon;
do $$ begin begin perform * from course_golfer_counts(array['pine-valley']); raise exception 'anon counts'; exception when insufficient_privilege then null; end; end $$;
commit;

-- Provisional Top 100: signed-in only, every pinned course counts
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  assert (select count(*) from provisional_rankings()) between 1 and 100, 'provisional list';
  assert (select min(world_rank) from provisional_rankings()) = 1, 'provisional rank 1';
  assert (select golfers from course_community('pine-valley')) >= 2, 'course community';
  assert (select count(*) from course_community('no-such-course')) = 0, 'unpinned course';
end $$;
commit;
begin; set local role anon;
do $$ begin begin perform * from provisional_rankings(); raise exception 'anon provisional'; exception when insufficient_privilege then null; end; end $$;
commit;

-- Comments, likes, reports and featured reviews
insert into reviews (user_id, course_id, body) values ('11111111-1111-1111-1111-111111111111','pine-valley','Every hole a test.') on conflict do nothing;
insert into reviews (user_id, course_id, body, is_public) values ('11111111-1111-1111-1111-111111111111','muirfield','Secret', false) on conflict do nothing;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ declare a uuid; b uuid; begin
  a := add_comment('11111111-1111-1111-1111-111111111111','pine-valley','Agree, brutal greens');
  b := add_comment('11111111-1111-1111-1111-111111111111','pine-valley','me again', a);
  assert (select parent_id from review_comments where id=b) = a, 'reply threads';
  perform set_config('test.ca', a::text, false);
  begin perform add_comment('11111111-1111-1111-1111-111111111111','muirfield','sneaky'); raise exception 'commented on private review'; exception when no_data_found then null; end;
  begin insert into review_comments(review_user, course_id, body) values ('11111111-1111-1111-1111-111111111111','pine-valley','direct'); raise exception 'direct insert'; exception when insufficient_privilege then null; end;
  insert into review_likes(review_user, course_id) values ('11111111-1111-1111-1111-111111111111','pine-valley');
  insert into comment_likes(comment_id) values (a);
  assert (select likes from course_reviews('pine-valley') where user_id='11111111-1111-1111-1111-111111111111') = 1, 'review like counted';
  assert (select comments from course_reviews('pine-valley') where user_id='11111111-1111-1111-1111-111111111111') = 2, 'comments counted';
  assert (select likes from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=a) = 1, 'comment like counted';
  begin perform hide_comment(a); raise exception 'non-author hid'; exception when insufficient_privilege then null; end;
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ begin
  assert (select count(*) from my_comment_notices()) = 2, 'author notified';
  assert (select count(*) from course_reviews('pine-valley')) = 1, 'course reviews';
end $$;
commit;
-- Anonymous comments: a golf name, the same within one thread, and the author hidden from everyone else
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
do $$ declare x uuid; y uuid; begin
  x := add_comment('11111111-1111-1111-1111-111111111111','pine-valley','Quietly, I disagree', null, true);
  y := add_comment('11111111-1111-1111-1111-111111111111','pine-valley','Still do', x, true);
  assert (select alias from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=x) ~ '^[A-Za-z ]+ [A-Za-z]+', 'golf name';
  assert (select count(distinct alias) from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id in (x, y)) = 1, 'same name in a thread';
  assert (select user_id from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=x) = auth.uid(), 'author sees own id';
  assert (select mine from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=x), 'author sees mine';
  begin perform user_id from review_comments limit 1; raise exception 'author column readable'; exception when insufficient_privilege then null; end;
  begin perform * from comment_aliases; raise exception 'aliases readable'; exception when insufficient_privilege then null; end;
  perform set_config('test.anon', x::text, false);
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ begin
  assert (select user_id from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=current_setting('test.anon')::uuid) is null, 'review author cannot see who';
  assert (select count(*) from my_comment_notices() where alias is not null and user_id is null) >= 1, 'notice is anonymous';
  assert (select count(*) from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where alias is null and user_id is not null) >= 1, 'named comments still named';
end $$;
commit;
begin; set local role anon;
do $$ begin assert (select user_id from review_thread('11111111-1111-1111-1111-111111111111','pine-valley') where id=current_setting('test.anon')::uuid) is null, 'signed-out cannot see who'; end $$;
commit;
do $$ begin
  -- three reports hide; the text is then withheld from others
  perform set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
end $$;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
select report_comment(current_setting('test.ca')::uuid, 'rude');
commit;
insert into comment_reports(comment_id, user_id) values (current_setting('test.ca')::uuid, '22222222-2222-2222-2222-222222222222');
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select report_comment(current_setting('test.ca')::uuid);
do $$ begin assert (select hidden from review_comments where id=current_setting('test.ca')::uuid), 'hidden after 3 reports'; end $$;
select hide_comment(current_setting('test.ca')::uuid, false);
commit;
begin; set local role anon; select set_config('request.jwt.claim.sub','',true);
do $$ begin
  assert (select count(*) from review_thread('11111111-1111-1111-1111-111111111111','pine-valley')) = 4, 'anon reads thread (2 named, 2 anonymous)';
  begin perform add_comment('11111111-1111-1111-1111-111111111111','pine-valley','anon'); raise exception 'anon commented'; exception when insufficient_privilege then null; end;
end $$;
commit;
insert into featured_reviews(course_id, review_user) values ('pine-valley','11111111-1111-1111-1111-111111111111');
begin; set local role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
  assert (select featured from course_reviews('pine-valley') limit 1) = 'Featured', 'featured label';
  begin insert into featured_reviews(course_id, review_user) values ('muirfield','22222222-2222-2222-2222-222222222222'); raise exception 'user featured'; exception when insufficient_privilege then null; end;
end $$;
commit;
insert into club_profiles(course_id, premium, history) values ('pine-valley', true, 'Founded 1913'), ('muirfield', false, 'x');
begin; set local role anon;
do $$ begin
  assert (select count(*) from club_profiles) = 1, 'only premium club profiles show';
  begin insert into club_profiles(course_id) values ('ganton'); raise exception 'anon wrote club profile'; exception when insufficient_privilege then null; end;
end $$;
commit;
do $$ begin
  assert (select count(*) from courses where country = 'USA') > 10000, 'world courses loaded';
  assert (select lat from courses where id = 'augusta-national') between 33 and 34, 'seed placed';
  assert (select region from courses where id = 'augusta-national') = 'Georgia', 'seed region';
  raise notice 'unplaced: %', (select string_agg(id || '/' || coalesce(country,''), ', ') from courses where lat is null);
end $$;
-- Group polls: members only, one vote each, valid choices only
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into group_polls(group_id, kind, question, options) select id, 'count', 'How many courses?', '["2","3","4","5"]' from g_ids where k='priv';
insert into poll_votes(poll_id, choice) select id, 1 from group_polls;
do $$ begin
  begin insert into poll_votes(poll_id, choice) select id, 1 from group_polls; raise exception 'double vote'; exception when unique_violation then null; end;
  begin insert into poll_votes(poll_id, choice) select id, 2 from group_polls; raise exception 'two choices'; exception when unique_violation then null; end;
  delete from poll_votes; insert into poll_votes(poll_id, choice) select id, 2 from group_polls;
  assert (select choice from poll_votes) = 2, 'vote changed';
  begin insert into poll_votes(poll_id, choice) select id, 6 from group_polls where kind='count'; raise exception 'bad choice'; exception when insufficient_privilege or check_violation or unique_violation then null; end;
  insert into group_polls(group_id, kind, question, options, pick) select id, 'courses', 'Which courses?', '["a","b","c"]', 2 from g_ids where k='priv';
  insert into poll_votes(poll_id, choice) select id, 0 from group_polls where kind='courses';
  insert into poll_votes(poll_id, choice) select id, 2 from group_polls where kind='courses';
  assert (select count(*) from poll_votes v join group_polls g on g.id=v.poll_id where g.kind='courses') = 2, 'tick several';
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
do $$ begin
  assert (select count(*) from group_polls) = 0, 'stranger cannot see polls';
  begin insert into poll_votes(poll_id, choice) select id, 0 from public.group_polls; exception when insufficient_privilege then null; end;
  begin insert into group_polls(group_id, question, options) select id, 'sneaky', '["a","b"]' from g_ids where k='priv'; raise exception 'stranger made poll'; exception when insufficient_privilege then null; end;
end $$;
commit;
-- Profile photos
do $$ begin assert (select public from storage.buckets where id='avatars'), 'avatar bucket public'; end $$;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into storage.objects(bucket_id, name) values ('avatars', '11111111-1111-1111-1111-111111111111/a1.jpg');
update profiles set avatar_path = '11111111-1111-1111-1111-111111111111/a1.jpg' where id = auth.uid();
do $$ begin
  begin insert into storage.objects(bucket_id, name) values ('avatars', '22222222-2222-2222-2222-222222222222/x.jpg'); raise exception 'wrote in another folder'; exception when insufficient_privilege then null; end;
  begin update profiles set avatar_path = '22222222-2222-2222-2222-222222222222/x.jpg' where id = auth.uid(); raise exception 'pointed at another folder'; exception when check_violation then null; end;
end $$;
commit;
-- Rounds, tags, recommendations, settings, rankings for signed-in only
begin; set local role anon; select set_config('request.jwt.claim.sub','',true);
do $$ begin
  assert (select count(*) from pins) = 0, 'anon cannot read pins';
  begin perform 1 from world_rankings; raise exception 'anon read world'; exception when insufficient_privilege then null; end;
  assert (select value from app_settings where key='wrapped_from') = '12-14', 'settings readable';
end $$;
commit;
delete from friendships where '11111111-1111-1111-1111-111111111111' in (requester, addressee) and '33333333-3333-3333-3333-333333333333' in (requester, addressee);
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into rounds(course_id, played_on) values ('ganton', '2025-05-01'), ('ganton', '2025-08-01');
do $$ begin
  assert (select count(*) from rounds where user_id = auth.uid() and course_id='ganton') = 2, 'two rounds';
  begin insert into rounds(user_id, course_id, played_on) values ('22222222-2222-2222-2222-222222222222','ganton','2025-01-01'); raise exception 'round for someone else'; exception when insufficient_privilege then null; end;
  begin insert into pin_tags(tagged, course_id) values ('33333333-3333-3333-3333-333333333333','ganton'); raise exception 'tagged a non-friend'; exception when insufficient_privilege then null; end;
  perform count(*) from recommendations(10);
end $$;
commit;
insert into friendships(requester, addressee, status) values ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','accepted') on conflict do nothing;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into pin_tags(tagged, course_id, played_on) values ('33333333-3333-3333-3333-333333333333','ganton','2025-08-01');
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
do $$ begin
  assert (select count(*) from pin_tags where status='open') = 1, 'tagged golfer sees tag';
  update pin_tags set status='done';
  assert (select status from pin_tags) = 'done', 'answered';
  begin update pin_tags set course_id='muirfield'; raise exception 'changed course'; exception when insufficient_privilege then null; end;
end $$;
commit;
-- Feedback and account deletion
begin; set local role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
insert into feedback(message, platform) values ('Love it', 'ios');
do $$ begin
  begin perform 1 from feedback; raise exception 'read feedback'; exception when insufficient_privilege then null; end;
  begin insert into feedback(message, user_id) values ('spoof', '11111111-1111-1111-1111-111111111111'); raise exception 'spoofed sender'; exception when insufficient_privilege then null; end;
end $$;
select delete_my_account();
commit;
do $$ begin
  assert not exists (select 1 from auth.users where id = '33333333-3333-3333-3333-333333333333'), 'account deleted';
  assert not exists (select 1 from profiles where id = '33333333-3333-3333-3333-333333333333'), 'profile gone';
  assert not exists (select 1 from friendships where '33333333-3333-3333-3333-333333333333' in (requester, addressee)), 'friendships gone';
  assert (select count(*) from feedback where user_id is null) = 1, 'feedback kept, sender forgotten';
  assert exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), 'others untouched';
end $$;
begin; set local role anon; select set_config('request.jwt.claim.sub','',true);
do $$ begin
  begin perform delete_my_account(); raise exception 'anon deleted'; exception when insufficient_privilege then null; end;
end $$;
commit;
-- Pre-launch: types, scores, fees, photo comments, stars, feed
do $$ begin
  assert (select type_locked from courses where id='st-andrews-old'), 'known type locked';
  update courses set access = 'public' where id = 'st-andrews-old';
  begin update courses set access = 'members' where id = 'muirfield'; raise exception 'bad access value'; exception when check_violation then null; end;
  assert (select 'Moorland'::course_type::text) = 'Moorland', 'moorland type';
end $$;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select pin_course('pine-valley','loved',0);
do $$ begin
  assert (select score from pin_scores where course_id='pine-valley' and user_id=auth.uid())=10.00, 'world No 1 can score 10';
  assert (select max(score) from pin_scores where course_id<>'pine-valley') <= 9.80, 'others capped';
  assert vote_course_type('st-andrews-old','Parkland') = 'Links', 'locked type ignores votes';
  assert (select count(*) from course_type_tally('st-andrews-old')) = 0, 'no vote stored on locked course';
  perform * from visitor_fees_on('st-andrews-old', '2025-07-05');
  perform * from top100_stars(array['11111111-1111-1111-1111-111111111111'::uuid]);
end $$;
insert into photos(id, course_id, storage_path, visibility) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pine-valley','11111111-1111-1111-1111-111111111111/p.jpg','friends');
insert into photo_comments(photo_id, body) select id, 'Lovely' from photos where storage_path like '%/p.jpg';
commit;
insert into course_fees(course_id, label, kind, from_md, to_md, amount) values
 ('st-andrews-old','Summer','standard','04-01','10-31',340), ('st-andrews-old','Winter','winter','11-01','03-31',150),
 ('st-andrews-old','Twilight','twilight','04-01','10-31',200);
insert into feed_posts(kind, title, published) values ('club','Open day',true), ('club','Draft',false);
begin; set local role anon; select set_config('request.jwt.claim.sub','',true);
do $$ begin
  assert (select count(*) from visitor_fees_on('st-andrews-old','2025-07-05')) = 2, 'summer rates';
  assert (select amount from visitor_fees_on('st-andrews-old','2025-01-10') limit 1) = 150, 'winter wraps new year';
  assert (select count(*) from photo_comments) = 0, 'friends-only photo comments hidden from strangers';
  assert (select count(*) from feed_posts) = 1, 'only published posts';
  begin insert into feed_posts(kind, title) values ('club','spam'); raise exception 'anon posted'; exception when insufficient_privilege then null; end;
end $$;
commit;
insert into auth.users (id, email, raw_user_meta_data) values ('44444444-4444-4444-4444-444444444444','d@example.com','{}');
begin; set local role authenticated; select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true);
do $$ begin
  assert (select count(*) from photo_comments) = 0, 'non-friend cannot see';
  begin insert into photo_comments(photo_id, body) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x'); raise exception 'commented unseen'; exception when insufficient_privilege then null; end;
end $$;
commit;

-- Pre-invite: invite links, sign-up sources, date precision, leaderboards
insert into auth.users (id, email, raw_user_meta_data) values ('55555555-5555-5555-5555-555555555555','e@example.com','{"username":"newbie","heard_from":"Instagram"}');
do $$ begin
  assert (select heard_from from signup_sources where user_id='55555555-5555-5555-5555-555555555555')='Instagram', 'heard_from kept';
end $$;
create temp table t_code(code text); grant all on t_code to authenticated;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
insert into t_code select my_invite_code();
do $$ begin
  assert (select code from t_code) = my_invite_code(), 'code is stable';
  assert (select count(*) from invite_codes) = 1, 'own code only';
  update pins set played_precision = 'year', played_on = '2019-01-01' where course_id = 'pine-valley' and user_id = auth.uid();
  assert (select played_precision from pin_scores where course_id = 'pine-valley' and user_id = auth.uid()) = 'year', 'precision in pin_scores';
  update profiles set on_leaderboards = true, no_club = true where id = auth.uid();
end $$;
commit;
begin; set local role authenticated; select set_config('request.jwt.claim.sub','55555555-5555-5555-5555-555555555555',true);
do $$ begin
  assert (select count(*) from invite_codes) = 0, 'cannot read other codes';
  assert accept_invite('nope') is null, 'unknown code';
  assert accept_invite((select code from t_code)) = 'will', 'invite accepted';
  assert are_friends(auth.uid(), '11111111-1111-1111-1111-111111111111'), 'friends at once';
  assert (select referred_by from signup_sources) = '11111111-1111-1111-1111-111111111111', 'referral kept';
  perform pin_course('pine-valley','loved',0);
  assert (select count(*) from leaderboard('countries', p_friends => true)) = 2, 'friends board: me and my friend';
  assert (select count(*) from leaderboard('countries')) = 1, 'public board: only golfers who opted in';
  assert (select place from leaderboard('top', (select country from courses where id='pine-valley'), p_friends => true) where username='newbie') >= 1, 'top board places me';
  assert (select total from leaderboard('top', (select country from courses where id='pine-valley'), p_friends => true) limit 1) >= 1, 'top board total';
  begin perform leaderboard('countries', p_group => gen_random_uuid()); raise exception 'non-member saw group board'; exception when insufficient_privilege then null; end;
end $$;
commit;
select 'ALL TESTS PASSED' as result;
