import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, Dimensions, ScrollView, Modal, Platform, ActivityIndicator, PanResponder } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import JsSlider from '../components/JsSlider';
import { effectiveDuration, PendingSeek, SEEK_HOLD_MS, seekSettled, shownPosition } from '../player/seek';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TrackPlayer, { useActiveTrack, useIsPlaying, useProgress } from 'react-native-track-player';
import { getColors } from 'react-native-image-colors';
import Artwork, { useArtwork } from '../components/Artwork';
import { controller, currentTrackFromTP, usePlayerUi } from '../player/controller';
import { useLibrary } from '../store/library';
import { formatTime } from '../utils/format';
import { fetchLyrics, Lyrics } from '../lyrics/lrclib';
import { activeLine } from '../lyrics/lrc';
import { hasNonLatinLyrics, transliterateToEnglish } from '../lyrics/transliterate';
import { eqAvailable } from '../player/eq';
import { useTheme } from '../theme';

const W = Dimensions.get('window').width;

function darken(hex: string, f: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#1b1030';
  const n = parseInt(m[1], 16);
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

function usePalette(uri: string | null) {
  const [cols, setCols] = useState<[string, string]>(['#2a1650', '#0b2a3a']);
  useEffect(() => {
    let alive = true;
    if (!uri) {
      setCols(['#2a1650', '#0b2a3a']);
      return;
    }
    getColors(uri, { fallback: '#2a1650', cache: true, key: uri, quality: 'low' })
      .then((r: any) => {
        if (!alive) return;
        const a = r.platform === 'ios' ? r.primary : r.vibrant || r.dominant;
        const b = r.platform === 'ios' ? r.background : r.darkMuted || r.darkVibrant || r.dominant;
        setCols([darken(a, 0.8), darken(b, 0.55)]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [uri]);
  return cols;
}

function LyricsView({ lyrics, loading, error, onRetry }: { lyrics: Lyrics | null; loading: boolean; error: string; onRetry: () => void }) {
  const { position } = useProgress(250);
  const ref = useRef<ScrollView>(null);
  const [romanize, setRomanize] = useState(true);
  const lines = lyrics?.synced;
  const idx = lines ? activeLine(lines, position) : -1;

  const hasNonLatin = useMemo(() => {
    if (!lyrics) return false;
    if (lyrics.synced?.some((l) => hasNonLatinLyrics(l.text))) return true;
    return hasNonLatinLyrics(lyrics.plain ?? '');
  }, [lyrics]);

  useEffect(() => {
    if (idx >= 0) {
      ref.current?.scrollTo({ y: Math.max(0, idx * 52 - 140), animated: true });
    }
  }, [idx]);

  if (loading) return <ActivityIndicator color="#22D3EE" size="large" style={{ marginTop: 60 }} />;
  if (error || !lyrics) {
    return (
      <View style={{ alignItems: 'center', marginTop: 60 }}>
        <Text style={styles.lyricInfo}>{error || 'No lyrics found for this song.'}</Text>
        <Pressable onPress={onRetry} style={{ marginTop: 16, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20, backgroundColor: '#ffffff1a' }}>
          <Text style={{ color: '#22D3EE', fontWeight: '700' }}>Retry</Text>
        </Pressable>
      </View>
    );
  }
  if (lyrics.instrumental) return <Text style={styles.lyricInfo}>♪ Instrumental ♪</Text>;

  const showText = (s: string) => (hasNonLatin && romanize ? transliterateToEnglish(s) : s);

  return (
    <View style={{ flex: 1 }}>
      {hasNonLatin && (
        <View style={{ alignItems: 'center', marginBottom: 6 }}>
          <Pressable
            onPress={() => setRomanize((v) => !v)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: 16,
              backgroundColor: romanize ? '#22D3EE33' : '#ffffff1a',
              borderWidth: 1,
              borderColor: romanize ? '#22D3EE' : '#ffffff33',
            }}
          >
            <Ionicons name="language" size={14} color={romanize ? '#22D3EE' : '#fff'} />
            <Text style={{ color: romanize ? '#22D3EE' : '#fff', fontSize: 12, fontWeight: '700' }}>
              {romanize ? 'English Letters (ABC)' : 'Original Script'}
            </Text>
          </Pressable>
        </View>
      )}
      <ScrollView ref={ref} style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 32, paddingHorizontal: 16 }} showsVerticalScrollIndicator={false}>
        {lines
          ? lines.map((l, i) => (
              <Pressable key={i} onPress={() => TrackPlayer.seekTo(l.time)} style={{ paddingVertical: 8, paddingHorizontal: 8 }}>
                <Text
                  style={[
                    styles.lyric,
                    {
                      opacity: i === idx ? 1 : 0.42,
                      fontSize: i === idx ? 21 : 16,
                      color: i === idx ? '#22D3EE' : '#ffffff',
                      fontWeight: i === idx ? '800' : '600',
                    },
                  ]}
                >
                  {showText(l.text) || '♪'}
                </Text>
              </Pressable>
            ))
          : <Text style={[styles.lyric, { lineHeight: 32, fontSize: 16, opacity: 0.9, textAlign: 'center' }]}>{showText(lyrics.plain ?? '')}</Text>}
        <Text style={{ color: '#ffffff66', fontSize: 11, textAlign: 'center', marginTop: 30, marginBottom: 20 }}>
          {lyrics.source === 'local' ? 'Local synchronized lyrics (.lrc)' : 'Lyrics from lrclib.net'}
        </Text>
      </ScrollView>
    </View>
  );
}

function SleepSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const { sleepAt, sleepEndOfTrack } = usePlayerUi();
  const opts = [15, 30, 45, 60, 90];
  const Opt = ({ label, onPress, on }: any) => (
    <Pressable
      onPress={() => {
        onPress();
        onClose();
      }}
      style={[styles.sleepOpt, { borderColor: on ? t.accent2 : t.border }]}
    >
      <Text style={{ color: on ? t.accent2 : t.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: t.card }]}>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Sleep timer</Text>
        <Text style={{ color: t.sub, marginBottom: 12 }}>
          {sleepAt ? `Music stops in ${Math.max(1, Math.round((sleepAt - Date.now()) / 60000))} min` : sleepEndOfTrack ? 'Music stops when this song ends' : 'Music fades out and pauses.'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {opts.map((m) => (
            <Opt key={m} label={`${m} min`} onPress={() => controller.setSleep(m)} />
          ))}
          <Opt label="End of song" on={sleepEndOfTrack} onPress={() => controller.setSleep(null, true)} />
          {(sleepAt || sleepEndOfTrack) && <Opt label="Turn off" onPress={() => controller.setSleep(null)} />}
        </View>
      </View>
    </Modal>
  );
}

function SpeedSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const { playbackRate } = usePlayerUi();
  const rates = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: t.card }]}>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '800', marginBottom: 6 }}>Playback speed</Text>
        <Text style={{ color: t.sub, marginBottom: 14 }}>Speed up or slow down audio in real-time.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {rates.map((r) => {
            const on = playbackRate === r;
            return (
              <Pressable
                key={r}
                onPress={() => {
                  controller.setPlaybackRate(r);
                  onClose();
                }}
                style={[styles.sleepOpt, { borderColor: on ? t.accent2 : t.border, backgroundColor: on ? t.accent + '22' : 'transparent' }]}
              >
                <Text style={{ color: on ? t.accent2 : t.text, fontSize: 15, fontWeight: '700' }}>{r}x</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

function SeekSection({ trackDuration, activeUrl }: { trackDuration?: number; activeUrl?: string }) {
  const { position, duration: playerDuration } = useProgress(500);
  const [seeking, setSeeking] = useState<number | null>(null);
  const [pendingSeek, setPendingSeek] = useState<PendingSeek | null>(null);

  useEffect(() => {
    if (!pendingSeek) return;
    if (seekSettled(position, pendingSeek, Date.now())) {
      setPendingSeek(null);
      return;
    }
    const id = setTimeout(() => setPendingSeek(null), SEEK_HOLD_MS);
    return () => clearTimeout(id);
  }, [position, pendingSeek]);

  useEffect(() => {
    setPendingSeek(null);
    setSeeking(null);
  }, [activeUrl]);

  const duration = effectiveDuration(playerDuration, trackDuration);
  const shown = seeking ?? Math.min(shownPosition(position, pendingSeek, Date.now()), duration > 0 ? duration : Infinity);

  return (
    <>
      <JsSlider
        testID="seekbar"
        accessibilityLabel="Seek"
        style={{ marginTop: 4, marginHorizontal: -8 }}
        touchHeight={44}
        trackHeight={4}
        activeTrackHeight={6}
        thumbSize={16}
        minimumValue={0}
        maximumValue={duration > 0 ? duration : 1}
        disabled={!(duration > 0)}
        value={shown}
        minimumTrackTintColor="#ffffff"
        maximumTrackTintColor="#ffffff44"
        thumbTintColor="#ffffff"
        onValueChange={(v) => setSeeking(v)}
        onSlidingComplete={(v) => {
          setPendingSeek({ target: v, at: Date.now() });
          setSeeking(null);
          TrackPlayer.seekTo(v).catch(() => setPendingSeek(null));
        }}
      />
      <View style={styles.times}>
        <Text style={styles.time}>{formatTime(shown)}</Text>
        <Text style={styles.time}>-{formatTime(Math.max(0, duration - shown))}</Text>
      </View>
    </>
  );
}

export default function NowPlayingScreen() {
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const active = useActiveTrack();
  const track = currentTrackFromTP(active);
  const { playing } = useIsPlaying();
  const { shuffle, repeat, sleepAt, sleepEndOfTrack, contextLabel } = usePlayerUi();
  const fav = useLibrary((s) => (track ? s.favorites.includes(track.id) : false));
  const art = useArtwork(track);
  const [c1, c2] = usePalette(art);
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [lyLoading, setLyLoading] = useState(false);
  const [lyErr, setLyErr] = useState('');
  const [lyTick, setLyTick] = useState(0);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const { playbackRate } = usePlayerUi();

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => {
          return Math.abs(gesture.dy) > 20 || Math.abs(gesture.dx) > 30;
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 60 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
            nav.goBack();
          } else if (gesture.dx < -60) {
            controller.next();
          } else if (gesture.dx > 60) {
            controller.previous();
          }
        },
      }),
    [nav]
  );

  useEffect(() => {
    if (!showLyrics || !active) return;
    let alive = true;
    setLyLoading(true);
    setLyErr('');
    setLyrics(null);
    const target = track ?? {
      title: active.title ?? '',
      artist: active.artist ?? '',
      duration: (active.duration as number) ?? 0,
      uri: active.url ?? '',
    };
    fetchLyrics(target)
      .then((l) => alive && setLyrics(l))
      .catch((e) => alive && setLyErr('Could not load lyrics: ' + String(e?.message ?? e)))
      .finally(() => alive && setLyLoading(false));
    return () => {
      alive = false;
    };
  }, [showLyrics, track?.id, active?.url, lyTick]);

  if (!active) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0B0B12', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff' }}>Nothing playing</Text>
        <Pressable onPress={() => nav.goBack()} style={{ marginTop: 20 }}>
          <Text style={{ color: '#22D3EE' }}>Close</Text>
        </Pressable>
      </View>
    );
  }

  const artSize = Math.min(W - 64, 360);
  const repeatIcon = repeat === 'one' ? 'repeat-once' : 'repeat';
  return (
    <LinearGradient colors={[c1, c2, '#050508']} locations={[0, 0.55, 1]} style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 8 }}>
      <View style={styles.top}>
        <Pressable hitSlop={12} onPress={() => nav.goBack()} accessibilityLabel="Close player">
          <Ionicons name="chevron-down" size={30} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.topLabel}>PLAYING FROM</Text>
          <Text numberOfLines={1} style={styles.topTitle}>
            {contextLabel || 'Your library'}
          </Text>
        </View>
        <Pressable hitSlop={12} onPress={() => nav.navigate('Queue')} accessibilityLabel="Queue">
          <Ionicons name="list" size={26} color="#fff" />
        </Pressable>
      </View>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }} {...panResponder.panHandlers}>
        {showLyrics ? (
          <View style={{ flex: 1, width: '100%' }}>
            <LyricsView lyrics={lyrics} loading={lyLoading} error={lyErr} onRetry={() => setLyTick((n) => n + 1)} />
          </View>
        ) : (
          <View style={styles.artShadow}>
            <Artwork track={track} size={artSize} radius={20} uri={track ? undefined : ((active.artwork as string) ?? null)} />
          </View>
        )}
      </View>

      <View style={{ paddingHorizontal: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={styles.title}>
              {active.title}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {active.artist}
            </Text>
          </View>
          {track && (
            <Pressable hitSlop={10} onPress={() => useLibrary.getState().toggleFavorite(track.id)} accessibilityLabel="Favourite">
              <Ionicons name={fav ? 'heart' : 'heart-outline'} size={28} color={fav ? '#F43F5E' : '#fff'} />
            </Pressable>
          )}
        </View>

        <SeekSection trackDuration={track?.duration || (active.duration as number | undefined)} activeUrl={active.url} />

        <View style={styles.controls}>
          <Pressable hitSlop={10} onPress={() => controller.toggleShuffle()} accessibilityLabel="Shuffle">
            <Ionicons name="shuffle" size={26} color={shuffle ? '#22D3EE' : '#ffffffaa'} />
            {shuffle && <View style={styles.dot} />}
          </Pressable>
          <Pressable hitSlop={10} onPress={() => controller.previous()} accessibilityLabel="Previous">
            <Ionicons name="play-skip-back" size={34} color="#fff" />
          </Pressable>
          <Pressable onPress={() => controller.togglePlay()} style={styles.play} accessibilityLabel={playing ? 'Pause' : 'Play'}>
            <Ionicons name={playing ? 'pause' : 'play'} size={36} color="#111" style={{ marginLeft: playing ? 0 : 4 }} />
          </Pressable>
          <Pressable hitSlop={10} onPress={() => controller.next()} accessibilityLabel="Next">
            <Ionicons name="play-skip-forward" size={34} color="#fff" />
          </Pressable>
          <Pressable hitSlop={10} onPress={() => controller.cycleRepeat()} accessibilityLabel="Repeat">
            <MaterialCommunityIcons name={repeatIcon as any} size={26} color={repeat === 'off' ? '#ffffffaa' : '#22D3EE'} />
            {repeat !== 'off' && <View style={styles.dot} />}
          </Pressable>
        </View>

        <View style={styles.extras}>
          <Pressable hitSlop={10} onPress={() => setShowLyrics((v) => !v)} style={styles.extra}>
            <MaterialCommunityIcons name="microphone-variant" size={22} color={showLyrics ? '#22D3EE' : '#fff'} />
            <Text style={[styles.extraText, showLyrics && { color: '#22D3EE' }]}>Lyrics</Text>
          </Pressable>
          <Pressable hitSlop={10} onPress={() => setSleepOpen(true)} style={styles.extra}>
            <Ionicons name="moon" size={21} color={sleepAt || sleepEndOfTrack ? '#22D3EE' : '#fff'} />
            <Text style={[styles.extraText, (!!sleepAt || sleepEndOfTrack) ? { color: '#22D3EE' } : null]}>
              {sleepAt ? `${Math.max(1, Math.round((sleepAt - Date.now()) / 60000))}m` : 'Sleep'}
            </Text>
          </Pressable>
          {eqAvailable && (
            <Pressable hitSlop={10} onPress={() => nav.navigate('Equalizer')} style={styles.extra}>
              <Ionicons name="options" size={22} color="#fff" />
              <Text style={styles.extraText}>EQ</Text>
            </Pressable>
          )}
          <Pressable hitSlop={10} onPress={() => setSpeedOpen(true)} style={styles.extra}>
            <Ionicons name="speedometer-outline" size={21} color={playbackRate !== 1.0 ? '#22D3EE' : '#fff'} />
            <Text style={[styles.extraText, playbackRate !== 1.0 && { color: '#22D3EE' }]}>
              {playbackRate === 1.0 ? 'Speed' : `${playbackRate}x`}
            </Text>
          </Pressable>
          <Pressable hitSlop={10} onPress={() => nav.navigate('Queue')} style={styles.extra}>
            <MaterialCommunityIcons name="playlist-music" size={22} color="#fff" />
            <Text style={styles.extraText}>Queue</Text>
          </Pressable>
        </View>
      </View>
      <SleepSheet visible={sleepOpen} onClose={() => setSleepOpen(false)} />
      <SpeedSheet visible={speedOpen} onClose={() => setSpeedOpen(false)} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 8 },
  topLabel: { color: '#ffffffaa', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  topTitle: { color: '#fff', fontWeight: '700', fontSize: 13, marginTop: 2, maxWidth: 220 },
  artShadow: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 18, borderRadius: 20 },
  title: { color: '#fff', fontSize: 23, fontWeight: '800' },
  artist: { color: '#ffffffbb', fontSize: 16, marginTop: 4 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -2 },
  time: { color: '#ffffffaa', fontSize: 12, fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingHorizontal: 4 },
  play: { width: 74, height: 74, borderRadius: 37, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#22D3EE', alignSelf: 'center', marginTop: 3 },
  extras: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 22 },
  extra: { alignItems: 'center', minWidth: 56 },
  extraText: { color: '#fff', fontSize: 11, marginTop: 4, fontWeight: '600' },
  lyric: { color: '#fff', fontWeight: '800', textAlign: 'center', textAlignVertical: 'center' },
  lyricInfo: { color: '#ffffffaa', textAlign: 'center', marginTop: 60, fontSize: 15 },
  sheet: { padding: 20, paddingBottom: 36, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sleepOpt: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
});
