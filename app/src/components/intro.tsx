import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { useColors } from '../lib/theme';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

/**
 * Opening animation: a ball on a tee peg lifts into the pin, the tee stretches into the
 * middle line, then the other two lines draw in, leaving the logo. Same 44-unit grid as Logo.
 */
// While it shows it takes every touch, so nothing underneath (the menu's swipe included) reacts.
export function Intro({ onDone, onDrawn, fontsReady, appReady = true }: { onDone: () => void; onDrawn?: () => void; fontsReady: boolean; appReady?: boolean }) {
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
  // Once drawn, the logo holds while the courses load (at most 8 seconds), then fades.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (t < 1) return;
    onDrawn?.();
    const id = setTimeout(() => setWaited(true), 8000);
    return () => clearTimeout(id);
  }, [t >= 1]);
  useEffect(() => {
    if (t < 1 || !fontsReady || (!appReady && !waited) || done.current) return;
    done.current = true;
    Animated.timing(fade, { toValue: 0, duration: 280, delay: 350, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start(() => onDone());
  }, [t, fontsReady, appReady, waited, fade, onDone]);

  // In clear steps so no two shapes blend into something else:
  // 1. a golf ball on a tee; 2. the tee drops away (the ball stays put); 3. the ball lifts and opens
  // into the pin's ring as its stem and the middle line draw out; 4. the other two lines and the name.
  const pT = ease((t - 0.2) / 0.16), p1 = ease((t - 0.4) / 0.2), pL = ease((t - 0.5) / 0.16), p3 = ease((t - 0.7) / 0.18);
  const cy = 18.5 - 6 * p1, r = 4.5 + 1 * p1;
  const drop = 7 * pT;                     // the tee slides down as it fades
  const stemTop = cy + r;
  const S = 3;
  return (
    <Animated.View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', opacity: fade, zIndex: 100 }}>
      <View accessible accessibilityLabel="pinned" style={{ alignItems: 'center', gap: 14 }}>
        <Svg width={132} height={132} viewBox="0 0 44 44" fill="none" stroke={c.ink} strokeWidth={S} strokeLinecap="butt">
          {pT < 1 ? (
            <G opacity={1 - pT} transform={`translate(0 ${drop})`}>
              <Path strokeLinejoin="round" d="M27 22.2 Q31.5 26.36 36 22.2" />
              <Line x1={31.5} y1={25} x2={31.5} y2={37} strokeWidth={2.2} />
              <Path stroke="none" fill={c.ink} d="M28.3 24 Q30.4 24.9 30.4 29 L32.6 29 Q32.6 24.9 34.7 24 Z" />
            </G>
          ) : null}
          {p1 > 0.02 && 24.5 - stemTop > 0.3 ? <Line x1={31.5} y1={stemTop} x2={31.5} y2={stemTop + (24.5 - stemTop) * pL} /> : null}
          {pL > 0.01 ? <Line x1={31.5 - 27.5 * pL} y1={24.5} x2={31.5 + 6.5 * pL} y2={24.5} /> : null}
          <Circle cx={31.5} cy={cy} r={r} fill={c.ink} fillOpacity={1 - p1} />
          {p3 > 0.01 ? <Line x1={26 - 22 * p3} y1={12.5} x2={26} y2={12.5} /> : null}
          {p3 > 0.01 ? <Line x1={4} y1={36.5} x2={4 + 16 * p3} y2={36.5} /> : null}
        </Svg>
        <Text style={{ fontFamily: fontsReady ? 'Newsreader_400Regular' : undefined, fontSize: 40, color: c.ink, opacity: p3, letterSpacing: -0.3 }}>pinned</Text>
      </View>
    </Animated.View>
  );
}
