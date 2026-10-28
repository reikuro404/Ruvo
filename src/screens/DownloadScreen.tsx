import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet, ActivityIndicator, Keyboard } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Title, SearchBox, Empty } from '../components/UI';
import { useTheme } from '../theme';
import { enqueue, search, useDownloads, clearFinished, Job } from '../download/manager';
import type { SearchResult } from '../download/youtube';
import { formatTime } from '../utils/format';
import { useSettings } from '../store/settings';
import { controller } from '../player/controller';
import { useLibrary } from '../store/library';

const STATUS: Record<string, string> = {
  queued: 'Waiting…',
  finding: 'Finding audio…',
  downloading: 'Downloading',
  converting: 'Server is converting to MP3…',
  tagging: 'Adding title & cover…',
  saving: 'Saving to library…',
  done: 'In your library',
  error: 'Failed',
};

function JobRow({ job }: { job: Job }) {
  const t = useTheme();
  const track = useLibrary((s) => (job.trackId ? s.byId[job.trackId] : undefined));
  const color = job.status === 'error' ? t.danger : job.status === 'done' ? '#22C55E' : t.accent2;
  return (
    <Pressable
      disabled={!track}
      onPress={() => track && controller.playList([track.id], 0, { label: 'Downloads' })}
      style={[styles.job, { backgroundColor: t.card, borderColor: t.border }]}
    >
      <Image source={{ uri: job.thumb }} style={styles.jobThumb} contentFit="cover" />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text numberOfLines={1} style={{ color: t.text, fontWeight: '700' }}>
          {job.title}
        </Text>
        <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12 }}>
          {job.artist}
        </Text>
        <Text numberOfLines={job.status === 'error' ? 8 : 1} style={{ color, fontSize: 12, marginTop: 3 }}>
          {STATUS[job.status]}
          {job.status === 'downloading' ? ` ${Math.round(job.progress * 100)}%` : ''}
          {job.status === 'done' && job.via ? (job.via === 'server' ? ' • MP3 via your server' : ' • M4A, downloaded on phone') : ''}
          {job.error ? `: ${job.error}` : ''}
        </Text>
        {job.status === 'downloading' && (
          <View style={[styles.bar, { backgroundColor: t.border }]}>
            <View style={{ width: `${Math.round(job.progress * 100)}%`, height: 3, backgroundColor: t.accent2, borderRadius: 2 }} />
          </View>
        )}
      </View>
      {job.status === 'done' && <Ionicons name="play-circle" size={30} color={t.accent2} />}
      {job.status === 'error' && (
        <Pressable hitSlop={8} onPress={() => enqueue({ id: job.ytId, title: `${job.artist} - ${job.title}`, channel: job.artist, duration: 0, durationText: '', thumbnail: job.thumb })}>
          <Ionicons name="refresh" size={24} color={t.text} />
        </Pressable>
      )}
    </Pressable>
  );
}

