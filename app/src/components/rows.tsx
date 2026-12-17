import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { serif, useColors } from '../lib/theme';
import { where, type Course } from '../lib/types';
import { Body, Pill, Serif } from './ui';

/** One course row: position, name, type, place, and whatever sits on the right. */
export function CourseRow({ pos, co, note, right }: { pos?: number | string; co: Course; note?: string; right?: ReactNode }) {
  const c = useColors();
  return (
    <Pressable onPress={() => router.push(`/course/${co.id}`)} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
      {pos !== undefined && <Body style={{ fontFamily: serif, fontSize: 24, width: 32, textAlign: 'center', color: c.mut }}>{pos}</Body>}
      <View style={{ flex: 1, gap: 3 }}>
        <Serif numberOfLines={2}>{co.name}</Serif>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {co.type !== 'Other' && <Pill label={co.type} />}<Body muted size={14}>{[where(co), note].filter(Boolean).join(' · ')}</Body>
        </View>
      </View>
      {right}
    </Pressable>
  );
}
