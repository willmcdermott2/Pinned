import { Image, Text, View } from 'react-native';
import { avatarUrl } from '../lib/avatars';
import { serif, useColors } from '../lib/theme';

/** A golfer's photo in a circle, or their initial when they haven't added one. */
export function Avatar({ who, size = 36 }: { who?: { username?: string; display_name?: string | null; avatar_path?: string | null } | null; size?: number }) {
  const c = useColors();
  const url = avatarUrl(who?.avatar_path);
  const initial = (who?.display_name || who?.username || '?').trim().charAt(0).toUpperCase();
  return url
    ? <Image source={{ uri: url }} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.soft }} />
    : (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: serif, fontSize: size * 0.45, color: c.mut }}>{initial}</Text>
      </View>
    );
}