export default function DownloadScreen() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [via, setVia] = useState<'device' | 'server' | ''>('');
  const reqIdRef = useRef(0);
  const jobs = useDownloads((s) => s.jobs);
  const mode = useSettings((s) => s.downloadMode);

  // Live debounced search as user types
  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setErr('');
      setBusy(false);
      return;
    }

    if (trimmed.length < 2) {
      return;
    }

    const currentReq = ++reqIdRef.current;
    setBusy(true);
    setErr('');

    const timer = setTimeout(async () => {
      try {
        const r = await search(trimmed);
        if (reqIdRef.current === currentReq) {
          setResults(r.results);
          setVia(r.via);
          if (!r.results.length) setErr('No results. Try different words.');
        }
      } catch (e: any) {
        if (reqIdRef.current === currentReq) {
          setErr(String(e?.message ?? e).slice(0, 220));
          setResults([]);
        }
      } finally {
        if (reqIdRef.current === currentReq) {
          setBusy(false);
        }
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [q]);

  const runImmediate = async () => {
    const trimmed = q.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    const currentReq = ++reqIdRef.current;
    setBusy(true);
    setErr('');
    try {
      const r = await search(trimmed);
      if (reqIdRef.current === currentReq) {
        setResults(r.results);
        setVia(r.via);
        if (!r.results.length) setErr('No results. Try different words.');
      }
    } catch (e: any) {
      if (reqIdRef.current === currentReq) {
        setErr(String(e?.message ?? e).slice(0, 220));
        setResults([]);
      }
    } finally {
      if (reqIdRef.current === currentReq) {
        setBusy(false);
      }
    }
  };

  const active = jobs.filter((j) => j.status !== 'done' && j.status !== 'error').length;

  return (
    <Screen>
      <Title>Download</Title>
      <SearchBox value={q} onChangeText={setQ} placeholder="Live search: song or artist…" onSubmit={runImmediate} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 18, marginTop: 8 }}>
        <Text style={{ color: t.faint, fontSize: 12, flex: 1 }}>
          {mode === 'server' ? 'Using download server (MP3)' : mode === 'auto' ? 'Phone M4A (server backup)' : 'Direct phone download (M4A)'}
        </Text>
        {busy && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <ActivityIndicator size="small" color={t.accent2} />
            <Text style={{ color: t.accent2, fontSize: 11, fontWeight: '600' }}>Live searching…</Text>
          </View>
        )}
      </View>
      <FlatList
        data={results}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 30 }}
        ListHeaderComponent={
          <View>
            {jobs.length > 0 && (
              <View style={{ marginTop: 14 }}>
                <View style={styles.jobsHead}>
                  <Text style={{ color: t.text, fontWeight: '800', fontSize: 17 }}>Downloads {active > 0 ? `(${active} running)` : ''}</Text>
                  <Pressable hitSlop={8} onPress={clearFinished}>
                    <Text style={{ color: t.accent2, fontWeight: '600' }}>Clear done</Text>
                  </Pressable>
                </View>
                {jobs.slice(0, 8).map((j) => (
                  <JobRow key={j.ytId} job={j} />
                ))}
              </View>
            )}
            {busy && results.length === 0 && <ActivityIndicator color={t.accent2} style={{ marginTop: 28 }} />}
            {!!err && <Text style={{ color: t.danger, margin: 18 }}>{err}</Text>}
            {results.length > 0 && (
              <Text style={{ color: t.sub, marginHorizontal: 16, marginTop: 16, marginBottom: 6, fontWeight: '700' }}>
                Results {via === 'server' ? '(from your server)' : ''}
              </Text>
            )}
          </View>
        }
        ListEmptyComponent={
          !busy && !err && jobs.length === 0 ? (
            <Empty icon="cloud-download-outline" title="Live Song Search" body="Start typing any song or artist. Results appear automatically as you type." />
          ) : null
        }
        renderItem={({ item }) => {
          const job = jobs.find((j) => j.ytId === item.id);
          const state = job?.status;
          return (
            <View style={styles.result}>
              <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" />
              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <Text numberOfLines={2} style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>
                  {item.title}
                </Text>
                <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, marginTop: 3 }}>
                  {item.channel} • {item.durationText || formatTime(item.duration)}
                </Text>
              </View>
              <Pressable
                hitSlop={8}
                disabled={!!state && state !== 'error'}
                onPress={() => enqueue(item)}
                style={[styles.dlBtn, { backgroundColor: state === 'done' ? '#22C55E22' : t.accent + '33' }]}
                accessibilityLabel="Download"
              >
                {state && state !== 'error' && state !== 'done' ? (
                  <ActivityIndicator size="small" color={t.accent2} />
                ) : (
                  <Ionicons name={state === 'done' ? 'checkmark' : 'download-outline'} size={22} color={state === 'done' ? '#22C55E' : t.accent2} />
                )}
              </Pressable>
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  result: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  thumb: { width: 96, height: 54, borderRadius: 8, backgroundColor: '#222' },
  dlBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  jobsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  job: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 8, padding: 8, borderRadius: 14, borderWidth: 1 },
  jobThumb: { width: 54, height: 54, borderRadius: 8, backgroundColor: '#222' },
  bar: { height: 3, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
});
