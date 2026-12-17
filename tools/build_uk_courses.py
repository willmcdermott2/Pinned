"""Builds supabase/setup-step5-uk-courses.sql from the OpenStreetMap-based UK & Ireland
golf course directory (github.com/sbeppuz/golf-course-directory, data (c) OpenStreetMap
contributors, ODbL). Usage: python3 build_uk_courses.py <path to golf_courses_uk_ireland.csv> <out.sql>"""
import csv, re, sys, unicodedata

SEED = {  # our hand-picked courses -> the OSM entry that is the same place
 'st-andrews-old': ('Old Course', 'St Andrews'), 'royal-county-down': ('Royal County Down Golf Course', None),
 'muirfield': ('Muirfield', None), 'carnoustie': ('The Carnoustie Championship Course', None), 'turnberry-ailsa': ('Turnberry', None),
 'prestwick': ('Prestwick Golf Club', None), 'north-berwick': ('The North Berwick Golf Club', None), 'kingsbarns': ('Kingsbarns Golf Links', None),
 'cruden-bay': ('Cruden Bay Golf Club', None), 'royal-aberdeen': ('Royal Aberdeen Golf Club', None), 'machrihanish': ('Machrihanish Links', None),
 'royal-birkdale': ('Royal Birkdale Golf Club', None), 'royal-lytham': ('Royal Lytham & St Annes Golf Course', None),
 'royal-liverpool': ('Royal Liverpool Golf Course', None), 'ballybunion-old': ('Ballybunion Golf Club', None),
 'portmarnock': ('Portmarnock Golf Club', None), 'european-club': ('European Club Golf Course', None), 'old-head': ('Old Head Golf Links', None),
 'adare-manor': ('Adare Manor Golf Club', None), 'sunningdale-old': ('Sunningdale Golf Club', None), 'swinley-forest': ('Swinley Forest Golf Club', None),
 'walton-heath-old': ('Walton Heath Golf Course', None), 'woodhall-spa': ('The National Golf Centre (Woodhall Spa)', None),
 'ganton': ('Ganton Golf Club', None), 'berkshire-red': ('The Berkshire Golf Club', None), 'wentworth-west': ('Wentworth Club', None),
 'gleneagles-kings': ('Gleneagles Golf Resort', None),
}
HAND = {'royal-portrush': (55.2049, -6.6366), 'royal-dornoch': (57.8768, -4.0262), 'lahinch-old': (52.9355, -9.3485),
        'royal-st-georges': (51.2737, 1.3718), 'royal-troon': (55.5300, -4.6556)}
SKIP = re.compile(r'pitch\s*(and|&|n)\s*putt|driving range|mini(ature)? golf|crazy golf|footgolf|adventure golf|putting green|golf range|golf centre range', re.I)

def q(v):
    return 'null' if v in (None, '') else "'" + str(v).replace("'", "''") + "'"
def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'&', ' and ', s); s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s[:70].strip('-') or 'course'
def kind(name):
    n = name.lower()
    if 'links' in n: return 'Links'
    if 'heath' in n: return 'Heathland'
    return 'Other'
def num(v, lo, hi):
    try: x = int(float(v)); return x if lo <= x <= hi else None
    except ValueError: return None

rows = list(csv.DictReader(open(sys.argv[1], encoding='utf-8-sig')))
taken = set(SEED) | set(HAND) | set(open(sys.argv[3]).read().split()) if len(sys.argv) > 3 else set(SEED) | set(HAND)
updates, inserts, used = [], [], set()
for cid, (name, city) in SEED.items():
    m = [r for r in rows if r['name'] == name and (city is None or r['city'] == city)]
    assert len(m) == 1, (cid, len(m)); r = m[0]; used.add(id(r))
    updates.append(f"({q(cid)},{r['lat']},{r['lon']},{num(r['holes'],1,72) or 'null'},{num(r['par'],20,90) or 'null'},{q(r['website'] if r['website'].startswith('http') else '')},{q(r['osm_url'])})")
for cid, (la, lo) in HAND.items():
    updates.append(f"({q(cid)},{la},{lo},null,null,null,null)")
skipped = 0
for r in rows:
    if id(r) in used: continue
    if r['course_type'] in ('Pitch and putt', 'Driving range') or SKIP.search(r['name']): skipped += 1; continue
    base = slug(r['name']); cid = base
    if cid in taken: cid = f"{base}-{slug(r['city'] or r['county'] or r['region'])}"[:80].strip('-')
    n = 2
    while cid in taken: cid = f"{base}-{n}"; n += 1
    taken.add(cid)
    place = r['city'] or r['county'] or None
    site = r['website'] if r['website'].startswith('http') else ''
    inserts.append(f"({q(cid)},{q(r['name'][:120])},{q(place)},{q(r['region'])},{q(kind(r['name']))},{r['lat']},{r['lon']},{num(r['holes'],1,72) or 'null'},{num(r['par'],20,90) or 'null'},{q(site[:300])})")

with open(sys.argv[2], 'w') as f:
    f.write("-- pinned: every golf course in the UK and Ireland, with map positions.\n"
            "-- Course data (c) OpenStreetMap contributors, Open Database License (ODbL),\n"
            "-- via github.com/sbeppuz/golf-course-directory (snapshot 10 Nov 2026). Safe to run more than once.\n\n")
    f.write("update public.courses c set lat = v.lat, lon = v.lon, holes = coalesce(c.holes, v.holes), par = coalesce(c.par, v.par),\n"
            "  website = coalesce(c.website, v.website), osm_url = coalesce(c.osm_url, v.osm_url)\nfrom (values\n" + ",\n".join(updates) +
            "\n) as v(id, lat, lon, holes, par, website, osm_url) where c.id = v.id;\n\n")
    pass
half = (len(inserts) + 1) // 2
for part, chunk in ((1, inserts[:half]), (2, inserts[half:])):
  with open(sys.argv[2].replace('.sql', f'_part{part}.sql'), 'w') as f:
    f.write(f"-- pinned: UK and Ireland golf courses, part {part} of 2. Run after the map step. Safe to run more than once.\n"
            "-- Course data (c) OpenStreetMap contributors, Open Database License (ODbL), via github.com/sbeppuz/golf-course-directory.\n\n")
    for i in range(0, len(chunk), 500):
        f.write("insert into public.courses (id, name, place, country, type, lat, lon, holes, par, website) values\n"
                + ",\n".join(chunk[i:i+500]) + "\non conflict (id) do nothing;\n\n")
print(f"updated {len(updates)}, inserted {len(inserts)}, skipped {skipped}", file=sys.stderr)
