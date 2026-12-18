# pinned

Rank the golf courses you've played. One Expo app (iPhone, Android, web) on a Supabase back end.

- `app/`: the Expo app. Run `cd app && npm install && npx expo start`.
- `supabase/`: database migrations, course seed and tests.
- `vercel.json`: builds the web version on Vercel.

The app reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` from `app/.env`. The publishable key is designed to be public; never commit the secret/service role key.

## Back end

## What's here

| Path | What it does |
| --- | --- |
| `supabase/migrations/20261217100000_init.sql` | Tables, ranking maths, security rules |
| `supabase/migrations/20261217100100_storage.sql` | Private photo bucket and who can see each file |
| `supabase/seed.sql` | The 81 catalogue courses (safe to re-run) |
| `supabase/tests/run.sh` | Spins up a throwaway Postgres and runs `supabase/tests/test.sql` against the migrations |

## Data model

- **profiles**: one per account, created automatically at sign-up. Usernames are unique, lowercase, 3 to 20 characters. If the requested one is taken, a `golfer_xxxxxxxx` name is given instead.
- **courses**: the catalogue plus courses golfers add themselves. Only we (the service role) can set `booking_url` or mark a course `verified`.
- **pins**: a golfer's ordered list. Each pin has a band (loved, fine, disliked) and a position in that band. Always write through `pin_course(course, band, position, played_on)` and `unpin_course(course)`, which keep positions contiguous.
- **pin_scores** (view): each pin's score out of 10 and overall rank. This uses the same rule as the prototype.
- **world_rankings** (view): the World 100. It averages everyone's scores, pulled toward the overall mean (weight of 2 golfers) so one rave can't top the list.
- **reviews**: one per golfer per course. These are public or private.
- **photos**: metadata for files in the `course-photos` bucket at `<user id>/<file>`. Each photo is public, friends-only or private, and the storage rules follow the same setting.
- **friendships**: a request, then an acceptance. This powers friends-only photos.
- **booking_clicks**: logged for every Book a tee time tap. Only the service role can read them, via `booking_click_totals`, for club billing.

## Who can do what

| | Anyone | Signed in | Only the owner | Only us (service role) |
| --- | --- | --- | --- | --- |
| Read courses, profiles, pins, world ranking | ✓ | | | |
| Pin/unpin, review, upload photos, add a missing course | | ✓ | | |
| Edit or delete a pin, review or photo | | | ✓ | |
| See private reviews and photos | | | ✓ | |
| See friends-only photos | | friends | ✓ | |
| Set booking links, verify courses, read click totals | | | | ✓ |

## Testing

```sh
sh supabase/tests/run.sh   # needs Postgres 16 binaries; prints ALL TESTS PASSED
```

The tests cover sign-up and usernames, pin ordering and scores, re-pinning and unpinning, private reviews, photo visibility for strangers and friends, blocked edits to other people's data and booking links, anonymous read-only access, and storage folders.

## Going live

1. Create a Supabase project, ideally in London (eu-west-2) for UK data.
2. Apply the two migration files in order, then `seed.sql`. Use the SQL editor, or `supabase db push` with the CLI.
3. Under Authentication → Providers, turn on email. Turn on Apple and Google too if you want them. Apple needs an Apple Developer account.
4. The app needs only the **Project URL** and the **anon / publishable key**. Never put the service role key in an app.

## Data credits

UK and Ireland course locations: © OpenStreetMap contributors, available under the
Open Database License (ODbL), via github.com/sbeppuz/golf-course-directory
(`tools/build_uk_courses.py` builds the SQL). The map outline is Natural Earth (public domain).

Course hero photos in `course_hero_photos` (`supabase/hero_photos.sql`) come from Wikimedia Commons,
each under the licence recorded with it (so far all CC BY-SA 2.0, from Geograph Britain and Ireland).
The app shows the photographer and licence on every one; only add photos whose licence allows this,
or that a club has given written permission for.

## TestFlight (iPhone testers)

Builds run in the cloud on EAS, using `app/eas.json`. From `app/`:

```sh
npx eas-cli@latest login                                  # free Expo account
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

The first run asks you to sign in with your Apple Developer account, then creates the signing certificate and the App Store Connect record. Build numbers go up by themselves. Before the first build, run `supabase/setup-step19-account-feedback.sql` in the Supabase SQL editor (account deletion and feedback). For the pre-launch update, also run `supabase/setup-step20-prelaunch.sql` (Moorland and Woodland types, locked course types, the 9.8 cap, photo comments, Top 100 stars, visitors' green fees, weekly ranking snapshots, the course feed and the open-to-visitors field). To fill in a club's green fees, add rows to `course_fees`; to post in the Course feed, add a row to `feed_posts` with `published` on. The privacy policy is `app/public/privacy.html`, served at `/privacy.html` on the web app.
