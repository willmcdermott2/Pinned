import { Newsreader_400Regular, Newsreader_400Regular_Italic, Newsreader_500Medium, useFonts } from '@expo-google-fonts/newsreader';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { StoreProvider } from '../lib/store';
import { useColors, useScheme } from '../lib/theme';

export default function Root() {
  const [loaded] = useFonts({ Newsreader_400Regular, Newsreader_500Medium, Newsreader_400Regular_Italic });
  const c = useColors();
  const scheme = useScheme();
  if (!loaded) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <StoreProvider>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, headerTitleStyle: { fontFamily: 'Newsreader_500Medium' }, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ presentation: 'modal', title: '' }} />
        <Stack.Screen name="pin" options={{ presentation: 'modal', title: 'Pin a course' }} />
        <Stack.Screen name="course/[id]" options={{ title: '' }} />
        <Stack.Screen name="add-photo" options={{ presentation: 'modal', title: 'Add a photo' }} />
        <Stack.Screen name="profile" options={{ presentation: 'modal', title: 'Your profile' }} />
        <Stack.Screen name="golfer/[username]" options={{ title: '' }} />
      </Stack>
    </StoreProvider>
  );
}
