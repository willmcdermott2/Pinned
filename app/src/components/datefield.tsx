import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { fromIso, longDate, MONTH_NAMES, toIso, todayIso } from '../lib/dates';
import type { Precision } from '../lib/types';
import { serifItalic, useColors, useScheme } from '../lib/theme';
import { Button } from './ui';

/** The day you played: a calendar on phones, the browser's date box on the web. With precision, golfers
 *  who don't remember the day can give just the month and year, or just the year (stored as the 1st). */
export function DateField({ label, value, onChange, precision, onPrecision }: { label: string; value: string | null; onChange: (iso: string | null) => void; precision?: Precision; onPrecision?: (p: Precision) => void }) {
  const c = useColors();
  const exact = !precision || precision === 'day';
  const scheme = useScheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(value ? fromIso(value) : new Date());

  const box = { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, justifyContent: 'center' as const, backgroundColor: c.bg };
  let control;
  if (Platform.OS === 'web') {
    control = createElement('input', {
      type: 'date', value: value ?? '', max: todayIso(), 'aria-label': label,
      onChange: (e: any) => onChange(e.target.value || null),
      style: { minHeight: 48, border: `1px solid ${c.line}`, borderRadius: 14, padding: '0 14px', fontSize: 16, color: c.ink, background: c.bg, fontFamily: 'inherit', colorScheme: scheme },
    });
  } else {
    const show = () => {
      if (Platform.OS === 'android') {
        DateTimePickerAndroid.open({ value: value ? fromIso(value) : new Date(), mode: 'date', maximumDate: new Date(), onChange: (e, d) => { if (e.type === 'set' && d) onChange(toIso(d)); } });
      } else { setDraft(value ? fromIso(value) : new Date()); setOpen(true); }
    };
    control = (
      <Pressable onPress={show} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? longDate(value) : 'not set'}`} style={box}>
        <Text style={{ fontSize: 17, color: value ? c.ink : c.mut, fontFamily: value ? serifItalic : undefined }}>{value ? longDate(value) : 'Choose a date'}</Text>
      </Pressable>
    );
  }
  const now = new Date();
  const y = value ? Number(value.slice(0, 4)) : null, m = value ? Number(value.slice(5, 7)) : null;
  const setPrecision = (p: Precision) => {
    onPrecision?.(p);
    if (!value) return;
    if (p === 'year') onChange(`${value.slice(0, 4)}-01-01`);
    else if (p === 'month') onChange(`${value.slice(0, 7)}-01`);
  };
  const pickYear = (yr: number) => {
    const mm = precision === 'month' ? Math.min(m ?? 1, yr === now.getFullYear() ? now.getMonth() + 1 : 12) : 1;
    onChange(`${yr}-${String(mm).padStart(2, '0')}-01`);
  };
  const years = Array.from({ length: 60 }, (_, i) => now.getFullYear() - i);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '600', fontSize: 15, color: c.ink }}>{label}</Text>
        {value ? <Text onPress={() => onChange(null)} style={{ fontSize: 14, color: c.mut }}>Clear</Text> : null}
      </View>
      {onPrecision ? <View style={{ flexDirection: 'row', gap: 6 }}>
        {([['day', 'Exact day'], ['month', 'Month and year'], ['year', 'Just the year']] as [Precision, string][]).map(([k, l]) => (
          <Pressable key={k} onPress={() => setPrecision(k)} accessibilityRole="button" accessibilityState={{ selected: (precision ?? 'day') === k }}
            style={{ paddingVertical: 6, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderColor: (precision ?? 'day') === k ? c.accent : c.line, backgroundColor: (precision ?? 'day') === k ? c.accent : 'transparent' }}>
            <Text style={{ fontSize: 13, color: (precision ?? 'day') === k ? c.onAccent : c.ink }}>{l}</Text>
          </Pressable>
        ))}
      </View> : null}
      {exact ? control : <View style={{ gap: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {years.map(yr => <Small key={yr} label={String(yr)} on={y === yr} onPress={() => pickYear(yr)} />)}
        </ScrollView>
        {precision === 'month' && y ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {MONTH_NAMES.map((name, i) => (y === now.getFullYear() && i > now.getMonth()) ? null : (
            <Small key={name} label={name.slice(0, 3)} on={m === i + 1} onPress={() => onChange(`${y}-${String(i + 1).padStart(2, '0')}-01`)} />
          ))}
        </View> : null}
        {value ? <Text style={{ fontSize: 16, color: c.ink, fontFamily: serifItalic }}>{longDate(value, precision)}</Text> : <Text style={{ fontSize: 14, color: c.mut }}>{precision === 'month' ? 'Choose the year, then the month' : 'Choose the year'}</Text>}
      </View>}
      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }} onPress={() => setOpen(false)} />
          <View style={{ backgroundColor: c.card, padding: 16, paddingBottom: 34, gap: 10 }}>
            <DateTimePicker value={draft} mode="date" display="spinner" maximumDate={new Date()} onChange={(_, d) => d && setDraft(d)} themeVariant={scheme} accentColor={c.ink} />
            <Button title="Done" onPress={() => { onChange(toIso(draft)); setOpen(false); }} />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function Small({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minWidth: 48, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : c.bg }}>
      <Text style={{ fontSize: 15, color: on ? c.onAccent : c.ink }}>{label}</Text>
    </Pressable>
  );
}
