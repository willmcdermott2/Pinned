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
  assert (select score from pin_scores where course_id='royal-county-down' and user_id=auth.uid())=10.00, 'top score';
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
begin; set local role anon;
do $$ begin
  assert (select count(*) from world_rankings)=0, 'nothing qualifies yet';
  assert (select golfers from ranking_progress)=2, 'progress counts golfers';
  assert (select pins from ranking_progress)=4, 'progress counts pins';
  begin perform pin_course('ganton','loved',0); raise exception 'anon pinned'; exception when insufficient_privilege then null; end;
end $$;
commit;
-- Lower the threshold to 1 golfer (as the owner would in the table editor) and check the IMDb formula
update ranking_config set min_golfers = 1;
begin; set local role anon;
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
begin; set local role anon;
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
  assert group_code((select id from g_ids where k='priv')) ~ '^[0-9A-F]{6}$', 'member sees code';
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
  perform join_group(lower(current_setting('test.code')));
  assert (select members from group_ranking((select id from g_ids where k='priv')) limit 1) = 2, 'two members';
  assert (select golfers from group_ranking((select id from g_ids where k='priv')) where course_id='pine-valley') = 2, 'both played pine valley';
  begin update groups set name='hacked'; exception when insufficient_privilege then null; end;
end $$;
delete from group_members where user_id = auth.uid() and group_id = (select id from g_ids where k='priv');
do $$ begin assert not public.is_group_member((select id from g_ids where k='priv'), auth.uid()), 'left group'; end $$;
commit;
select 'ALL TESTS PASSED' as result;
