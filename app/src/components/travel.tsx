import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import type { Course, PinScore } from '../lib/types';
import { serifItalic, useColors } from '../lib/theme';
import { Body, Card, Title } from './ui';

const UK = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland']);

/** Where someone has played: countries, regions and this year's count, with the countries listed. */
export function TravelStats({ pins, course, who = 'You' }: { pins: PinScore[]; course: (id: string) => Course; who?: string }) {
  const c = useColors();
  const s = useMemo(() => {
    const year = String(new Date().getFullYear());
    const byCountry = new Map<string, number>();
    const regions = new Set<string>();
    let thisYear = 0;
    for (const p of pins) {
      const co = course(p.course_id);
      if (co.country) byCountry.set(co.country, (byCountry.get(co.country) ?? 0) + 1);
      if (co.region) regions.add(`${co.country}|${co.region}`);
      if (p.played_on?.startsWith(year)) thisYear++;
    }
    // The home nations count as one country (the UK) in the total, and are still listed by name.
    const nations = new Set([...byCountry.keys()].map(k => (UK.has(k) ? 'United Kingdom' : k)));
    return { countries: nations.size, regions: regions.size, thisYear, year, list: [...byCountry.entries()].sort((a, b) => b[1] - a[1]) };
  }, [pins, course]);
  if (!pins.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Body muted size={14} style={{ fontFamily: serifItalic, fontSize: 16 }}>Where {who === 'You' ? "you've" : `${who} has`} played</Body>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[[s.countries, s.countries === 1 ? 'country' : 'countries'], [s.regions, s.regions === 1 ? 'region' : 'regions'], [s.thisYear, `in ${s.year}`]].map(([n, l]) => (
          <View key={String(l)} style={{ flex: 1 }}><Title size={28}>{n}</Title><Body muted size={13}>{l}</Body></View>
        ))}
      </View>
      <Body size={14} style={{ color: c.mut }}>
        {s.list.map(([k, n], i) => <Body key={k} size={14} style={{ color: c.mut }}>{i ? ' · ' : ''}<Body size={14} style={{ color: c.ink }}>{k}</Body> {n}</Body>)}
      </Body>
      {who === 'You' ? <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/map')}>See them on the map</Body> : null}
    </Card>
  );
}
