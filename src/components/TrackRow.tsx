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

function TrackRow({
  track,
  onPress,
  onLongPress,
  right,
  index,
  selectable,
  selected,
}: {
  track: Track;
  onPress: () => void;
  onLongPress?: () => void;
  right?: React.ReactNode;
  index?: number;
  selectable?: boolean;
  selected?: boolean;
}) {
  const t = useTheme();
  const active = useActiveTrack() as any;
  const isCurrent = active?.trackId === track.id;
  const handleLongPress = onLongPress ?? (() => openTrackMenu(track));

  return (
    <Pressable
      onPress={onPress}
      onLongPress={handleLongPress}
      android_ripple={{ color: '#ffffff14' }}
      style={[styles.row, { height: ROW_HEIGHT }, selected ? { backgroundColor: t.accent + '22' } : null]}
    >
      {selectable && (
        <View style={{ marginRight: 10 }}>
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={selected ? t.accent2 : t.faint}
          />
        </View>
      )}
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
      {!selectable &&
        (right ?? (
          <Pressable hitSlop={10} onPress={() => openTrackMenu(track)} style={styles.more}>
            <Ionicons name="ellipsis-vertical" size={18} color={t.sub} />
          </Pressable>
        ))}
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
