import { Image, Pressable, View } from 'react-native';
import type { Photo } from '../lib/photos';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { Body, Serif } from './ui';

const VIS = { public: 'everyone', friends: 'friends', private: 'only you' } as const;

export function PhotoGrid({ photos, onDelete, showCourse = true }: { photos: Photo[]; onDelete?: (p: Photo) => void; showCourse?: boolean }) {
  const c = useColors();
  const { course, session } = useStore();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {photos.map(p => {
        const mine = p.user_id === session?.user.id;
        return (
          <View key={p.id} style={{ flexGrow: 1, flexBasis: 220, maxWidth: 520, backgroundColor: c.card, borderRadius: 18, overflow: 'hidden' }}>
            {p.url ? <Image source={{ uri: p.url }} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: c.soft }} resizeMode="cover" accessibilityLabel={p.caption || course(p.course_id).name} />
              : <View style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: c.soft }} />}
            <View style={{ padding: 12, gap: 2 }}>
              {showCourse && <Serif size={17}>{course(p.course_id).name}</Serif>}
              {p.caption ? <Body size={14}>{p.caption}</Body> : null}
              <Body muted size={13}>{mine ? 'You' : p.by ?? 'A golfer'} · {VIS[p.visibility]}</Body>
              {mine && onDelete && (
                <Pressable onPress={() => onDelete(p)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                  <Body size={14} style={{ color: c.meh }}>Remove</Body>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}
