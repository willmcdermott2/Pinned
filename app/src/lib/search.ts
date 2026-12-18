import { FEATURED_RANK } from './featured';
import type { Course } from './types';
import { WORLD_FEATURED } from './worldfeatured';

// Course search used everywhere a golfer looks for a course. Any word of the name works ("andrews"
// finds St Andrews, "dornoch" Royal Dornoch), so do the town, county and country, and small
// misspellings are forgiven ("dornach" still finds Royal Dornoch). Best-known and best matches first.

const WORLD_RANK = new Map(WORLD_FEATURED.map((id, i) => [id, WORLD_FEATURED.length - i]));

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();

type Entry = { name: string; nameTokens: string[]; other: string[] };
const cache = new WeakMap<Course, Entry>();
function entry(co: Course): Entry {
  let e = cache.get(co);
  if (!e) {
    const name = norm(co.name);
    e = { name, nameTokens: name.split(' ').filter(Boolean), other: norm([co.place, co.region, co.country, co.type].filter(Boolean).join(' ')).split(' ').filter(Boolean) };
    cache.set(co, e);
  }
  return e;
}

/** Edit distance between a and b, or max + 1 once it's clearly more than max. */
function within(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

// How well one word of the search matches one word of the course (0 = not at all).
function wordScore(q: string, t: string) {
  if (t === q) return 3;
  if (t.startsWith(q)) return 2.4;
  if (q.length >= 3 && t.includes(q)) return 1.4;
  if (q.length >= 4 && q[0] === t[0]) {  // misspellings rarely get the first letter wrong, and this keeps it quick
    const max = q.length >= 7 ? 2 : 1;
    if (within(q, t, max) <= max) return 1.2;
    // a misspelt start of a longer word: "dornac" for "dornoch"
    if (t.length > q.length && within(q, t.slice(0, q.length), max) <= max) return 1;
  }
  return 0;
}

/** A course's match score for the search (0 = no match). */
export function matchScore(co: Course, q: string) {
  const words = norm(q).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const e = entry(co);
  let total = 0;
  for (const w of words) {
    let best = 0;
    for (const t of e.nameTokens) best = Math.max(best, wordScore(w, t));
    for (const t of e.other) best = Math.max(best, wordScore(w, t) * 0.7);
    if (!best) return 0;
    total += best;
  }
  const nq = words.join(' ');
  if (e.name === nq) total += 6; else if (e.name.startsWith(nq)) total += 4; else if (e.name.includes(nq)) total += 2;
  return total;
}

const HOME = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland']);
// Famous courses, then Britain and Ireland (where most pinned golfers play), then full-length courses.
const fame = (co: Course) => Math.min(4, ((FEATURED_RANK.get(co.id) ?? 0) + (WORLD_RANK.get(co.id) ?? 0)) / 30)
  + (co.country && HOME.has(co.country) ? 1.5 : 0) + (co.holes && co.holes >= 18 ? 0.1 : 0);

/** Courses matching the search, best first. */
export function searchCourses(list: Iterable<Course>, q: string, opts: { limit?: number; filter?: (co: Course) => boolean; boost?: (co: Course) => number } = {}): Course[] {
  if (!norm(q)) return [];
  const found: { co: Course; s: number }[] = [];
  for (const co of list) {
    if (opts.filter && !opts.filter(co)) continue;
    const s = matchScore(co, q);
    if (s) found.push({ co, s: s + fame(co) + (opts.boost?.(co) ?? 0) });
  }
  found.sort((a, b) => b.s - a.s || a.co.name.localeCompare(b.co.name));
  return found.slice(0, opts.limit ?? 60).map(x => x.co);
}
