import { createNavigationContainerRef } from '@react-navigation/native';

export type RootStack = {
  Tabs: undefined;
  NowPlaying: undefined;
  Queue: undefined;
  Collection: { kind: 'album' | 'artist' | 'folder' | 'playlist' | 'favorites' | 'recent' | 'mostPlayed' | 'recentlyAdded' | 'allSongs' | 'downloads'; key: string; title: string };
  Equalizer: undefined;
  AllSongs: undefined;
};

export const navRef = createNavigationContainerRef<RootStack>();

export function navigate<K extends keyof RootStack>(name: K, params?: RootStack[K]) {
  if (navRef.isReady()) (navRef as any).navigate(name, params);
}
