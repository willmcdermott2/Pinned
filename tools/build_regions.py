"""Gives every course a golfing region (county) and draws region outlines for the map.

Regions: England uses ceremonial-style counties, Scotland groups council areas into the
names golfers use (Ayrshire, the Lothians…), Wales uses its counties, Northern Ireland its
six counties and Ireland its 26. Boundaries: Natural Earth admin-1 (public domain), 1:10m.
Usage: python3 build_regions.py <ne_10m_admin_1_states_provinces.geojson> <out.sql> <out regions.ts>
Reads course positions from supabase/seed_uk_courses*.sql and supabase/seed_uk_courses.sql."""
import json, math, re, sys, os
from shapely.geometry import shape, Point
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(__file__), '..')
SCOT = {'North Ayshire': 'Ayrshire', 'South Ayrshire': 'Ayrshire', 'East Ayrshire': 'Ayrshire',
        'East Dunbartonshire': 'Dunbartonshire', 'West Dunbartonshire': 'Dunbartonshire',
        'Renfrewshire': 'Renfrewshire', 'East Renfrewshire': 'Renfrewshire', 'Inverclyde': 'Renfrewshire',
        'North Lanarkshire': 'Lanarkshire', 'South Lanarkshire': 'Lanarkshire', 'Glasgow': 'Glasgow',
        'Edinburgh': 'Edinburgh', 'Midlothian': 'Midlothian', 'East Lothian': 'East Lothian', 'West Lothian': 'West Lothian',
        'Aberdeen': 'Aberdeenshire', 'Aberdeenshire': 'Aberdeenshire', 'Dundee': 'Angus', 'Angus': 'Angus',
        'Perthshire and Kinross': 'Perthshire', 'Fife': 'Fife', 'Moray': 'Moray', 'Highland': 'Highlands',
        'Argyll and Bute': 'Argyll and Bute', 'Scottish Borders': 'Scottish Borders', 'Dumfries and Galloway': 'Dumfries and Galloway',
        'Stirling': 'Stirlingshire', 'Falkirk': 'Stirlingshire', 'Clackmannanshire': 'Clackmannanshire',
        'Eilean Siar': 'Outer Hebrides', 'Orkney': 'Orkney', 'Shetland Islands': 'Shetland'}
NI = {'Antrim': 'County Antrim', 'Ballymena': 'County Antrim', 'Ballymoney': 'County Antrim', 'Belfast': 'County Antrim',
      'Carrickfergus': 'County Antrim', 'Larne': 'County Antrim', 'Lisburn': 'County Antrim', 'Moyle': 'County Antrim', 'Newtownabbey': 'County Antrim',
      'Ards': 'County Down', 'Banbridge': 'County Down', 'Castlereagh': 'County Down', 'Down': 'County Down', 'North Down': 'County Down', 'Newry and Mourne': 'County Down',
      'Armagh': 'County Armagh', 'Craigavon': 'County Armagh', 'Coleraine': 'County Londonderry', 'Derry': 'County Londonderry',
      'Limavady': 'County Londonderry', 'Magherafelt': 'County Londonderry', 'Dungannon': 'County Tyrone', 'Omagh': 'County Tyrone',
      'Strabane': 'County Tyrone', 'Mid Ulster': 'County Tyrone', 'Fermanagh': 'County Fermanagh'}
IRL = {'Dún Laoghaire–Rathdown': 'Dublin', 'Fingal': 'Dublin', 'South Dublin': 'Dublin', 'Laoighis': 'Laois',
       'North Tipperary': 'Tipperary', 'South Tipperary': 'Tipperary'}
ENG = {'Kingston upon Hull': 'East Yorkshire', 'City of London': 'Greater London', 'Bristol': 'Somerset'}

def region(p):
    if p['adm0_a3'] == 'IRL': return 'County ' + IRL.get(p['name'], p['name'])
    u = p['geonunit']
    if u == 'Scotland': return SCOT[p['name']]
    if u == 'Northern Ireland': return NI[p['name']]
    if u == 'Wales': return {'Rhondda, Cynon, Taff': 'Rhondda Cynon Taf'}.get(p['name'], p['name'])
    return ENG.get(p['region_sub'], p['region_sub'])
def country(p):
    return 'Ireland' if p['adm0_a3'] == 'IRL' else p['geonunit']

