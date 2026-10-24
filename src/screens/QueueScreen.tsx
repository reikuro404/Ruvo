import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TrackPlayer, { useActiveTrack, Event, useTrackPlayerEvents, Track as TPTrack } from 'react-native-track-player';
import Artwork from '../components/Artwork';
import { useTheme } from '../theme';
import { controller, usePlayerUi } from '../player/controller';
import { useLibrary } from '../store/library';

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

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={() => nav.goBack()}>
          <Ionicons name="chevron-down" size={28} color={t.text} />
        </Pressable>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', marginLeft: 12 }}>Up next</Text>
      </View>
      {shuffle && (
        <Text style={{ color: t.sub, marginHorizontal: 16, marginBottom: 8 }}>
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
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text numberOfLines={1} style={{ color: t.text, fontWeight: '600' }}>
                  {item.tr.title}
                </Text>
                <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
                  {item.tr.artist}
                  {nextRound ? ' · next round' : ''}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 54 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 60 },
});
