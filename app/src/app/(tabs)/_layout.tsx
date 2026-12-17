import { Tabs } from 'expo-router/tabs';
import Svg, { Circle, Path } from 'react-native-svg';
import { useColors } from '../../lib/theme';

const Icon = ({ d, color }: { d: 'list' | 'globe' | 'photo'; color: string }) => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {d === 'list' && <><Path d="M4 6h10M4 12h14M4 18h8" /><Circle cx={19} cy={6} r={2.5} /></>}
    {d === 'globe' && <><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>}
    {d === 'photo' && <><Path d="M4 7h3l2-2h6l2 2h3v12H4z" /><Circle cx={12} cy={13} r={3.5} /></>}
  </Svg>
);

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.ink, tabBarInactiveTintColor: c.mut, tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line }, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'My courses', tabBarIcon: ({ color }) => <Icon d="list" color={String(color)} /> }} />
      <Tabs.Screen name="world" options={{ title: 'Top 100', tabBarIcon: ({ color }) => <Icon d="globe" color={String(color)} /> }} />
      <Tabs.Screen name="photos" options={{ title: 'Photos', tabBarIcon: ({ color }) => <Icon d="photo" color={String(color)} /> }} />
    </Tabs>
  );
}
