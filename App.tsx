import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StatusBar, AppState } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator, BottomTabBar } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from './src/theme';
import { navRef } from './src/navigation';
import { ensureLoaded, ensurePlayer } from './src/boot';
import { useLibrary } from './src/store/library';
import { scanLibrary } from './src/library/scanner';
import { updateYtdlp } from './src/download/ytdlp';
import MiniPlayer from './src/components/MiniPlayer';
import TrackMenuHost from './src/components/TrackMenu';
import PromptHost from './src/components/Prompt';
import OnboardingHost from './src/components/OnboardingHost';
import HomeScreen from './src/screens/HomeScreen';
import LibraryScreen from './src/screens/LibraryScreen';
import PlaylistsScreen from './src/screens/PlaylistsScreen';
import DownloadScreen from './src/screens/DownloadScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import NowPlayingScreen from './src/screens/NowPlayingScreen';
import QueueScreen from './src/screens/QueueScreen';
import CollectionScreen from './src/screens/CollectionScreen';
import EqualizerScreen from './src/screens/EqualizerScreen';
import AllSongsScreen from './src/screens/AllSongsScreen';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

function TabsScreen() {
  const t = useTheme();
  return (
    <Tabs.Navigator
      tabBar={(props) => (
        <View style={{ backgroundColor: t.bg }}>
          <MiniPlayer />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: t.accent2,
        tabBarInactiveTintColor: t.faint,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11 },
        tabBarIcon: ({ color, size, focused }) => {
          const icons: Record<string, [string, string]> = {
            Home: ['home', 'home-outline'],
            Library: ['library', 'library-outline'],
            Playlists: ['albums', 'albums-outline'],
            Download: ['cloud-download', 'cloud-download-outline'],
            Settings: ['settings', 'settings-outline'],
          };
          const [on, off] = icons[route.name];
          return <Ionicons name={(focused ? on : off) as any} size={size - 2} color={color} />;
        },
      })}
    >
      <Tabs.Screen name="Home" component={HomeScreen} />
      <Tabs.Screen name="Library" component={LibraryScreen} />
      <Tabs.Screen name="Playlists" component={PlaylistsScreen} />
      <Tabs.Screen name="Download" component={DownloadScreen} />
      <Tabs.Screen name="Settings" component={SettingsScreen} />
    </Tabs.Navigator>
  );
}

export default function App() {
  const t = useTheme();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      await ensureLoaded();
      setReady(true);
      try {
        await ensurePlayer();
      } catch (e) {
        console.warn('player setup', e);
      }
      // First launch, or library older than an hour: refresh in the background.
      const { tracks, lastScan } = useLibrary.getState();
      if (!tracks.length || Date.now() - lastScan > 3600_000) scanLibrary().catch((e) => console.warn('scan', e));
      // Keep the on-phone yt-dlp current (at most once a day, in the background).
      setTimeout(() => updateYtdlp(), 4000);
    })();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && Date.now() - useLibrary.getState().lastScan > 10 * 60_000) scanLibrary().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={t.accent2} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <NavigationContainer ref={navRef} theme={{ ...DarkTheme, colors: { ...DarkTheme.colors, background: t.bg, card: t.surface, primary: t.accent2 } }}>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="Tabs" component={TabsScreen} />
          <Stack.Screen name="AllSongs" component={AllSongsScreen} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="Collection" component={CollectionScreen} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="Equalizer" component={EqualizerScreen} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="NowPlaying" component={NowPlayingScreen} options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="Queue" component={QueueScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        </Stack.Navigator>
      </NavigationContainer>
      <TrackMenuHost />
      <PromptHost />
      <OnboardingHost />
    </SafeAreaProvider>
  );
}
