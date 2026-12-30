import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Slider from '../components/JsSlider';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import Constants from 'expo-constants';
import { prompt } from '../components/Prompt';
import { openTermsViewer, startTutorial } from '../components/OnboardingHost';
import { importPlaylistM3U } from '../library/m3u';
import { RuvoNative } from '../../modules/ruvo-native';
import { Screen, Title, Chips } from '../components/UI';
import { useTheme } from '../theme';
import { useSettings, DownloadMode, ThemeName } from '../store/settings';
import { useLibrary } from '../store/library';
import { scanLibrary, IOS_MUSIC_DIR } from '../library/scanner';
import { serverHealth } from '../download/server';
import { navigate } from '../navigation';
import { eqAvailable } from '../player/eq';
import { applyProgressInterval } from '../player/service';

function Row({ icon, title, sub, onPress, right }: { icon: any; title: string; sub?: string; onPress?: () => void; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} android_ripple={{ color: '#ffffff14' }} style={styles.row}>
      <Ionicons name={icon} size={21} color={t.accent2} style={{ width: 30 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={t.faint} /> : null)}
    </Pressable>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: 18 }}>
      <Text style={{ color: t.sub, fontWeight: '800', fontSize: 12, letterSpacing: 1, marginHorizontal: 20, marginBottom: 6 }}>{title.toUpperCase()}</Text>
      <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }]}>{children}</View>
    </View>
  );
}

