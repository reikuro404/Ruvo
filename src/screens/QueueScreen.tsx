import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TrackPlayer, { useActiveTrack, Event, useTrackPlayerEvents, Track as TPTrack } from 'react-native-track-player';
import Artwork from '../components/Artwork';
import { useTheme } from '../theme';
import { controller, usePlayerUi } from '../player/controller';
import { useLibrary } from '../store/library';
import { prompt } from '../components/Prompt';

export default function QueueScreen() {
  const t = useTheme();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<TPTrack[]>([]);
  const [cur, setCur] = useState(0);
  const active = useActiveTrack();
  const { shuffle, round } = usePlayerUi();
  const byId = useLibrary((s) => s.byId);

  const load = useCallback(async () => {
    setQueue(await TrackPlayer.getQueue());
    setCur((await TrackPlayer.getActiveTrackIndex()) ?? 0);
  }, []);
  useEffect(() => {
    load();
  }, [active, load]);
  useTrackPlayerEvents([Event.PlaybackActiveTrackChanged, Event.PlaybackQueueEnded], load);

  const upcoming = queue.slice(cur + 1).map((tr, i) => ({ tr, index: cur + 1 + i }));
  const roundSize = shuffle ? controller.engine.size : 0;

  const handleClearUpcoming = async () => {
    Alert.alert('Clear upcoming queue?', 'This will remove all upcoming songs from the queue.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          await TrackPlayer.removeUpcomingTracks();
          load();
        },
      },
    ]);
  };

  const handleRemoveTrack = async (idx: number) => {
    try {
      await TrackPlayer.remove(idx);
      load();
    } catch {}
  };

  const handleSaveAsPlaylist = () => {
    const trackIds = queue
      .map((q) => (q as any).trackId as string)
      .filter((id) => id && byId[id]);
    if (!trackIds.length) return;
    prompt(
      'Save Queue as Playlist',
      '',
      (name) => {
        useLibrary.getState().createPlaylist(name, trackIds);
        Alert.alert('Playlist saved', `"${name}" with ${trackIds.length} songs was created.`);
      },
      'Save'
    );
  };

  const activeTrackObj = active ? byId[(active as any).trackId] : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={() => nav.goBack()} style={{ padding: 6 }}>
          <Ionicons name="chevron-down" size={28} color={t.text} />
        </Pressable>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', marginLeft: 8, flex: 1 }}>Up Next</Text>
        <Pressable hitSlop={8} onPress={handleSaveAsPlaylist} style={{ padding: 6, marginRight: 6 }}>
          <Ionicons name="bookmark-outline" size={22} color={t.accent2} />
        </Pressable>
        {upcoming.length > 0 && (
          <Pressable hitSlop={8} onPress={handleClearUpcoming} style={{ padding: 6 }}>
            <Ionicons name="trash-outline" size={21} color={t.danger} />
          </Pressable>
        )}
      </View>

      {/* Currently Playing Card */}
      {active && (
        <View style={[styles.nowPlayingCard, { backgroundColor: t.card, borderColor: t.border }]}>
          <Text style={[styles.nowPlayingLabel, { color: t.accent2 }]}>NOW PLAYING</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
            <Artwork track={activeTrackObj} size={42} radius={8} uri={activeTrackObj ? undefined : (active.artwork as string)} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text numberOfLines={1} style={{ color: t.text, fontWeight: '700', fontSize: 14 }}>
                {active.title}
              </Text>
              <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
                {active.artist}
              </Text>
            </View>
            <Ionicons name="volume-high" size={20} color={t.accent2} />
          </View>
        </View>
      )}

      {shuffle && (
        <Text style={{ color: t.sub, marginHorizontal: 16, marginBottom: 8, fontSize: 12 }}>
          True shuffle · round {round} · {Math.max(0, roundSize - controller.engine.position - 1)} of {roundSize} songs left before anything repeats
        </Text>
      )}

      <FlatList
        data={upcoming}
        keyExtractor={(x) => String(x.index)}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={<Text style={{ color: t.sub, textAlign: 'center', marginTop: 40 }}>Nothing queued after this song.</Text>}
        renderItem={({ item }) => {
          const track = byId[(item.tr as any).trackId];
          const nextRound = shuffle && item.index >= roundSize;
          return (
            <Pressable onPress={() => controller.skipTo(item.index)} android_ripple={{ color: '#ffffff14' }} style={styles.row}>
              <Artwork track={track} size={44} />
              <View style={{ flex: 1, marginLeft: 12, marginRight: 8 }}>
                <Text numberOfLines={1} style={{ color: t.text, fontWeight: '600' }}>
                  {item.tr.title}
                </Text>
                <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
                  {item.tr.artist}
                  {nextRound ? ' · next round' : ''}
                </Text>
              </View>
              <Pressable
                hitSlop={8}
                onPress={() => handleRemoveTrack(item.index)}
                style={{ padding: 6 }}
                accessibilityLabel="Remove from queue"
              >
                <Ionicons name="close" size={18} color={t.sub} />
              </Pressable>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 54 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 62 },
  nowPlayingCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  nowPlayingLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
});
