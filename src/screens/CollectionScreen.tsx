import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary, mostPlayed } from '../store/library';
import TrackList from '../components/TrackList';
import Artwork from '../components/Artwork';
import { GradientButton, OutlineButton, Empty } from '../components/UI';
import { prompt } from '../components/Prompt';
import MiniPlayer from '../components/MiniPlayer';
import { exportPlaylistM3U } from '../library/m3u';
import { useTheme } from '../theme';
import { controller } from '../player/controller';
import type { Track } from '../types';

export default function CollectionScreen() {
  const t = useTheme();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { params } = useRoute<any>();
  const { kind, key, title } = params as { kind: string; key: string; title: string };
  const [editing, setEditing] = useState(false);

  const s = useLibrary();
  const playlist = kind === 'playlist' ? s.playlists.find((p) => p.id === key) : undefined;

  const tracks: Track[] = useMemo(() => {
    const ids = (list: string[]) => list.map((id) => s.byId[id]).filter(Boolean);
    switch (kind) {
      case 'album':
        return ids(s.albums.find((a) => a.key === key)?.trackIds ?? []);
      case 'artist':
        return ids(s.artists.find((a) => a.key === key)?.trackIds ?? []);
      case 'folder':
        return ids(s.folders.find((f) => f.key === key)?.trackIds ?? []);
      case 'playlist':
        return ids(playlist?.trackIds ?? []);
      case 'favorites':
        return ids(s.favorites);
      case 'recent':
        return ids(s.recent.map((r) => r.id));
      case 'mostPlayed':
        return mostPlayed(100);
      case 'recentlyAdded':
        return s.songs.slice().sort((a, b) => b.dateAdded - a.dateAdded);
      case 'allSongs':
        return s.songs;
      default:
        return [];
    }
  }, [kind, key, s.byId, s.albums, s.artists, s.folders, playlist, s.favorites, s.recent, s.songs, s.playCounts]);

  const name = playlist?.name ?? title;
  const label = name;

  const header = (
    <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Artwork track={tracks[0]} size={96} radius={14} />
        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={{ color: t.sub, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 }}>{kindLabel(kind)}</Text>
          <Text numberOfLines={2} style={{ color: t.text, fontSize: 22, fontWeight: '800', marginTop: 2 }}>
            {name}
          </Text>
          <Text style={{ color: t.sub, marginTop: 4 }}>{tracks.length} songs</Text>
        </View>
      </View>
      {tracks.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <GradientButton small label="Shuffle" icon="shuffle" onPress={() => controller.playList(tracks.map((x) => x.id), undefined, { label, shuffle: true })} />
          <OutlineButton label="Play" icon="play" onPress={() => controller.playList(tracks.map((x) => x.id), 0, { label, shuffle: false })} style={{ paddingVertical: 8 }} />
        </View>
      )}
      {playlist && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 14 }}>
          <Pressable hitSlop={6} onPress={() => setEditing((e) => !e)} style={styles.link}>
            <Ionicons name={editing ? 'checkmark' : 'swap-vertical'} size={17} color={t.accent2} />
            <Text style={[styles.linkText, { color: t.accent2 }]}>{editing ? 'Done' : 'Reorder'}</Text>
          </Pressable>
          <Pressable hitSlop={6} onPress={() => exportPlaylistM3U(playlist)} style={styles.link}>
            <Ionicons name="share-outline" size={17} color={t.accent2} />
            <Text style={[styles.linkText, { color: t.accent2 }]}>Export (.m3u)</Text>
          </Pressable>
          <Pressable hitSlop={6} onPress={() => prompt('Rename playlist', playlist.name, (v) => s.renamePlaylist(playlist.id, v))} style={styles.link}>
            <Ionicons name="pencil" size={16} color={t.accent2} />
            <Text style={[styles.linkText, { color: t.accent2 }]}>Rename</Text>
          </Pressable>
          <Pressable
            hitSlop={6}
            onPress={() =>
              Alert.alert('Delete playlist?', `“${playlist.name}” will be deleted. Your songs stay on the phone.`, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    s.deletePlaylist(playlist.id);
                    nav.goBack();
                  },
                },
              ])
            }
            style={styles.link}
          >
            <Ionicons name="trash-outline" size={16} color={t.danger} />
            <Text style={[styles.linkText, { color: t.danger }]}>Delete</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const editControls =
    playlist && editing
      ? (tr: Track, i: number) => (
        <View style={{ flexDirection: 'row' }}>
          <Pressable hitSlop={6} onPress={() => s.movePlaylistItem(playlist.id, i, i - 1)} style={styles.editBtn}>
            <Ionicons name="chevron-up" size={20} color={i === 0 ? t.faint : t.text} />
          </Pressable>
          <Pressable hitSlop={6} onPress={() => s.movePlaylistItem(playlist.id, i, i + 1)} style={styles.editBtn}>
            <Ionicons name="chevron-down" size={20} color={i === tracks.length - 1 ? t.faint : t.text} />
          </Pressable>
          <Pressable hitSlop={6} onPress={() => s.removeFromPlaylist(playlist.id, i)} style={styles.editBtn}>
            <Ionicons name="remove-circle-outline" size={20} color={t.danger} />
          </Pressable>
        </View>
      )
      : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={() => nav.goBack()} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={26} color={t.text} />
        </Pressable>
        {kind === 'allSongs' && (
          <Pressable hitSlop={10} onPress={() => nav.navigate('AllSongs')} style={{ marginLeft: 'auto', padding: 6 }}>
            <Ionicons name="filter" size={22} color={t.accent2} />
          </Pressable>
        )}
      </View>
      <TrackList
        tracks={tracks}
        label={label}
        header={header}
        rightFor={editControls}
        empty={<Empty icon="musical-notes-outline" title="No songs here yet" body={playlist ? 'Long-press any song and choose “Add to playlist”.' : undefined} />}
      />
      <MiniPlayer />
    </View>
  );
}

function kindLabel(k: string) {
  return (
    {
      album: 'Album',
      artist: 'Artist',
      folder: 'Folder',
      playlist: 'Playlist',
      favorites: 'Favourites',
      recent: 'Recently played',
      mostPlayed: 'Most played',
      recentlyAdded: 'Recently added',
      allSongs: 'All songs',
      downloads: 'Downloads',
    } as Record<string, string>
  )[k] ?? '';
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 48 },
  link: { flexDirection: 'row', alignItems: 'center' },
  linkText: { fontWeight: '700', marginLeft: 6 },
  editBtn: { padding: 6 },
});