feats = [f for f in json.load(open(sys.argv[1]))['features'] if f['properties']['adm0_a3'] in ('GBR', 'IRL')]
groups = {}
for f in feats:
    k = (region(f['properties']), country(f['properties']))
    groups.setdefault(k, []).append(shape(f['geometry']).buffer(0))
regions = {k: unary_union(v) for k, v in groups.items()}

# course positions from our SQL
pos = {}
for fn in ['seed_uk_courses_part1.sql', 'seed_uk_courses_part2.sql']:
    for m in re.finditer(r"^\('([a-z0-9-]+)','(?:[^']|'')*',(?:null|'(?:[^']|'')*'),'[^']*','[^']*',(-?[\d.]+),(-?[\d.]+)", open(os.path.join(ROOT, 'supabase', fn)).read(), re.M):
        pos[m.group(1)] = (float(m.group(3)), float(m.group(2)))
for m in re.finditer(r"^\('([a-z0-9-]+)',(-?[\d.]+),(-?[\d.]+)", open(os.path.join(ROOT, 'supabase', 'seed_uk_courses.sql')).read(), re.M):
    pos[m.group(1)] = (float(m.group(3)), float(m.group(2)))

out, far = {}, 0
items = list(regions.items())
for cid, (lon, lat) in pos.items():
    pt = Point(lon, lat)
    hit = next((k for k, g in items if g.contains(pt)), None)
    if not hit:  # on the coast, just outside the outline
        k, g = min(items, key=lambda kg: kg[1].distance(pt))
        if g.distance(pt) > 0.15: far += 1
        hit = k
    out[cid] = hit[0]
    # the old Coleraine district crossed the Bann: Portrush side is County Antrim
    if hit[0] == 'County Londonderry' and lon > -6.685 and lat > 55.05: out[cid] = 'County Antrim'
print(f'{len(out)} courses, {len(regions)} regions, {far} placed by nearest outline over ~15km away', file=sys.stderr)

with open(sys.argv[2], 'w') as f:
    f.write("-- pinned: golfing regions (counties) for the UK and Ireland courses. Safe to run more than once.\n"
            "-- Boundaries: Natural Earth (public domain).\n\n"
            "alter table public.courses add column if not exists region text check (char_length(region) <= 60);\n"
            "create index if not exists courses_region_idx on public.courses(region);\n\n"
            "update public.courses c set region = v.region from (values\n")
    f.write(",\n".join(f"('{cid}','{r.replace(chr(39), chr(39)*2)}')" for cid, r in sorted(out.items())))
    f.write("\n) as v(id, region) where c.id = v.id and c.region is distinct from v.region;\n")

# region outlines and label spots, projected like lib/ukmap.ts
K, C, LON0, LAT0 = 100, math.cos(math.radians(54.5)), -11, 61
P = lambda lon, lat: ((lon - LON0) * K * C, (LAT0 - lat) * K)
counts = {}
for r in out.values(): counts[r] = counts.get(r, 0) + 1
lines = []
for (name, ctry), g in sorted(regions.items()):
    g = g.simplify(0.012, preserve_topology=True)
    polys = [g] if g.geom_type == 'Polygon' else list(g.geoms)
    d = ''
    for poly in polys:
        if poly.area < 0.002: continue
        pts = [P(x, y) for x, y in poly.exterior.coords]
        d += 'M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + 'Z'
    lp = g.representative_point()
    lx, ly = P(lp.x, lp.y)
    minx, miny, maxx, maxy = g.bounds
    x0, y1 = P(minx, miny); x1, y0 = P(maxx, maxy)
    lines.append(f"  {{ name: {json.dumps(name)}, country: {json.dumps(ctry)}, courses: {counts.get(name, 0)}, label: [{lx:.0f}, {ly:.0f}], box: [{x0:.0f}, {y0:.0f}, {x1:.0f}, {y1:.0f}], d: '{d}' }},")
with open(sys.argv[3], 'w') as f:
    f.write("// Golfing regions of the UK and Ireland: outline, label spot and bounding box in map units\n"
            "// (same projection as ukmap.ts). Built by tools/build_regions.py from Natural Earth (public domain).\n"
            "export type Region = { name: string; country: string; courses: number; label: [number, number]; box: [number, number, number, number]; d: string };\n"
            "export const REGIONS: Region[] = [\n" + "\n".join(lines) + "\n];\n")
