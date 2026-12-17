#!/bin/sh
# Spins up a throwaway Postgres, applies the stub, migrations and seed, then runs test.sql.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT="$HERE/../.."
D=$(mktemp -d); chown postgres "$D"
BIN=/usr/lib/postgresql/16/bin
su postgres -c "$BIN/initdb -D $D/data -A trust" >/dev/null
su postgres -c "$BIN/pg_ctl -D $D/data -o '-p 5499 -k $D' -l $D/log start -w" >/dev/null
P="psql -h $D -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
trap "su postgres -c '$BIN/pg_ctl -D $D/data stop -m fast' >/dev/null" EXIT
$P -f "$HERE/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do $P -f "$f"; done
$P -f "$ROOT/supabase/seed.sql"
$P -f "$ROOT/supabase/world_places.sql"
$P -c "select load_world_courses(pg_read_file('$ROOT/app/public/data/world-courses.json')::jsonb)"
for f in "$ROOT"/supabase/seed_uk_courses.sql "$ROOT"/supabase/seed_uk_courses_part1.sql "$ROOT"/supabase/seed_uk_courses_part2.sql; do $P -f "$f"; done
$P -f "$ROOT/supabase/hero_photos.sql"
$P -f "$HERE/test.sql"
