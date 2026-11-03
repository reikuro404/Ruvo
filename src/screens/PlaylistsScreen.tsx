import * as React from 'react';
import { View, Text, Pressable, FlatList, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLibrary, mostPlayed } from '../store/library';
import { Screen, Title, Empty, GradientButton } from '../components/UI';
import Artwork from '../components/Artwork';
import { prompt } from '../components/Prompt';
import { useTheme } from '../theme';
import { navigate } from '../navigation';
import { importPlaylistM3U } from '../library/m3u';

export default function PlaylistsScreen() {
  const t = useTheme();
  const playlists = useLibrary((s) => s.playlists);
  const byId = useLibrary((s) => s.byId);
  const favCount = useLibrary((s) => s.favorites.length);
  const recentCount = useLibrary((s) => s.recent.length);
  const songsCount = useLibrary((s) => s.songs.length);
  useLibrary((s) => s.playCounts);
  const create = () => prompt('New playlist', '', (name) => useLibrary.getState().createPlaylist(name), 'Create');

  const Smart = ({ icon, color, title, count, onPress }: any) => (
    <Pressable onPress={onPress} style={[styles.smart, { backgroundColor: t.card, borderColor: t.border }]}>
      <Ionicons name={icon} size={22} color={color} />
      <Text style={{ color: t.text, fontWeight: '700', marginTop: 8 }}>{title}</Text>
      <Text style={{ color: t.sub, fontSize: 12, marginTop: 2 }}>{count} songs</Text>
    </Pressable>
  );

  return (
    <Screen>
      <Title
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Pressable hitSlop={10} onPress={importPlaylistM3U} accessibilityLabel="Import M3U playlist">
              <Ionicons name="folder-open-outline" size={24} color={t.accent2} />
            </Pressable>
            <Pressable hitSlop={10} onPress={create} accessibilityLabel="New playlist">
              <Ionicons name="add-circle" size={30} color={t.accent2} />
            </Pressable>
          </View>
        }
      >
        Playlists
      </Title>
      <FlatList
        data={playlists}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <View style={styles.smartRow}>
            <Smart icon="heart" color="#F43F5E" title="Favourites" count={favCount} onPress={() => navigate('Collection', { kind: 'favorites', key: 'fav', title: 'Favourites' })} />
            <Smart icon="time" color={t.accent2} title="Recent" count={recentCount} onPress={() => navigate('Collection', { kind: 'recent', key: 'recent', title: 'Recently played' })} />
            <Smart icon="flame" color="#F59E0B" title="Most played" count={mostPlayed(100).length} onPress={() => navigate('Collection', { kind: 'mostPlayed', key: 'top', title: 'Most played' })} />
            <Smart icon="sparkles" color="#10B981" title="New" count={Math.min(songsCount, 50)} onPress={() => navigate('Collection', { kind: 'recentlyAdded', key: 'added', title: 'Recently added' })} />
          </View>
        }
        ListEmptyComponent={<Empty icon="list-outline" title="No playlists yet" body="Create one, then long-press any song to add it." action={<GradientButton label="New playlist" icon="add" onPress={create} small />} />}
        renderItem={({ item }) => (
          <Pressable android_ripple={{ color: '#ffffff14' }} onPress={() => navigate('Collection', { kind: 'playlist', key: item.id, title: item.name })} style={styles.row}>
            <Artwork track={byId[item.trackIds[0]]} size={56} radius={10} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text numberOfLines={1} style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>
                {item.name}
              </Text>
              <Text style={{ color: t.sub, marginTop: 2 }}>{item.trackIds.length} songs</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.faint} />
          </Pressable>
        )}
        contentContainerStyle={{ paddingBottom: 24 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  smartRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 6, marginBottom: 14 },
  smart: { flex: 1, borderRadius: 16, borderWidth: 1, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 72 },
});
