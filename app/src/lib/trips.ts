import { FEATURED_RANK } from './featured';
import type { Course, PinScore } from './types';
import { WORLD_FEATURED } from './worldfeatured';

const WORLD_RANK = new Map(WORLD_FEATURED.map((id, i) => [id, WORLD_FEATURED.length - i]));
export type Candidate = { co: Course; note: number; played: number };
export type Trip = { key: string; region: string; country: string; courses: Candidate[]; spreadKm: number };

export const km = (a: Course, b: Course) => {
  const p = Math.PI / 180, la1 = a.lat! * p, la2 = b.lat! * p;
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(((b.lon! - a.lon!) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * How highly regarded a course is, for suggesting where a group should go next: pinned's own Top 100
 * once it's live, then hidden gems, then the hand-picked well-known lists. Never shown as a ranking.
 */
export function notability(id: string, world: Map<string, number>, gems: Map<string, number>) {
  return (world.get(id) ?? 0) * 10 + (gems.get(id) ?? 0) * 30 + (FEATURED_RANK.get(id) ?? 0) * 2 + (WORLD_RANK.get(id) ?? 0) * 3;
}

/** Highly ranked courses that most of the group hasn't played (no more than half the members). */
export function unplayed(courses: Course[], pins: PinScore[], members: number, world: Map<string, number>, gems: Map<string, number>): Candidate[] {
  const played = new Map<string, number>();
  for (const p of pins) played.set(p.course_id, (played.get(p.course_id) ?? 0) + 1);
  return courses
    .map(co => ({ co, note: notability(co.id, world, gems), played: played.get(co.id) ?? 0 }))
    .filter(x => x.note > 0 && x.played <= members / 2 && x.co.lat != null)
    .sort((a, b) => a.played - b.played || b.note - a.note);
}

/**
 * Trip ideas: n courses close together (within about 70 km of the best one, in the same country, so
 * no trips across a sea), grouped by region, best-regarded first. Trips that mostly repeat a better
 * one are left out so the options differ.
 */
export function suggestTrips(cands: Candidate[], n: number, limit = 6): Trip[] {
  const byRegion = new Map<string, Candidate[]>();
  for (const c of cands) {
    const k = `${c.co.country}|${c.co.region ?? c.co.country}`;
    const l = byRegion.get(k); l ? l.push(c) : byRegion.set(k, [c]);
  }
  const trips: Trip[] = [];
  const all = cands;
  for (const [k, list] of byRegion) {
    const anchor = [...list].sort((a, b) => b.note - a.note)[0];
    const near = all.filter(c => c.co.id !== anchor.co.id && c.co.country === anchor.co.country && km(anchor.co, c.co) <= 70).sort((a, b) => b.note - a.note).slice(0, n - 1);
    if (near.length < n - 1) continue;
    const courses = [anchor, ...near];
    let spread = 0;
    for (const a of courses) for (const b of courses) spread = Math.max(spread, km(a.co, b.co));
    const [country, region] = k.split('|');
    trips.push({ key: courses.map(c => c.co.id).sort().join(','), region, country, courses, spreadKm: Math.round(spread) });
  }
  const chosen: Trip[] = [];
  for (const t of trips.sort((a, b) => b.courses.reduce((s, c) => s + c.note, 0) - a.courses.reduce((s, c) => s + c.note, 0))) {
    const ids = new Set(t.courses.map(c => c.co.id));
    if (chosen.some(o => o.courses.filter(c => ids.has(c.co.id)).length * 2 >= ids.size)) continue;
    chosen.push(t);
    if (chosen.length >= limit) break;
  }
  return chosen;
}
