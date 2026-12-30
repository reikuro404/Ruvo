import React, { useMemo } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet, FlatList, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLibrary, mostPlayed } from '../store/library';
import { Screen, Title, SectionHeader, GradientButton, OutlineButton, Empty } from '../components/UI';
import Artwork from '../components/Artwork';
import TrackRow from '../components/TrackRow';
import { useTheme } from '../theme';
import { controller, usePlayerUi } from '../player/controller';
import { navigate } from '../navigation';
import { scanLibrary } from '../library/scanner';
import type { Track } from '../types';

function Card({ track, list, label }: { track: Track; list: Track[]; label: string }) {
  const t = useTheme();
  return (
    <Pressable style={{ width: 128, marginRight: 12 }} onPress={() => controller.playList(list.map((x) => x.id), list.indexOf(track), { label })}>
      <Artwork track={track} size={128} radius={14} />
      <Text numberOfLines={1} style={{ color: t.text, fontWeight: '700', marginTop: 8 }}>
        {track.title}
      </Text>
      <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
        {track.artist}
      </Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const t = useTheme();
  const songs = useLibrary((s) => s.songs);
  const byId = useLibrary((s) => s.byId);
  const recentIds = useLibrary((s) => s.recent);
  const favs = useLibrary((s) => s.favorites);
  const playCounts = useLibrary((s) => s.playCounts);
  const scanning = useLibrary((s) => s.scanning);
  const round = usePlayerUi((s) => s.round);
  const shuffleOn = usePlayerUi((s) => s.shuffle);

  const recent = useMemo(() => recentIds.map((r) => byId[r.id]).filter(Boolean).slice(0, 20), [recentIds, byId]);
  const top = useMemo(() => mostPlayed(20), [playCounts, byId]);
  const favTracks = useMemo(() => favs.map((id) => byId[id]).filter(Boolean), [favs, byId]);
  const added = useMemo(() => songs.slice().sort((a, b) => b.dateAdded - a.dateAdded).slice(0, 20), [songs]);

  const shuffleAll = () => controller.playList(songs.map((s) => s.id), undefined, { label: 'All songs', shuffle: true, isAll: true });

  const handleScan = async () => {
    try {
      await scanLibrary();
    } catch (e: any) {
      if (/denied/i.test(String(e?.message ?? e))) {
        Alert.alert('Permission Required', 'Ruvo needs permission to access audio files on your device.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
      }
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <Title right={<Pressable hitSlop={10} onPress={() => navigate('Collection', { kind: 'favorites', key: 'fav', title: 'Favourites' })}><Ionicons name="heart-outline" size={24} color={t.text} /></Pressable>}>Ruvo</Title>
        {songs.length === 0 ? (
          <Empty
            icon="musical-notes-outline"
            title={scanning ? 'Scanning your music…' : 'No songs yet'}
            body="Ruvo plays the music on your phone. Allow access to your music, or download songs from the Download tab."
            action={!scanning ? <GradientButton label="Scan my music" icon="refresh" onPress={handleScan} /> : undefined}
          />
        ) : (
          <>
            <View style={[styles.hero, { backgroundColor: t.card, borderColor: t.border }]}>
              <Text style={{ color: t.text, fontSize: 18, fontWeight: '800' }}>True shuffle</Text>
              <Text style={{ color: t.sub, marginTop: 4, lineHeight: 19 }}>
                Every one of your {songs.length} songs plays once, in a truly random order, before anything repeats.
                {shuffleOn && round > 0 ? `  Round ${round} in progress.` : ''}
              </Text>
              <View style={{ flexDirection: 'row', marginTop: 14, gap: 10 }}>
                <GradientButton label="Shuffle all" icon="shuffle" onPress={shuffleAll} small />
                <OutlineButton label="Play in order" icon="play" onPress={() => controller.playList(songs.map((s) => s.id), 0, { label: 'All songs', shuffle: false, isAll: true })} style={{ paddingVertical: 8 }} />
              </View>
            </View>

            <Pressable
              onPress={() => navigate('AllSongs')}
              style={[styles.allSongsBanner, { backgroundColor: t.card, borderColor: t.border }]}
              android_ripple={{ color: '#ffffff14' }}
            >
              <View style={[styles.allSongsIconBox, { backgroundColor: t.accent + '22' }]}>
                <Ionicons name="musical-notes" size={20} color={t.accent2} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>All Songs</Text>
                <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
                  Search, filter by artist, album, duration & more • {songs.length} tracks
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={t.faint} />
            </Pressable>

            {recent.length > 0 && (
              <>
                <SectionHeader onMore={() => navigate('Collection', { kind: 'recent', key: 'recent', title: 'Recently played' })}>Recently played</SectionHeader>
                <FlatList horizontal data={recent} keyExtractor={(x) => x.id} renderItem={({ item }) => <Card track={item} list={recent} label="Recently played" />} contentContainerStyle={{ paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false} />
              </>
            )}
            {top.length > 0 && (
              <>
                <SectionHeader onMore={() => navigate('Collection', { kind: 'mostPlayed', key: 'top', title: 'Most played' })}>Most played</SectionHeader>
                {top.slice(0, 5).map((tr, i) => (
                  <TrackRow key={tr.id} track={tr} onPress={() => controller.playList(top.map((x) => x.id), i, { label: 'Most played' })} />
                ))}
              </>
            )}
            {favTracks.length > 0 && (
              <>
                <SectionHeader onMore={() => navigate('Collection', { kind: 'favorites', key: 'fav', title: 'Favourites' })}>Favourites</SectionHeader>
                <FlatList horizontal data={favTracks.slice(0, 20)} keyExtractor={(x) => x.id} renderItem={({ item }) => <Card track={item} list={favTracks} label="Favourites" />} contentContainerStyle={{ paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false} />
              </>
            )}
            <SectionHeader onMore={() => navigate('Collection', { kind: 'recentlyAdded', key: 'added', title: 'Recently added' })}>Recently added</SectionHeader>
            <FlatList horizontal data={added} keyExtractor={(x) => x.id} renderItem={({ item }) => <Card track={item} list={added} label="Recently added" />} contentContainerStyle={{ paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: 16, marginTop: 6, padding: 16, borderRadius: 18, borderWidth: 1 },
  allSongsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  allSongsIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