export default function SettingsScreen() {
  const t = useTheme();
  const s = useSettings();
  const count = useLibrary((x) => x.tracks.length);
  const scanning = useLibrary((x) => x.scanning);
  const [url, setUrl] = useState(s.serverUrl);
  const [token, setToken] = useState(s.serverToken);
  const [health, setHealth] = useState('');

  const rescan = async () => {
    try {
      const n = await scanLibrary();
      Alert.alert('Library updated', `${n} songs found.`);
    } catch (e: any) {
      Alert.alert('Could not scan', String(e?.message ?? e));
    }
  };

  const importFiles = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    await FileSystem.makeDirectoryAsync(IOS_MUSIC_DIR, { intermediates: true }).catch(() => {});
    for (const a of r.assets) await FileSystem.copyAsync({ from: a.uri, to: IOS_MUSIC_DIR + a.name });
    await rescan();
  };

  const extractVideoAudio = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true });
      if (r.canceled || !r.assets?.length) return;
      const asset = r.assets[0];
      const base = asset.name ? asset.name.replace(/\.[^.]+$/, '') : 'Extracted Video';
      const name = `${base}.m4a`;
      if (Platform.OS === 'android' && RuvoNative?.saveToMusic) {
        await RuvoNative.saveToMusic(asset.uri, name, 'audio/mp4', base, 'Video Audio', 'Extracted Videos');
      } else {
        await FileSystem.makeDirectoryAsync(IOS_MUSIC_DIR, { intermediates: true }).catch(() => {});
        await FileSystem.copyAsync({ from: asset.uri, to: IOS_MUSIC_DIR + name });
      }
      await rescan();
      Alert.alert('Video Extracted', `Audio from "${asset.name}" has been added to your library.`);
    } catch (e: any) {
      Alert.alert('Extraction error', String(e?.message ?? e));
    }
  };

  const addExcludedFolder = () => {
    prompt(
      'Exclude Folder',
      '',
      (folder) => {
        const trimmed = folder.trim();
        if (!trimmed) return;
        const current = s.excludedFolders ?? [];
        if (!current.includes(trimmed)) {
          s.set({ excludedFolders: [...current, trimmed] });
          rescan();
        }
      },
      'Exclude'
    );
  };

  const removeExcludedFolder = (folder: string) => {
    const current = s.excludedFolders ?? [];
    s.set({ excludedFolders: current.filter((f) => f !== folder) });
    rescan();
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Title>Settings</Title>

        <Card title="Library">
          <Row icon="refresh" title={scanning ? 'Scanning…' : 'Rescan music'} sub={`${count} songs in your library`} onPress={rescan} />
          <Row icon="film-outline" title="Extract audio from video" sub="Pick any video file on your phone to add its audio to music" onPress={extractVideoAudio} />
          {Platform.OS === 'ios' && <Row icon="document-attach-outline" title="Import songs from Files" sub="Or drop music into Files › On My iPhone › Ruvo" onPress={importFiles} />}
          <Row icon="folder-open-outline" title="Import M3U / M3U8 Playlist" sub="Load a playlist file from storage" onPress={importPlaylistM3U} />

          <View style={styles.inner}>
            <Text style={{ color: t.text, fontWeight: '600' }}>Skip clips shorter than {s.minDurationSec}s</Text>
            <Text style={{ color: t.sub, fontSize: 12 }}>Hides ringtones and voice notes. Rescan after changing.</Text>
            <Slider minimumValue={0} maximumValue={120} step={5} value={s.minDurationSec} onSlidingComplete={(v) => s.set({ minDurationSec: v })} minimumTrackTintColor={t.accent} maximumTrackTintColor={t.border} thumbTintColor={t.accent2} />
          </View>

          <View style={[styles.inner, { borderTopWidth: 1, borderTopColor: t.border }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontWeight: '600' }}>Excluded folders</Text>
                <Text style={{ color: t.sub, fontSize: 12 }}>Tap a chip to restore, or add new folders to ignore.</Text>
              </View>
              <Pressable hitSlop={6} onPress={addExcludedFolder} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: t.accent2 }}>
                <Text style={{ color: t.accent2, fontWeight: '700', fontSize: 12 }}>+ Add</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {(s.excludedFolders ?? []).map((f) => (
                <Pressable key={f} onPress={() => removeExcludedFolder(f)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <Text style={{ color: t.text, fontSize: 12, marginRight: 4 }}>{f}</Text>
                  <Ionicons name="close-circle" size={14} color={t.danger} />
                </Pressable>
              ))}
            </View>
          </View>
        </Card>

        <Card title="Playback">
          <View style={styles.inner}>
            <Text style={{ color: t.text, fontWeight: '600' }}>{s.crossfadeSec === 0 ? 'Crossfade off (gapless)' : `Crossfade ${s.crossfadeSec}s`}</Text>
            <Text style={{ color: t.sub, fontSize: 12 }}>Fades a song out and the next one in. Off = gapless playback.</Text>
            <Slider
              minimumValue={0}
              maximumValue={12}
              step={1}
              value={s.crossfadeSec}
              onSlidingComplete={(v) => {
                s.set({ crossfadeSec: v });
                applyProgressInterval();
              }}
              minimumTrackTintColor={t.accent}
              maximumTrackTintColor={t.border}
              thumbTintColor={t.accent2}
            />
          </View>
          {eqAvailable && <Row icon="options-outline" title="Equalizer & bass boost" sub={s.eqEnabled ? 'On' : 'Off'} onPress={() => navigate('Equalizer')} />}
        </Card>

        <Card title="Look">
          <View style={styles.inner}>
            <Chips<ThemeName> items={[{ key: 'dark', label: 'Dark' }, { key: 'amoled', label: 'AMOLED black' }]} value={s.theme} onChange={(v) => s.set({ theme: v })} />
          </View>
        </Card>

        <Card title="Downloads">
          <View style={styles.inner}>
            <Chips<DownloadMode>
              items={[
                { key: 'auto', label: 'Phone, server backup' },
                { key: 'device', label: 'Phone only' },
                { key: 'server', label: 'My server (MP3)' },
              ]}
              value={s.downloadMode}
              onChange={(v) => s.set({ downloadMode: v })}
            />
            <Text style={{ color: t.sub, fontSize: 12, marginTop: 8, lineHeight: 17 }}>
              Phone: downloads M4A audio directly, no setup. Server: your own Ruvo download server (in the source zip) makes 192 kbps MP3s. Example URL: http://192.168.1.10:8787
            </Text>
            <TextInput
              value={url}
              onChangeText={setUrl}
              onEndEditing={() => s.set({ serverUrl: url.trim() })}
              placeholder="Server URL"
              placeholderTextColor={t.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            />
            <TextInput
              value={token}
              onChangeText={setToken}
              onEndEditing={() => s.set({ serverToken: token.trim() })}
              placeholder="Server token (optional)"
              placeholderTextColor={t.faint}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            />
            <Pressable
              onPress={async () => {
                s.set({ serverUrl: url.trim(), serverToken: token.trim() });
                setHealth('Checking…');
                try {
                  setHealth(await serverHealth());
                } catch (e: any) {
                  setHealth('Not reachable: ' + String(e?.message ?? e));
                }
              }}
              style={[styles.test, { borderColor: t.accent2 }]}
            >
              <Text style={{ color: t.accent2, fontWeight: '700' }}>Test server</Text>
            </Pressable>
            {!!health && <Text style={{ color: health.startsWith('OK') ? '#22C55E' : t.sub, marginTop: 8 }}>{health}</Text>}
          </View>
        </Card>

        <Card title="About">
          <Row icon="walk-outline" title="Replay Tutorial" sub="Interactive walkthrough of Ruvo features" onPress={startTutorial} />
          <Row icon="shield-checkmark-outline" title="Terms & Privacy" sub="Usage terms, zero-tracking policy & disclaimer" onPress={openTermsViewer} />
          <Row
            icon="code-slash-outline"
            title="Made By Reikuro404"
            sub="github.com/reikuro404 · Tap to visit profile"
            onPress={() => {
              Linking.openURL('https://github.com/reikuro404').catch(() => {});
            }}
          />
          <Row icon="information-circle-outline" title={`Ruvo ${Constants.expoConfig?.version ?? ''}`} sub="Personal music player · lyrics by lrclib.net" />
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  inner: { paddingHorizontal: 16, paddingVertical: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginTop: 10, fontSize: 15 },
  test: { borderWidth: 1, borderRadius: 999, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 8, marginTop: 12 },
});
