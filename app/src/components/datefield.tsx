import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { fromIso, longDate, toIso, todayIso } from '../lib/dates';
import { serifItalic, useColors, useScheme } from '../lib/theme';
import { Button } from './ui';

/** The day you played: a calendar on phones, the browser's date box on the web. */
export function DateField({ label, value, onChange }: { label: string; value: string | null; onChange: (iso: string | null) => void }) {
  const c = useColors();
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
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontWeight: '600', fontSize: 15, color: c.ink }}>{label}</Text>
        {value ? <Text onPress={() => onChange(null)} style={{ fontSize: 14, color: c.mut }}>Clear</Text> : null}
      </View>
      {control}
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
