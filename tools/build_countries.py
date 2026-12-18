"""Builds app/src/lib/countryshapes.ts: one outline per country that has courses on pinned, in the
same projection as worldmap.ts, so the Countries page can fill in the ones you've played.
England, Scotland, Wales, Northern Ireland and Ireland are left out: the app fills those from the
county outlines in regions.ts. Natural Earth 1:50m admin 0 countries (public domain).
Usage: python3 build_countries.py <ne_50m_admin_0_countries.geojson>"""
import json, math, os, sys
from shapely.geometry import shape, Polygon, LineString
from shapely.ops import unary_union
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
R = 100 * math.cos(math.radians(54.5)) * 180 / math.pi
TOP, BOTTOM = 75.0, -56.0
mercy = lambda lat: R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
Y0 = mercy(TOP)
def P(lon, lat):
    lat = max(BOTTOM - 4, min(TOP + 4, lat))
    return (lon + 180) * R * math.pi / 180, Y0 - mercy(lat)

def path_of(geom, tol):
    out = []
    for g in ([geom] if isinstance(geom, Polygon) else list(geom.geoms)):
        for ring in [g.exterior]:
            cs = list(LineString([P(x, y) for x, y in ring.coords]).simplify(tol).coords)
            if len(cs) < 4: continue
            out.append('M' + 'L'.join(f'{x:.0f},{y:.0f}' for x, y in cs) + 'Z')
    return ''.join(out)

# pinned's country names -> Natural Earth's ADMIN names, where they differ.
ALIAS = {'USA': 'United States of America', 'UAE': 'United Arab Emirates', 'Serbia': 'Republic of Serbia',
         'Tanzania': 'United Republic of Tanzania', 'Eswatini': 'eSwatini', 'The Gambia': 'Gambia',
         'Macau': 'Macao S.A.R', 'Hong Kong': 'Hong Kong S.A.R.', 'Bahamas': 'The Bahamas',
         'Turkish Republic of Northern Cyprus': 'Northern Cyprus', 'Akrotiri Sovereign Base Area': 'Akrotiri Sovereign Base Area',
         'Dhekelia Cantonment': 'Dhekelia Sovereign Base Area', 'Australian Indian Ocean Territories': 'Indian Ocean Territories'}
SKIP = {'England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland'}

d = json.load(open(os.path.join(ROOT, 'app/public/data/world-courses.json')))
key = [k for k in d if k != 'cols'][0]
ci = d['cols'].index('country')
wanted = sorted({r[ci] for r in d[key] if r[ci]} - SKIP)
ne = {f['properties']['ADMIN']: f for f in json.load(open(sys.argv[1]))['features']}
out, missing = [], []
for name in wanted:
    f = ne.get(ALIAS.get(name, name))
    if not f: missing.append(name); continue
    g = shape(f['geometry'])
    # Tiny islands vanish at this size; keep each country's parts that are big enough to see,
    # and always its biggest one.
    parts = [g] if isinstance(g, Polygon) else sorted(g.geoms, key=lambda p: -p.area)
    keep = [p for i, p in enumerate(parts) if i == 0 or p.area > 0.15]
    d_ = path_of(unary_union(keep), 7)
    if d_: out.append(f'  {json.dumps(name, ensure_ascii=False)}: {json.dumps(d_)},')
with open(os.path.join(ROOT, 'app/src/lib/countryshapes.ts'), 'w') as fh:
    fh.write('// Country outlines for the Countries page, in the map projection of worldmap.ts.\n')
    fh.write('// Built by tools/build_countries.py from Natural Earth (public domain). The home nations and\n')
    fh.write('// Ireland come from the county outlines in regions.ts instead.\n')
    fh.write('export const COUNTRY_SHAPES: Record<string, string> = {\n' + '\n'.join(out) + '\n};\n')
print('wrote', len(out), 'countries; no outline for:', missing)
