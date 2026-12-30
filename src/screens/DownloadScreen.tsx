import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet, ActivityIndicator, Keyboard, Modal, ScrollView } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useIsPlaying } from 'react-native-track-player';
import { Screen, Title, SearchBox, Empty, GradientButton } from '../components/UI';
import { prompt } from '../components/Prompt';
import { useTheme } from '../theme';
import {
  enqueue,
  enqueueMany,
  fetchPlaylistDetails,
  findMatchingLibraryTrack,
  resolvePreviewStream,
  search,
  searchArtist,
  useDownloads,
  clearFinished,
  Job,
} from '../download/manager';
import type { SearchResult } from '../download/youtube';
import { cleanYouTubeTitle, formatTime } from '../utils/format';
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
      <Image source={{ uri: job.thumb }} style={styles.jobThumb} contentFit="cover" cachePolicy="memory-disk" />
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
        <Pressable hitSlop={8} onPress={() => enqueue({ id: job.ytId, title: `${job.artist} - ${job.title}`, channel: job.artist, duration: 0, durationText: '', thumbnail: job.thumb }, job.targetPlaylistId)}>
          <Ionicons name="refresh" size={24} color={t.text} />
        </Pressable>
      )}
    </Pressable>
  );
}

export default function DownloadScreen() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [searchKind, setSearchKind] = useState<'songs' | 'artist'>('songs');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [playlistInfo, setPlaylistInfo] = useState<{ title: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [via, setVia] = useState<'device' | 'server' | ''>('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [playlistModal, setPlaylistModal] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const reqIdRef = useRef(0);
  const jobs = useDownloads((s) => s.jobs);
  const mode = useSettings((s) => s.downloadMode);
  const songs = useLibrary((s) => s.songs);
  const playlists = useLibrary((s) => s.playlists);
  const { playing } = useIsPlaying();

  // Map search result IDs to matching local library track IDs
  const libraryMatchIds = useMemo(() => {
    const map = new Set<string>();
    for (const r of results) {
      if (findMatchingLibraryTrack(r, songs)) map.add(r.id);
    }
    return map;
  }, [results, songs]);

  const runSearchQuery = async (trimmed: string, kind: 'songs' | 'artist') => {
    const plMatch = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/i);
    if (plMatch) {
      const plId = plMatch[1];
      const currentReq = ++reqIdRef.current;
      setBusy(true);
      setErr('');
      try {
        const pl = await fetchPlaylistDetails(plId);
        if (reqIdRef.current === currentReq) {
          setPlaylistInfo({ title: pl.title, count: pl.videos.length });
          setResults(pl.videos);
          setSelected(new Set());
        }
      } catch (e: any) {
        if (reqIdRef.current === currentReq) {
          setErr('Could not load playlist: ' + String(e?.message ?? e).slice(0, 100));
        }
      } finally {
        if (reqIdRef.current === currentReq) setBusy(false);
      }
      return;
    }

    const ytMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|(?:embed|v)\/))([a-zA-Z0-9_-]{11})/i);
    if (ytMatch) {
      const vidId = ytMatch[1];
      enqueue({
        id: vidId,
        title: 'Downloading YouTube Audio',
        channel: 'YouTube',
        duration: 0,
        durationText: '',
        thumbnail: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
      });
      setQ('');
      setResults([]);
      setPlaylistInfo(null);
      setSelected(new Set());
      return;
    }

    const currentReq = ++reqIdRef.current;
    setBusy(true);
    setErr('');
    setPlaylistInfo(null);
    try {
      const r = kind === 'artist' ? await searchArtist(trimmed) : await search(trimmed);
      if (reqIdRef.current === currentReq) {
        setResults(r.results);
        setVia(r.via);
        setSelected(new Set());
        if (!r.results.length) setErr('No results found. Try different keywords.');
      }
    } catch (e: any) {
      if (reqIdRef.current === currentReq) {
        setErr(String(e?.message ?? e).slice(0, 180));
        setResults([]);
      }
    } finally {
      if (reqIdRef.current === currentReq) setBusy(false);
    }
  };

  // Live debounced search as user types or switches mode
  useEffect(() => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setPlaylistInfo(null);
      setErr('');
      setBusy(false);
      setSelected(new Set());
      return;
    }
    if (/[?&]list=/.test(trimmed) || /(?:youtu\.be\/|youtube\.com\/(?:watch|embed|v))/.test(trimmed)) {
      runSearchQuery(trimmed, searchKind);
      return;
    }
    if (trimmed.length < 2) return;

    const timer = setTimeout(() => {
      runSearchQuery(trimmed, searchKind);
    }, 500);
    return () => clearTimeout(timer);
  }, [q, searchKind]);

  const runImmediate = () => {
    const trimmed = q.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    runSearchQuery(trimmed, searchKind);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedResults = useMemo(() => results.filter((r) => selected.has(r.id)), [results, selected]);

  const selectMissing = () => {
    setSelected(new Set(results.filter((r) => !libraryMatchIds.has(r.id)).map((r) => r.id)));
  };

  const handlePreview = async (item: SearchResult) => {
    if (previewId === item.id) {
      await controller.togglePlay();
      return;
    }
    setPreviewLoadingId(item.id);
    try {
      const stream = await resolvePreviewStream(item.id);
      const { title, artist } = cleanYouTubeTitle(item.title, item.channel);
      setPreviewId(item.id);
      await controller.playPreview({
        title,
        artist,
        url: stream.url,
        artwork: item.thumbnail,
        duration: item.duration,
        headers: stream.headers,
      });
    } catch (e: any) {
      setErr('Preview unavailable: ' + String(e?.message ?? e).slice(0, 120));
    } finally {
      setPreviewLoadingId((cur) => (cur === item.id ? null : cur));
    }
  };

  const downloadToPlaylist = (playlistId: string) => {
    const list = selectedResults.length ? selectedResults : results;
    enqueueMany(list, playlistId);
    setPlaylistModal(false);
    setSelected(new Set());
  };

  const active = jobs.filter((j) => j.status !== 'done' && j.status !== 'error').length;

  return (
    <Screen>
      <Title>Download</Title>
      <SearchBox
        value={q}
        onChangeText={setQ}
        placeholder={searchKind === 'artist' ? 'Type artist name for full catalog…' : 'Live search: song, artist, or YouTube URL…'}
        onSubmit={runImmediate}
      />

      <View style={styles.modeRow}>
        <Pressable
          onPress={() => setSearchKind('songs')}
          style={[styles.modePill, { backgroundColor: searchKind === 'songs' ? t.accent + '33' : t.card, borderColor: searchKind === 'songs' ? t.accent2 : t.border }]}
        >
          <Ionicons name="musical-note" size={14} color={searchKind === 'songs' ? t.accent2 : t.sub} />
          <Text style={{ color: searchKind === 'songs' ? t.accent2 : t.sub, fontWeight: '700', fontSize: 12, marginLeft: 5 }}>Songs</Text>
        </Pressable>
        <Pressable
          onPress={() => setSearchKind('artist')}
          style={[styles.modePill, { backgroundColor: searchKind === 'artist' ? t.accent + '33' : t.card, borderColor: searchKind === 'artist' ? t.accent2 : t.border }]}
        >
          <Ionicons name="person" size={14} color={searchKind === 'artist' ? t.accent2 : t.sub} />
          <Text style={{ color: searchKind === 'artist' ? t.accent2 : t.sub, fontWeight: '700', fontSize: 12, marginLeft: 5 }}>Artist Catalog</Text>
        </Pressable>
        <Text style={{ color: t.faint, fontSize: 11, marginLeft: 'auto' }}>
          {mode === 'server' ? 'Server MP3' : mode === 'auto' ? 'Phone + Server' : 'Phone M4A'}
        </Text>
      </View>

      {busy && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 18, marginTop: 6 }}>
          <ActivityIndicator size="small" color={t.accent2} />
          <Text style={{ color: t.accent2, fontSize: 11, fontWeight: '600' }}>
            {searchKind === 'artist' ? 'Loading artist catalog…' : 'Live searching…'}
          </Text>
        </View>
      )}

      <FlatList
        data={results}
        keyExtractor={(r) => r.id}
        extraData={{ selected, previewId, previewLoadingId, playing, jobs, libraryMatchIds }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: selected.size > 0 ? 110 : 30 }}
        ListHeaderComponent={
          <View>
            {jobs.length > 0 && (
              <View style={{ marginTop: 14 }}>
                <View style={styles.jobsHead}>
                  <Text style={{ color: t.text, fontWeight: '800', fontSize: 17 }}>
                    Downloads {active > 0 ? `(${active} running)` : ''}
                  </Text>
                  <Pressable hitSlop={8} onPress={clearFinished}>
                    <Text style={{ color: t.accent2, fontWeight: '600' }}>Clear done</Text>
                  </Pressable>
                </View>
                {jobs.slice(0, 20).map((j) => (
                  <JobRow key={j.ytId} job={j} />
                ))}
              </View>
            )}
            {busy && results.length === 0 && <ActivityIndicator color={t.accent2} style={{ marginTop: 28 }} />}
            {!!err && <Text style={{ color: t.danger, margin: 18 }}>{err}</Text>}
            {playlistInfo && results.length > 0 && (
              <View style={[styles.playlistCard, { backgroundColor: t.card, borderColor: t.border }]}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={{ color: t.accent2, fontWeight: '800', fontSize: 11, letterSpacing: 1 }}>PLAYLIST DETECTED</Text>
                  <Text numberOfLines={1} style={{ color: t.text, fontWeight: '700', fontSize: 16, marginTop: 2 }}>
                    {playlistInfo.title}
                  </Text>
                  <Text style={{ color: t.sub, fontSize: 12, marginTop: 1 }}>{playlistInfo.count} songs available</Text>
                </View>
                <GradientButton small label="Download All" icon="cloud-download" onPress={() => enqueueMany(results)} />
              </View>
            )}
            {results.length > 0 && (
              <View style={styles.resultsHead}>
                <Text style={{ color: t.sub, fontWeight: '700', fontSize: 13 }}>
                  {playlistInfo
                    ? 'Playlist Tracks'
                    : searchKind === 'artist'
                      ? `Catalog (${results.length} · ${libraryMatchIds.size} in library)`
                      : `Results ${via === 'server' ? '(server)' : ''} · Tap to preview`}
                </Text>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  {searchKind === 'artist' && libraryMatchIds.size < results.length && (
                    <Pressable hitSlop={6} onPress={selectMissing}>
                      <Text style={{ color: t.accent2, fontWeight: '700', fontSize: 12 }}>Select missing</Text>
                    </Pressable>
                  )}
                  <Pressable
                    hitSlop={6}
                    onPress={() =>
                      selected.size === results.length ? setSelected(new Set()) : setSelected(new Set(results.map((r) => r.id)))
                    }
                  >
                    <Text style={{ color: t.accent2, fontWeight: '700', fontSize: 12 }}>
                      {selected.size === results.length ? 'Deselect all' : 'Select all'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !busy && !err && jobs.length === 0 ? (
            <Empty
              icon="cloud-download-outline"
              title={searchKind === 'artist' ? 'Artist Catalog Search' : 'Live Song Search'}
              body={
                searchKind === 'artist'
                  ? 'Type any artist name to browse their catalog, see which songs are already in your library, preview live, and batch download.'
                  : 'Type a song, artist, or paste a YouTube link. Tap any song to live preview online, or select multiple to download or add to a playlist.'
              }
            />
          ) : null
        }
        renderItem={({ item }) => {
          const job = jobs.find((j) => j.ytId === item.id);
          const state = job?.status;
          const isSel = selected.has(item.id);
          const inLib = libraryMatchIds.has(item.id);
          const isPreviewing = previewId === item.id;
          const isLoadingPreview = previewLoadingId === item.id;

          return (
            <Pressable
              onPress={() => handlePreview(item)}
              onLongPress={() => toggleSelect(item.id)}
              style={[styles.result, isSel && { backgroundColor: t.accent + '18' }]}
            >
              <Pressable hitSlop={8} onPress={() => toggleSelect(item.id)} style={{ marginRight: 8 }}>
                <Ionicons
                  name={isSel ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={isSel ? t.accent2 : t.faint}
                />
              </Pressable>

              <View style={styles.thumbWrap}>
                <Image source={{ uri: item.thumbnail }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" />
                <View style={styles.playOverlay}>
                  {isLoadingPreview ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Ionicons name={isPreviewing && playing ? 'pause' : 'play'} size={18} color="#fff" />
                  )}
                </View>
              </View>

              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <Text numberOfLines={2} style={{ color: isPreviewing ? t.accent2 : t.text, fontWeight: '600', fontSize: 14 }}>
                  {item.title}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 6 }}>
                  <Text numberOfLines={1} style={{ color: t.sub, fontSize: 12, flexShrink: 1 }}>
                    {item.channel} • {item.durationText || formatTime(item.duration)}
                  </Text>
                  {inLib && (
                    <View style={styles.libBadge}>
                      <Text style={styles.libBadgeText}>In library</Text>
                    </View>
                  )}
                </View>
              </View>

              <Pressable
                hitSlop={8}
                disabled={!!state && state !== 'error'}
                onPress={() => enqueue(item)}
                style={[styles.dlBtn, { backgroundColor: state === 'done' || inLib ? '#22C55E22' : t.accent + '33' }]}
                accessibilityLabel="Download"
              >
                {state && state !== 'error' && state !== 'done' ? (
                  <ActivityIndicator size="small" color={t.accent2} />
                ) : (
                  <Ionicons
                    name={state === 'done' ? 'checkmark' : 'download-outline'}
                    size={22}
                    color={state === 'done' ? '#22C55E' : t.accent2}
                  />
                )}
              </Pressable>
            </Pressable>
          );
        }}
      />

      {selected.size > 0 && (
        <View style={[styles.selectBar, { backgroundColor: t.card, borderColor: t.border }]}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 13 }}>{selected.size} selected</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => setPlaylistModal(true)}
              style={[styles.barBtn, { backgroundColor: t.surface, borderColor: t.border }]}
            >
              <Ionicons name="add-circle-outline" size={16} color={t.accent2} />
              <Text style={{ color: t.text, fontWeight: '700', fontSize: 12, marginLeft: 5 }}>Playlist + DL</Text>
            </Pressable>
            <GradientButton
              small
              label={`Download (${selected.size})`}
              icon="cloud-download"
              onPress={() => {
                enqueueMany(selectedResults);
                setSelected(new Set());
              }}
            />
          </View>
        </View>
      )}

      <Modal visible={playlistModal} transparent animationType="slide" onRequestClose={() => setPlaylistModal(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPlaylistModal(false)} />
        <View style={[styles.sheet, { backgroundColor: t.card }]}>
          <Text style={[styles.sheetTitle, { color: t.text }]}>Add {selectedResults.length} songs to playlist & download</Text>
          <ScrollView style={{ maxHeight: 350 }}>
            <Pressable
              style={styles.sheetItem}
              onPress={() => {
                setPlaylistModal(false);
                prompt(
                  'New playlist',
                  '',
                  (name) => {
                    const pl = useLibrary.getState().createPlaylist(name);
                    downloadToPlaylist(pl.id);
                  },
                  'Create & Download'
                );
              }}
            >
              <Ionicons name="add" size={22} color={t.accent2} />
              <Text style={[styles.sheetItemText, { color: t.accent2, fontWeight: '700' }]}>New playlist…</Text>
            </Pressable>
            {playlists.map((p) => (
              <Pressable key={p.id} style={styles.sheetItem} onPress={() => downloadToPlaylist(p.id)}>
                <Ionicons name="musical-notes-outline" size={20} color={t.text} />
                <Text style={[styles.sheetItemText, { color: t.text }]}>
                  {p.name} ({p.trackIds.length})
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  modeRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginTop: 10, gap: 8 },
  modePill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  resultsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 16, marginTop: 16, marginBottom: 6 },
  result: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  thumbWrap: { width: 88, height: 50, borderRadius: 8, overflow: 'hidden', backgroundColor: '#222' },
  thumb: { width: '100%', height: '100%' },
  playOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#00000055', alignItems: 'center', justifyContent: 'center' },
  libBadge: { backgroundColor: '#22C55E22', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  libBadgeText: { color: '#22C55E', fontSize: 10, fontWeight: '700' },
  dlBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  jobsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 8 },
  playlistCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 12, marginBottom: 6, padding: 14, borderRadius: 16, borderWidth: 1 },
  job: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 8, padding: 8, borderRadius: 14, borderWidth: 1 },
  jobThumb: { width: 54, height: 54, borderRadius: 8, backgroundColor: '#222' },
  bar: { height: 3, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
  selectBar: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 8,
  },
  barBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 28, paddingTop: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '700', paddingHorizontal: 20, marginBottom: 12 },
  sheetItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  sheetItemText: { fontSize: 15, marginLeft: 14 },
});
