import React, { memo } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useActiveTrack } from 'react-native-track-player';
import type { Track } from '../types';
import Artwork from './Artwork';
import { useTheme } from '../theme';
import { formatTime } from '../utils/format';
import { openTrackMenu } from './TrackMenu';

export const ROW_HEIGHT = 64;

function TrackRow({ track, onPress, right, index }: { track: Track; onPress: () => void; right?: React.ReactNode; index?: number }) {
  const t = useTheme();
  const active = useActiveTrack() as any;
  const isCurrent = active?.trackId === track.id;
  return (
    <Pressable onPress={onPress} onLongPress={() => openTrackMenu(track)} android_ripple={{ color: '#ffffff14' }} style={[styles.row, { height: ROW_HEIGHT }]}>
      <Artwork track={track} size={46} radius={8} />
      <View style={styles.mid}>
        <Text numberOfLines={1} style={[styles.title, { color: isCurrent ? t.accent2 : t.text }]}>
          {track.title}
        </Text>
        <Text numberOfLines={1} style={[styles.sub, { color: t.sub }]}>
          {track.artist}
          {track.duration ? ` · ${formatTime(track.duration)}` : ''}
        </Text>
      </View>
      {right ?? (
        <Pressable hitSlop={10} onPress={() => openTrackMenu(track)} style={styles.more}>
          <Ionicons name="ellipsis-vertical" size={18} color={t.sub} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  mid: { flex: 1, marginLeft: 12, marginRight: 8 },
  title: { fontSize: 15, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
  more: { padding: 6 },
});

export default memo(TrackRow);
