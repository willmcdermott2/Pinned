#!/bin/sh
# Read-only checks against the live Supabase project, using only the publishable key.
. "$(dirname "$0")/../client.env"
H="apikey: $SUPABASE_PUBLISHABLE_KEY"
get(){ curl -s --max-time 20 -H "$H" -H "Prefer: count=exact" -D - -o /tmp/body "$SUPABASE_URL/rest/v1/$1" | grep -i content-range; head -c 300 /tmp/body; echo; }
echo "courses:";        get "courses?select=id&limit=1"
echo "world_rankings:"; get "world_rankings?select=course_id&limit=1"
echo "booking_clicks (should be refused or empty):"; get "booking_clicks?select=id&limit=1"
echo "anon pin attempt (should be refused):"
curl -s --max-time 20 -X POST -H "$H" -H "Content-Type: application/json" "$SUPABASE_URL/rest/v1/rpc/pin_course" -d '{"p_course":"ganton","p_band":"loved","p_position":0}'; echo
