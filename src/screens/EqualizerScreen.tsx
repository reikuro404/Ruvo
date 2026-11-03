import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Switch, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '../components/JsSlider';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { useSettings } from '../store/settings';
import { getEqInfo, presetLevels, eqAvailable } from '../player/eq';
import { controller } from '../player/controller';
import { useLibrary } from '../store/library';
import { GradientButton } from '../components/UI';
import MiniPlayer from '../components/MiniPlayer';
import type { EqInfo } from '../../modules/ruvo-native';

function hz(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : `${n}`;
}

export default function EqualizerScreen() {
  const t = useTheme();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const s = useSettings();
  const [info, setInfo] = useState<EqInfo | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    getEqInfo()
      .then((i) => {
        setInfo(i);
        if (i?.supported && i.bands && s.eqLevels.length !== i.bands.length) s.set({ eqLevels: i.bands.map(() => 0) });
      })
      .catch((e) => setErr(String(e?.message ?? e)));
  }, []);

  const min = info?.minLevel ?? -1500;
  const max = info?.maxLevel ?? 1500;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={() => nav.goBack()}>
          <Ionicons name="chevron-back" size={26} color={t.text} />
        </Pressable>
        <Text style={{ color: t.text, fontSize: 20, fontWeight: '800', marginLeft: 10, flex: 1 }}>Equalizer</Text>
        <Switch value={s.eqEnabled} onValueChange={(v) => s.set({ eqEnabled: v })} trackColor={{ true: t.accent }} thumbColor="#fff" />
      </View>
      {!eqAvailable ? (
        <Text style={{ color: t.sub, margin: 20 }}>The equalizer is available on Android. iPhone's audio player does not allow apps to add an equalizer.</Text>
      ) : !info ? (
        <View style={{ alignItems: 'center', padding: 24, marginTop: 40 }}>
          <Ionicons name="musical-notes-outline" size={48} color={t.sub} />
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '700', marginTop: 14, textAlign: 'center' }}>
            {err || 'Start playing a song to activate the equalizer.'}
          </Text>
          <GradientButton
            small
            label="Shuffle all music"
            icon="shuffle"
            onPress={() => {
              const songs = useLibrary.getState().songs;
              if (songs.length) controller.playList(songs.map((x) => x.id), undefined, { label: 'All songs', shuffle: true });
            }}
            style={{ marginTop: 20 }}
          />
        </View>
      ) : !info.supported ? (
        <Text style={{ color: t.sub, margin: 20 }}>This phone does not offer an equalizer to apps.</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} style={{ opacity: s.eqEnabled ? 1 : 0.5 }}>
          <Text style={[styles.h, { color: t.text }]}>Presets</Text>
          <View style={styles.chips}>
            <Pressable onPress={() => s.set({ eqPreset: -1, eqLevels: (info.bands ?? []).map(() => 0) })} style={[styles.chip, { borderColor: s.eqPreset === -1 ? t.accent2 : t.border }]}>
              <Text style={{ color: s.eqPreset === -1 ? t.accent2 : t.text }}>Flat / custom</Text>
            </Pressable>
            {(info.presets ?? []).map((p, i) => (
              <Pressable
                key={p + i}
                onPress={async () => {
                  const lv = await presetLevels(i);
                  s.set({ eqPreset: i, eqLevels: lv, eqEnabled: true });
                }}
                style={[styles.chip, { borderColor: s.eqPreset === i ? t.accent2 : t.border }]}
              >
                <Text style={{ color: s.eqPreset === i ? t.accent2 : t.text }}>{p}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.h, { color: t.text, marginTop: 20 }]}>Bands</Text>
          {(info.bands ?? []).map((b, i) => (
            <View key={b.index} style={styles.band}>
              <Text style={{ color: t.sub, width: 52 }}>{hz(b.centerHz)}Hz</Text>
              <Slider
                style={{ flex: 1 }}
                minimumValue={min}
                maximumValue={max}
                step={50}
                value={s.eqLevels[i] ?? 0}
                minimumTrackTintColor={t.accent}
                maximumTrackTintColor={t.border}
                thumbTintColor={t.accent2}
                onSlidingComplete={(v) => {
                  const lv = (info.bands ?? []).map((_, j) => s.eqLevels[j] ?? 0);
                  lv[i] = Math.round(v);
                  s.set({ eqLevels: lv, eqPreset: -1, eqEnabled: true });
                }}
              />
              <Text style={{ color: t.sub, width: 48, textAlign: 'right' }}>{((s.eqLevels[i] ?? 0) / 100).toFixed(0)} dB</Text>
            </View>
          ))}

          <Text style={[styles.h, { color: t.text, marginTop: 20 }]}>Bass boost</Text>
          {info.bassSupported ? (
            <View style={styles.band}>
              <Ionicons name="volume-low" size={18} color={t.sub} />
              <Slider
                style={{ flex: 1, marginHorizontal: 8 }}
                minimumValue={0}
                maximumValue={1000}
                step={50}
                value={s.bassBoost}
                minimumTrackTintColor={t.accent}
                maximumTrackTintColor={t.border}
                thumbTintColor={t.accent2}
                onSlidingComplete={(v) => s.set({ bassBoost: Math.round(v), eqEnabled: true })}
              />
              <Text style={{ color: t.sub, width: 48, textAlign: 'right' }}>{Math.round(s.bassBoost / 10)}%</Text>
            </View>
          ) : (
            <Text style={{ color: t.sub }}>This phone does not offer bass boost to apps. Use the low bands above instead.</Text>
          )}
          <Text style={{ color: t.faint, marginTop: 24, fontSize: 12 }}>Uses Android's built-in audio effects, attached to Ruvo's player.</Text>
        </ScrollView>
      )}
      <MiniPlayer />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 56 },
  h: { fontSize: 16, fontWeight: '800', marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  band: { flexDirection: 'row', alignItems: 'center', height: 48 },
});
