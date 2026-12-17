import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useColors } from '../lib/theme';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

/**
 * Opening animation: a ball on a tee peg lifts into the pin, the tee stretches into the
 * middle line, then the other two lines draw in, leaving the logo. Same 44-unit grid as Logo.
 */
export function Intro({ onDone, fontsReady }: { onDone: () => void; fontsReady: boolean }) {
  const c = useColors();
  const [t, setT] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const done = useRef(false);

  useEffect(() => {
    const start = Date.now(), dur = 2800;
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - start) / dur);
      setT(k);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (t < 1 || !fontsReady || done.current) return;
    done.current = true;
    Animated.timing(fade, { toValue: 0, duration: 280, delay: 350, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start(() => onDone());
  }, [t, fontsReady, fade, onDone]);

  // 0-25%: a golf ball resting on a tee. Then the ball lifts and becomes the pin's ring,
  // the peg sinks away, the tee's cup flattens into the middle line, and the other lines draw in.
  const p1 = ease((t - 0.22) / 0.2), p2 = ease((t - 0.46) / 0.2), p3 = ease((t - 0.7) / 0.2);
  const cy = 18.5 - 6 * p1, r = 4.5 + 1 * p1;
  const pegEnd = 26 + 11 * (1 - p1);
  const stemTop = cy + r;
  const dip = 1.6 * (1 - p2);              // the cup's curve, gone once it is a straight line
  const y = 23.8 + 0.7 * p2;                 // the cup settles onto the middle line's height
  const S = 3;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', opacity: fade, zIndex: 100 }}>
      <View accessible accessibilityLabel="pinned" style={{ alignItems: 'center', gap: 14 }}>
        <Svg width={132} height={132} viewBox="0 0 44 44" fill="none" stroke={c.ink} strokeWidth={S} strokeLinecap="butt">
          <Path strokeLinejoin="round" d={`M${27 - 23 * p2} ${y - dip} Q${31.5} ${y + dip * 1.6} ${36 + 2 * p2} ${y - dip}`} />
          {pegEnd - 26 > 0.4 ? <Line x1={31.5} y1={25} x2={31.5} y2={pegEnd} strokeWidth={2.2} /> : null}
          {pegEnd - 26 > 0.4 ? <Path stroke="none" fill={c.ink} d={`M28.3 24 Q30.4 24.9 30.4 ${Math.min(29, pegEnd)} L32.6 ${Math.min(29, pegEnd)} Q32.6 24.9 34.7 24 Z`} /> : null}
          {24.5 - stemTop > 0.4 ? <Line x1={31.5} y1={stemTop} x2={31.5} y2={24.5} /> : null}
          <Circle cx={31.5} cy={cy} r={r} fill={c.ink} fillOpacity={1 - p1} />
          {p3 > 0.01 ? <Line x1={26 - 22 * p3} y1={12.5} x2={26} y2={12.5} /> : null}
          {p3 > 0.01 ? <Line x1={4} y1={36.5} x2={4 + 16 * p3} y2={36.5} /> : null}
        </Svg>
        <Text style={{ fontFamily: fontsReady ? 'Newsreader_400Regular' : undefined, fontSize: 40, color: c.ink, opacity: p3, letterSpacing: -0.3 }}>pinned</Text>
      </View>
    </Animated.View>
  );
}
