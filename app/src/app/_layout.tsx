import { Newsreader_400Regular, Newsreader_400Regular_Italic, Newsreader_500Medium, useFonts } from '@expo-google-fonts/newsreader';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { View } from 'react-native';
import { Intro } from '../components/intro';
import { Welcome } from '../components/welcome';
import { setMenuEnabled } from '../components/menu';
import { InviteCatcher } from '../components/invitecatch';
import { StoreProvider } from '../lib/store';
import { useColors, useScheme } from '../lib/theme';

export default function Root() {
  const [loaded] = useFonts({ Newsreader_400Regular, Newsreader_500Medium, Newsreader_400Regular_Italic });
  const c = useColors();
  const scheme = useScheme();
  const [intro, setIntro] = useState(true);
  const [drawn, setDrawn] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
    {loaded ? <StoreProvider hold={!drawn} onReady={() => setDataReady(true)}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, headerTitleStyle: { fontFamily: 'Newsreader_500Medium' }, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ presentation: 'modal', title: '' }} />
        <Stack.Screen name="pin" options={{ presentation: 'modal', title: 'Pin a course' }} />
        <Stack.Screen name="course/[id]" options={{ title: '' }} />
        <Stack.Screen name="add-photo" options={{ presentation: 'modal', title: 'Add photos' }} />
        <Stack.Screen name="onboard" options={{ presentation: 'modal', title: "Courses you've played" }} />
        <Stack.Screen name="profile" options={{ presentation: 'modal', title: 'Your profile' }} />
        <Stack.Screen name="golfer/[username]" options={{ title: '' }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="join/[code]" options={{ title: 'Join a group' }} />
        <Stack.Screen name="wrapped" options={{ presentation: 'modal', title: 'Wrapped' }} />
        <Stack.Screen name="feedback" options={{ presentation: 'modal', title: 'Send feedback' }} />
        <Stack.Screen name="my-courses" options={{ title: 'My courses', headerBackTitle: 'Back' }} />
        <Stack.Screen name="countries" options={{ title: 'Countries', headerBackTitle: 'Back' }} />
        <Stack.Screen name="bucket" options={{ title: 'Bucket list', headerBackTitle: 'Back' }} />
        <Stack.Screen name="compare/[username]" options={{ title: 'Compare', headerBackTitle: 'Back' }} />
        <Stack.Screen name="course-feed" options={{ title: 'Course feed', headerBackTitle: 'Back' }} />
        <Stack.Screen name="feed" options={{ title: 'Friends feed', headerBackTitle: 'Back' }} />
        <Stack.Screen name="leaderboards" options={{ title: 'Leaderboards', headerBackTitle: 'Back' }} />
      </Stack>
      <Welcome active={!intro} />
      <InviteCatcher />
    </StoreProvider> : null}
    {intro ? <Intro fontsReady={loaded} appReady={dataReady} onDrawn={() => setDrawn(true)} onDone={() => { setDrawn(true); setIntro(false); setMenuEnabled(true); }} /> : null}
    </View>
  );
}
