import { Tabs } from 'expo-router/tabs';
import Svg, { Circle, Path } from 'react-native-svg';
import { useStore } from '../../lib/store';
import { useColors } from '../../lib/theme';

const Icon = ({ d, color }: { d: 'list' | 'home' | 'globe' | 'photo' | 'people' | 'map' | 'gem' | 'flag'; color: string }) => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {d === 'home' && <><Path d="M3.5 11 12 4l8.5 7" /><Path d="M6 9.5V20h12V9.5" /><Path d="M10 20v-5.5h4V20" /></>}
    {d === 'list' && <><Path d="M4 6h10M4 12h14M4 18h8" /><Circle cx={19} cy={6} r={2.5} /></>}
    {d === 'globe' && <><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>}
    {d === 'people' && <><Circle cx={9} cy={8} r={3.5} /><Path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><Circle cx={17} cy={9} r={2.8} /><Path d="M16 14.6c2.6.2 4.6 1.9 5.3 5" /></>}
    {d === 'map' && <><Path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z" /><Circle cx={12} cy={9.8} r={2.4} /></>}
    {d === 'gem' && <><Path d="M6.5 4h11l3.5 5-9 11-9-11z" /><Path d="M3 9h18M9.5 4 8 9l4 11 4-11-1.5-5" /></>}
    {d === 'flag' && <><Path d="M6 21V4" /><Path d="M6 4h11l-2.5 3.5L17 11H6" /><Path d="M3 21h8" /></>}
    {d === 'photo' && <><Path d="M4 7h3l2-2h6l2 2h3v12H4z" /><Circle cx={12} cy={13} r={3.5} /></>}
  </Svg>
);

export default function TabsLayout() {
  const c = useColors();
  const { social } = useStore();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.ink, tabBarInactiveTintColor: c.mut, tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line }, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Icon d="home" color={String(color)} /> }} />
      <Tabs.Screen name="world" options={{ title: 'Top 100', tabBarIcon: ({ color }) => <Icon d="globe" color={String(color)} /> }} />
      <Tabs.Screen name="map" options={{ title: 'Map', tabBarIcon: ({ color }) => <Icon d="map" color={String(color)} /> }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarIcon: ({ color }) => <Icon d="flag" color={String(color)} /> }} />
      <Tabs.Screen name="gems" options={{ href: null, title: 'Hidden gems' }} />
      <Tabs.Screen name="photos" options={{ href: null, title: 'Gallery' }} />
      <Tabs.Screen name="friends" options={{ title: 'Friends', tabBarBadge: social.incoming.length || undefined, tabBarBadgeStyle: { backgroundColor: c.meh, color: '#fff' }, tabBarIcon: ({ color }) => <Icon d="people" color={String(color)} /> }} />
    </Tabs>
  );
}
