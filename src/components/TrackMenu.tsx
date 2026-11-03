import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { create } from 'zustand';
import type { Track } from '../types';
import { useTheme } from '../theme';
import { controller } from '../player/controller';
import { useLibrary, splitArtists } from '../store/library';
import { normalize } from '../utils/format';
import Artwork from './Artwork';
import { navigate } from '../navigation';
import { prompt } from './Prompt';
import { deleteTracksWithPrompt } from '../library/deleter';

type M = { track: Track | null; mode: 'menu' | 'playlists'; extra?: { label: string; icon: any; onPress: () => void }[] };
const useMenu = create<M>(() => ({ track: null, mode: 'menu' }));

export function openTrackMenu(track: Track, extra?: M['extra']) {
  useMenu.setState({ track, mode: 'menu', extra });
}
const close = () => useMenu.setState({ track: null });

export default function TrackMenuHost() {
  const t = useTheme();
  const { track, mode, extra } = useMenu();
  const fav = useLibrary((s) => (track ? s.favorites.includes(track.id) : false));
  const playlists = useLibrary((s) => s.playlists);
  const albums = useLibrary((s) => s.albums);
  if (!track) return null;

  const Item = ({ icon, label, onPress, color }: { icon: any; label: string; onPress: () => void; color?: string }) => (
    <Pressable
      android_ripple={{ color: '#ffffff14' }}
      onPress={() => {
        close();
        onPress();
      }}
      style={styles.item}
    >
      <Ionicons name={icon} size={21} color={color ?? t.text} />
      <Text style={[styles.itemText, { color: color ?? t.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <View style={[styles.sheet, { backgroundColor: t.card }]}>
        <View style={styles.head}>
          <Artwork track={track} size={48} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text numberOfLines={1} style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={{ color: t.sub, marginTop: 2 }}>
              {track.artist} · {track.album}
            </Text>
          </View>
        </View>
        {mode === 'menu' ? (
          <ScrollView>
            <Item icon="play-forward-outline" label="Play next" onPress={() => controller.playNext(track.id)} />
            <Item icon="list-outline" label="Add to queue" onPress={() => controller.addToQueue([track.id])} />
            <Pressable android_ripple={{ color: '#ffffff14' }} onPress={() => useMenu.setState({ mode: 'playlists' })} style={styles.item}>
              <Ionicons name="add-circle-outline" size={21} color={t.text} />
              <Text style={[styles.itemText, { color: t.text }]}>Add to playlist</Text>
            </Pressable>
            <Item
              icon={fav ? 'heart' : 'heart-outline'}
              color={fav ? '#F43F5E' : undefined}
              label={fav ? 'Remove from favourites' : 'Add to favourites'}
              onPress={() => useLibrary.getState().toggleFavorite(track.id)}
            />
            <Item
              icon="disc-outline"
              label="Go to album"
              onPress={() => {
                const al = albums.find((a) => a.trackIds.includes(track.id));
                if (al) navigate('Collection', { kind: 'album', key: al.key, title: al.name });
              }}
            />
            <Item
              icon="person-outline"
              label="Go to artist"
              onPress={() => {
                const name = splitArtists(track.artist)[0];
                navigate('Collection', { kind: 'artist', key: normalize(name), title: name });
              }}
            />
            <Item
              icon="create-outline"
              label="Edit tags (title, artist, album)"
              onPress={() =>
                prompt('Song title', track.title, (title) =>
                  setTimeout(
                    () =>
                      prompt('Artist', track.artist, (artist) =>
                        setTimeout(
                          () =>
                            prompt('Album', track.album, (album) =>
                              useLibrary.getState().updateTrackInfo(track.id, title, artist, album)
                            ),
                          350
                        )
                      ),
                    350
                  )
                )
              }
            />
            <Item
              icon="trash-outline"
              color={t.danger}
              label="Delete from device"
              onPress={() => deleteTracksWithPrompt([track.id])}
            />
            {extra?.map((e) => <Item key={e.label} icon={e.icon} label={e.label} onPress={e.onPress} />)}
          </ScrollView>
        ) : (
          <ScrollView style={{ maxHeight: 380 }}>
            <Item
              icon="add"
              label="New playlist…"
              onPress={() =>
                prompt('New playlist', '', (name) => {
                  useLibrary.getState().createPlaylist(name, [track.id]);
                }, 'Create')
              }
            />
            {playlists.map((p) => (
              <Item key={p.id} icon="musical-notes-outline" label={`${p.name}  (${p.trackIds.length})`} onPress={() => useLibrary.getState().addToPlaylist(p.id, [track.id])} />
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 28, paddingTop: 8, maxHeight: '75%' },
  head: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  itemText: { fontSize: 16, marginLeft: 16 },
});
