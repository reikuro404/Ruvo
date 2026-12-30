import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TrackPlayer, { useActiveTrack, useIsPlaying, useProgress } from 'react-native-track-player';
import Artwork from './Artwork';
import JsSlider from './JsSlider';
import { effectiveDuration, PendingSeek, SEEK_HOLD_MS, seekSettled, shownPosition } from '../player/seek';
import { useTheme } from '../theme';
import { controller, currentTrackFromTP } from '../player/controller';
import { navigate } from '../navigation';

function MiniProgress({ trackDuration }: { trackDuration?: number }) {
  const t = useTheme();
  const { position, duration: playerDuration } = useProgress(500);
  const [pending, setPending] = useState<PendingSeek | null>(null);
  useEffect(() => {
    if (!pending) return;
    if (seekSettled(position, pending, Date.now())) {
      setPending(null);
      return;
    }
    const id = setTimeout(() => setPending(null), SEEK_HOLD_MS);
    return () => clearTimeout(id);
  }, [position, pending]);

  const duration = effectiveDuration(playerDuration, trackDuration);
  return (
    <JsSlider
      accessibilityLabel="Seek"
      style={styles.seek}
      touchHeight={16}
      trackAlign="bottom"
      trackHeight={2}
      activeTrackHeight={4}
      thumbSize={0}
      minimumValue={0}
      maximumValue={duration > 0 ? duration : 1}
      disabled={!(duration > 0)}
      value={Math.min(shownPosition(position, pending, Date.now()), duration > 0 ? duration : 0)}
      minimumTrackTintColor={t.accent2}
      maximumTrackTintColor={t.border}
      onSlidingComplete={(v) => {
        setPending({ target: v, at: Date.now() });
        TrackPlayer.seekTo(v).catch(() => setPending(null));
      }}
    />
  );
}

export default function MiniPlayer() {
  const t = useTheme();
  const active = useActiveTrack();
  const { playing } = useIsPlaying();
  if (!active) return null;
  const track = currentTrackFromTP(active);
  return (
    <Pressable onPress={() => navigate('NowPlaying')} style={[styles.wrap, { backgroundColor: t.card, borderColor: t.border }]}>
      <View style={styles.row}>
        <Artwork track={track} size={42} radius={8} uri={track ? undefined : (active.artwork as string) ?? null} />
        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text numberOfLines={1} style={{ color: t.text, fontWeight: '700', fontSize: 14 }}>
            {active.title}
          </Text>
          <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>
            {active.artist}
          </Text>
        </View>
        <Pressable hitSlop={10} onPress={() => controller.togglePlay()} style={styles.btn} accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={26} color={t.text} />
        </Pressable>
        <Pressable hitSlop={10} onPress={() => controller.next()} style={styles.btn} accessibilityLabel="Next">
          <Ionicons name="play-skip-forward" size={22} color={t.text} />
        </Pressable>
      </View>
      {/* thin progress line; the strip just above it is touchable: tap or drag to seek */}
      <MiniProgress trackDuration={track?.duration || (active.duration as number | undefined)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 8, marginBottom: 6, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 8 },
  btn: { padding: 8 },
  seek: { marginTop: -14 },
});
