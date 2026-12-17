import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, type ViewStyle } from 'react-native';

/** Fades and lifts its children in when it mounts (give it a new key to replay). */
export function FadeIn({ children, style, delay = 0 }: { children: ReactNode; style?: ViewStyle; delay?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 260, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [v, delay]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{children}</Animated.View>;
}
