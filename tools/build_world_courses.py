"""Builds the worldwide course list (everything outside Great Britain and Ireland, which has its
own list) from the OpenStreetMap-derived dataset in github.com/L8ton-crypto/golf-globe
(public/discovered-courses.json; data (c) OpenStreetMap contributors, ODbL).

Gives each course a country and region (state, province or county) from Natural Earth (public
domain), places the hand-picked world courses already in seed.sql, and writes:
  app/public/data/world-courses.json   rows the database loads in one go (setup step 12)
  supabase/setup-step12-world-places.sql  positions and regions for the hand-picked courses
  app/src/lib/worldfeatured.ts            hand-picked ids for the zoomed-out map
Usage: python3 build_world_courses.py <discovered-courses.json> <natural earth geojson dir>"""
import json, math, os, re, sys, unicodedata
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src, ne = sys.argv[1], sys.argv[2]

SKIP = re.compile(r'pitch\s*(and|&|n|\'n\')\s*putt|driving range|mini(ature)?[\s-]?golf|crazy golf|foot\s?golf|adventure golf|putting|golf range|'
                  r'disc golf|frisbee|ground golf|park ?golf|grand golf|gateball|practice|range$|par 3 only|toptracer|topgolf|'
                  r'パークゴルフ|グラウンドゴルフ|グランドゴルフ|パターゴルフ|ゲートボール|打ちっぱなし|练习场|練習場|minigolf|swingolf|disk golf|kids|연습장|스크린|服务中心', re.I)
STOP = {'golf', 'club', 'course', 'country', 'links', 'the', 'of', 'and', 'cc', 'gc', 'resort', 'de', 'at', 'national', 'royal'}

# The hand-picked world courses in seed.sql, with roughly where they are.
SEEDS = {
 'national-golf-links': (40.91, -72.45, 'national golf links'), 'bandon-dunes': (43.19, -124.39, 'bandon'), 'pacific-dunes': (43.20, -124.38, 'pacific'),
 'kiawah-ocean': (32.61, -80.02, 'ocean'), 'whistling-straits': (43.85, -87.73, 'whistling'), 'chambers-bay': (47.20, -122.57, 'chambers'),
 'cabot-links': (46.23, -61.31, 'cabot'), 'barnbougle-dunes': (-41.00, 147.39, 'barnbougle'), 'tara-iti': (-36.07, 174.55, 'tara'),
 'pebble-beach': (36.568, -121.95, 'pebble'), 'cypress-point': (36.58, -121.97, 'cypress'), 'cabot-cliffs': (46.27, -61.27, 'cliffs'),
 'kauri-cliffs': (-35.04, 173.92, 'kauri'), 'teeth-of-the-dog': (18.40, -68.93, 'teeth dog casa campo'), 'augusta-national': (33.503, -82.022, 'augusta'),
 'oakmont': (40.526, -79.827, 'oakmont'), 'merion-east': (40.005, -75.31, 'merion'), 'winged-foot-west': (40.957, -73.757, 'winged'),
 'riviera': (34.05, -118.50, 'riviera'), 'bethpage-black': (40.745, -73.455, 'bethpage black'), 'muirfield-village': (40.12, -83.15, 'muirfield'),
 'crystal-downs': (44.66, -86.24, 'crystal'), 'chicago-gc': (41.85, -88.13, 'chicago'), 'tpc-sawgrass': (30.198, -81.394, 'sawgrass stadium'),
 'valderrama': (36.29, -5.31, 'valderrama'), 'st-georges-toronto': (43.66, -79.53, 'george'), 'hirono': (34.77, 135.03, 'hirono 廣野 广野'),
 'pine-valley': (39.79, -74.97, 'pine valley'), 'shinnecock-hills': (40.89, -72.44, 'shinnecock'), 'morfontaine': (49.13, 2.60, 'morfontaine'),
 'royal-melbourne-west': (-37.97, 145.03, 'melbourne'), 'kingston-heath': (-37.96, 145.08, 'kingston'), 'metropolitan': (-37.93, 145.10, 'metropolitan'),
 'victoria-gc': (-37.97, 145.05, 'victoria'), 'pinehurst-2': (35.19, -79.47, 'pinehurst'), 'sand-hills': (42.03, -101.05, 'sand hills'),
 'friars-head': (40.97, -72.72, 'friar'), 'streamsong-red': (27.66, -81.93, 'streamsong'), 'shadow-creek': (36.22, -115.12, 'shadow'),
 'desert-forest': (33.83, -111.94, 'desert forest'), 'tpc-scottsdale': (33.64, -111.91, 'scottsdale stadium'), 'we-ko-pa-saguaro': (33.62, -111.68, 'ko pa wekopa'),
 'pga-west-stadium': (33.65, -116.26, 'pga west stadium'), 'emirates-majlis': (25.09, 55.16, 'emirates majlis'), 'banff-springs': (51.17, -115.56, 'banff'),
 'jasper-park': (52.89, -118.06, 'jasper'), 'crans-sur-sierre': (46.31, 7.48, 'crans'),
 'cape-kidnappers': (-39.64, 177.08, 'kidnappers'), 'nsw-golf-club': (-33.995, 151.24, 'south wales nsw'),
}
COUNTRY = {'United States of America': 'USA', 'United Arab Emirates': 'UAE', "People's Republic of China": 'China', 'Republic of China': 'Taiwan',
           'South Korea': 'South Korea', 'Czech Republic': 'Czechia', 'The Bahamas': 'Bahamas', 'Republic of Ireland': 'Ireland',
           'Federated States of Micronesia': 'Micronesia', 'Kingdom of the Netherlands': 'Netherlands', 'Netherlands': 'Netherlands'}
