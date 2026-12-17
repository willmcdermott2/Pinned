"""Builds app/src/lib/worldmap.ts: world land and country borders in pinned's map projection, and
re-projects the detailed GB&I coast (ukmap.ts) and county outlines (regions.ts) into it.
Projection: Mercator, scaled so Britain keeps the old map's scale (1 degree of latitude = 100 units
at 54.5 N). Natural Earth 1:50m (public domain).
Usage: python3 build_worldmap.py <natural earth geojson dir>"""
import json, math, os, re, sys
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, MultiLineString
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ne = sys.argv[1]
R = 100 * math.cos(math.radians(54.5)) * 180 / math.pi
TOP, BOTTOM = 75.0, -56.0
mercy = lambda lat: R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
Y0 = mercy(TOP)
def P(lon, lat):
    lat = max(BOTTOM - 4, min(TOP + 4, lat))
    return (lon + 180) * R * math.pi / 180, Y0 - mercy(lat)
W, H = P(180, 0)[0], P(0, BOTTOM)[1]
C = math.cos(math.radians(54.5))
def old_to_new(x, y):  # ukmap.ts / regions.ts units -> lon/lat -> new units
    return P(x / (100 * C) - 11, 61 - y / 100)

def path_of(geom, tol):
    out = []
    polys = [geom] if isinstance(geom, (Polygon, LineString)) else list(geom.geoms)
    for g in polys:
        rings = [g.exterior, *g.interiors] if isinstance(g, Polygon) else [g]
        for ring in rings:
            pts = [P(x, y) for x, y in ring.coords]
            ls = LineString(pts).simplify(tol)
            cs = list(ls.coords)
            if isinstance(g, Polygon) and len(cs) < 4: continue
            if len(cs) < 2: continue
            out.append('M' + 'L'.join(f'{x:.0f},{y:.0f}' for x, y in cs) + ('Z' if isinstance(g, Polygon) else ''))
    return ''.join(out)

land = []
for f in json.load(open(os.path.join(ne, 'ne_50m_land.geojson')))['features']:
    g = shape(f['geometry'])
    for p in (g.geoms if isinstance(g, MultiPolygon) else [g]):
        rp = p.representative_point()
        if -11 <= rp.x <= 2 and 49.8 <= rp.y <= 61: continue  # GB & Ireland: drawn from the detailed coast
        if rp.y < -60: continue
        if p.area < 0.02: continue
        land.append(path_of(p, 2.5))
borders = []
for f in json.load(open(os.path.join(ne, 'ne_50m_admin_0_boundary_lines_land.geojson')))['features']:
    borders.append(path_of(shape(f['geometry']), 2.5))

num = re.compile(r'(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)')
def reproj(d, prec=1):
    return num.sub(lambda m: '{:.{p}f},{:.{p}f}'.format(*old_to_new(float(m.group(1)), float(m.group(2))), p=prec), d)

uk = open(os.path.join(ROOT, 'app/src/lib/ukmap.ts')).read()
coast = re.search(r"export const COAST = '([^']*)'", uk).group(1)
regions = open(os.path.join(ROOT, 'app/src/lib/regions.ts')).read()
if 'mercator' not in regions:
    def fix_region(m):
        s = m.group(0)
        s = re.sub(r"label: \[(-?[\d.]+), (-?[\d.]+)\]", lambda k: 'label: [%.0f, %.0f]' % old_to_new(float(k.group(1)), float(k.group(2))), s)
        def box(k):
            x0, y0, x1, y1 = map(float, k.groups()); a = old_to_new(x0, y0); b = old_to_new(x1, y1)
            return 'box: [%.0f, %.0f, %.0f, %.0f]' % (a[0], a[1], b[0], b[1])
        s = re.sub(r"box: \[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\]", box, s)
        s = re.sub(r"d: '([^']*)'", lambda k: "d: '" + reproj(k.group(1)) + "'", s)
        return s
    regions = re.sub(r"  \{ name: .*\},?\n", fix_region, regions)
    regions = regions.replace('(same projection as ukmap.ts)', '(same projection as worldmap.ts: mercator)')
    open(os.path.join(ROOT, 'app/src/lib/regions.ts'), 'w').write(regions)

out = f"""// The world for pinned's map. Natural Earth (public domain): land and borders at 1:50m, with the
// detailed GB & Ireland coast from the old ukmap.ts. Built by tools/build_worldmap.py.
// Mercator, scaled so 1 degree of latitude is 100 units at 54.5 N (Britain keeps its old scale).
export const MAP_W = {W:.0f};
export const MAP_H = {H:.0f};
const R = {R!r};
const Y0 = {Y0!r};
export const project = (lon: number, lat: number) => {{
  const la = Math.max({BOTTOM - 4}, Math.min({TOP + 4}, lat)) * Math.PI / 180;
  return {{ x: (lon + 180) * R * Math.PI / 180, y: Y0 - R * Math.log(Math.tan(Math.PI / 4 + la / 2)) }};
}};
/** Great Britain and Ireland: the box the map opens on. */
export const UKIE_BOX: [number, number, number, number] = [{P(-10.8, 60.9)[0]:.0f}, {P(-10.8, 60.9)[1]:.0f}, {P(2, 49.8)[0]:.0f}, {P(2, 49.8)[1]:.0f}];
export const LAND = '{''.join(land)}';
export const BORDERS = '{''.join(borders)}';
export const COAST = '{reproj(coast)}';
"""
open(os.path.join(ROOT, 'app/src/lib/worldmap.ts'), 'w').write(out)
print('W', W, 'H', H, 'land', sum(map(len, land)), 'borders', sum(map(len, borders)), 'total', len(out))
