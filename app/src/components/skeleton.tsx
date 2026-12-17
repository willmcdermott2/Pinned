import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { useColors } from '../lib/theme';

/** Grey placeholder rows that gently pulse while a list loads. */
export function SkeletonRows({ n = 5 }: { n?: number }) {
  const c = useColors();
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0.5, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View style={{ opacity: v }} accessibilityLabel="Loading">
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line }}>
          <View style={{ width: 24, height: 20, borderRadius: 6, backgroundColor: c.soft }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ width: `${55 + ((i * 17) % 35)}%`, height: 16, borderRadius: 6, backgroundColor: c.soft }} />
            <View style={{ width: '35%', height: 12, borderRadius: 6, backgroundColor: c.soft }} />
          </View>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.soft }} />
        </View>
      ))}
    </Animated.View>
  );
}