UKIE = {'GB', 'IE'}

def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'&', ' and ', s); s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s[:60].strip('-')
def tokens(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return {t for t in re.findall(r'[a-z0-9]+', s) if t not in STOP and len(t) > 1}
def km(a, b, c, d):
    p = math.pi / 180
    return 6371 * 2 * math.asin(math.sqrt(math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2))
def kind(name):
    n = name.lower()
    if 'links' in n: return 'Links'
    if 'heath' in n: return 'Heathland'
    if 'desert' in n: return 'Desert'
    return 'Other'
def text(v, n):
    if v is None: return None
    v = str(v).strip()
    return v[:n] if v else None

# ---- boundaries ----
def load(fn):
    feats = json.load(open(os.path.join(ne, fn)))['features']
    geoms = [shape(f['geometry']) for f in feats]
    return feats, geoms, STRtree(geoms)
c_feats, c_geoms, c_tree = load('ne_10m_admin_0_countries.geojson')
a_feats, a_geoms, a_tree = load('ne_10m_admin_1_states_provinces.geojson')
def find(tree, geoms, pt):
    hit = [i for i in tree.query(pt) if geoms[i].contains(pt)]
    if hit: return hit[0]
    i = tree.nearest(pt)  # just offshore: the nearest one, if it's close
    return i if geoms[i].distance(pt) < 0.08 else None
def country_of(pt):
    i = find(c_tree, c_geoms, pt)
    if i is None: return None, None
    p = c_feats[i]['properties']
    iso = p.get('ISO_A2_EH') if p.get('ISO_A2_EH') not in (None, '-99') else p.get('ISO_A2')
    name = p.get('NAME_EN') or p.get('NAME')
    return iso, COUNTRY.get(name, name)
def region_of(pt):
    i = find(a_tree, a_geoms, pt)
    if i is None: return None
    p = a_feats[i]['properties']
    name = p.get('name_en') or p.get('name')
    return text(name, 60)

# ---- courses ----
raw = json.load(open(src))
rows, seen_ids = [], set()
existing = set(re.findall(r"\('([a-z0-9-]+)',", open(os.path.join(ROOT, 'supabase/seed.sql')).read()))
for f in ['seed_uk_courses.sql', 'seed_uk_courses_part1.sql', 'seed_uk_courses_part2.sql']:
    existing |= set(re.findall(r"'([a-z0-9-]{2,80})'", open(os.path.join(ROOT, 'supabase', f)).read()))
dropped = {'skip': 0, 'ukie': 0, 'dup': 0, 'nocountry': 0, 'seed': 0}

cands = []
for r in raw:
    name = (r.get('name') or '').strip().strip('"“”').strip()
    if len(name) < 2 or SKIP.search(name):
        dropped['skip'] += 1; continue
    h = r.get('holes')
    if isinstance(h, (int, float)) and h < 9:
        dropped['skip'] += 1; continue
    cands.append({**r, 'name': name[:120]})

# hand-picked seeds: take the nearest OSM course that shares a word with the name
seed_pos, used = {}, set()
for sid, (la, lo, words) in SEEDS.items():
    want = tokens(words)
    best = None
    for i, r in enumerate(cands):
        if abs(r['lat'] - la) > 0.1 or abs(r['lng'] - lo) > 0.12: continue
        d = km(la, lo, r['lat'], r['lng'])
        if d < 6 and tokens(r['name']) & want and (best is None or d < best[0]): best = (d, i)
    if best:
        r = cands[best[1]]; used.add(best[1]); seed_pos[sid] = (r['lat'], r['lng'])
    else:
        seed_pos[sid] = (la, lo)
for i in used: cands[i] = None
dropped['seed'] = len(used)

# Same name within 2 km: one course drawn as several shapes. Keep the first.
grid = {}
for r in cands:
    if r is None: continue
    key = (round(r['lat'] * 50), round(r['lng'] * 50))
    nm = re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', r['name']).encode('ascii', 'ignore').decode().lower()) or r['name']
    clash = False
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for o in grid.get((key[0] + dx, key[1] + dy), []):
                if o[0] == nm and km(o[1], o[2], r['lat'], r['lng']) < 2: clash = True
    if clash:
        dropped['dup'] += 1; continue
    grid.setdefault(key, []).append((nm, r['lat'], r['lng']))
    pt = Point(r['lng'], r['lat'])
    iso, country = country_of(pt)
    if iso in UKIE:
        dropped['ukie'] += 1; continue
    if not country:
        dropped['nocountry'] += 1; continue
    region = region_of(pt)
    osm = r['id'][4:] if r['id'].startswith('osm-') else None
    base = slug(r['name'])
    if len(base) < 4: base = f"course-{osm or len(rows)}"  # names in other scripts: use the OpenStreetMap id
    cid = base
    if cid in existing or cid in seen_ids:
        cid = f"{base}-{slug(region or country)}"[:76].strip('-')
    n = 2
    while cid in existing or cid in seen_ids:
        cid = f"{base[:70]}-{n}"; n += 1
    seen_ids.add(cid)
    osm = r['id'][4:] if r['id'].startswith('osm-') else None
    osm_url = f"https://www.openstreetmap.org/{ {'w': 'way', 'r': 'relation', 'n': 'node'}[osm[0]] }/{osm[1:]}" if osm and osm[0] in 'wrn' and osm[1:].isdigit() else None
    web = text(r.get('website'), 300)
    if web and not re.match(r'^https?://', web): web = None
    holes = r.get('holes') if isinstance(r.get('holes'), int) and 1 <= r['holes'] <= 72 else None
    par = r.get('par') if isinstance(r.get('par'), int) and 20 <= r['par'] <= 90 else None
    rows.append([cid, r['name'], text(r.get('addrCity'), 120) or region, country[:60], region, round(r['lat'], 5), round(r['lng'], 5), holes, par, web, osm_url, kind(r['name'])])

os.makedirs(os.path.join(ROOT, 'app/public/data'), exist_ok=True)
json.dump({'cols': ['id', 'name', 'place', 'country', 'region', 'lat', 'lon', 'holes', 'par', 'website', 'osm_url', 'type'], 'rows': rows},
          open(os.path.join(ROOT, 'app/public/data/world-courses.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

sql = ['-- Positions and regions for the hand-picked world courses (built by tools/build_world_courses.py)']
for sid, (la, lo) in seed_pos.items():
    pt = Point(lo, la); _, country = country_of(pt); region = region_of(pt)
    reg = "'" + region.replace("'", "''") + "'" if region else 'null'
    sql.append(f"update public.courses set lat = {la:.5f}, lon = {lo:.5f}, region = coalesce(region, {reg}) where id = '{sid}';")
open(os.path.join(ROOT, 'supabase/world_places.sql'), 'w').write('\n'.join(sql) + '\n')
open(os.path.join(ROOT, 'app/src/lib/worldfeatured.ts'), 'w').write(
    '// Hand-picked world courses that show first on the zoomed-out world map (never shown as a ranking).\n'
    'export const WORLD_FEATURED: string[] = [\n' + ''.join(f"  '{s}',\n" for s in SEEDS) + '];\n')
from collections import Counter
print(len(rows), 'courses;', dropped, '; seeds placed from OSM:', len(used), 'of', len(SEEDS))
print(Counter(r[3] for r in rows).most_common(25))
