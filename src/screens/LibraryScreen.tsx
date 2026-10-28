import React, { useMemo, useState, useDeferredValue } from 'react';
import { View, Text, Pressable, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLibrary, searchTracks, Album, Artist, Folder } from '../store/library';
import { Screen, Title, SearchBox, Chips, Empty, GradientButton, OutlineButton } from '../components/UI';
import TrackList from '../components/TrackList';
import Artwork from '../components/Artwork';
import { useTheme } from '../theme';
import { navigate } from '../navigation';
import { scanLibrary } from '../library/scanner';
import { controller } from '../player/controller';
import { normalize } from '../utils/format';

type Tab = 'songs' | 'albums' | 'artists' | 'folders';

function GroupRow({ title, sub, trackId, icon, onPress }: { title: string; sub: string; trackId?: string; icon?: any; onPress: () => void }) {
  const t = useTheme();
  const track = useLibrary((s) => (trackId ? s.byId[trackId] : undefined));
  return (
    <Pressable onPress={onPress} android_ripple={{ color: '#ffffff14' }} style={styles.row}>
      {icon ? (
        <View style={[styles.iconBox, { backgroundColor: t.card }]}>
          <Ionicons name={icon} size={22} color={t.accent2} />
        </View>
      ) : (
        <Artwork track={track} size={52} radius={10} />
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text numberOfLines={1} style={{ color: t.text, fontSize: 15, fontWeight: '600' }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ color: t.sub, fontSize: 13, marginTop: 2 }}>
          {sub}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.faint} />
    </Pressable>
  );
}

export default function LibraryScreen() {
  const t = useTheme();
  const [tab, setTab] = useState<Tab>('songs');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const songs = useLibrary((s) => s.songs);
  const albums = useLibrary((s) => s.albums);
  const artists = useLibrary((s) => s.artists);
  const folders = useLibrary((s) => s.folders);
  const scanning = useLibrary((s) => s.scanning);

  const nq = normalize(dq);
  const filteredSongs = useMemo(() => (nq ? searchTracks(dq) : songs), [nq, songs]);
  const filteredAlbums = useMemo(() => (nq ? albums.filter((a) => normalize(a.name + ' ' + a.artist).includes(nq)) : albums), [nq, albums]);
  const filteredArtists = useMemo(() => (nq ? artists.filter((a) => a.key.includes(nq)) : artists), [nq, artists]);
  const filteredFolders = useMemo(() => (nq ? folders.filter((f) => normalize(f.path).includes(nq)) : folders), [nq, folders]);

  const refresh = <RefreshControl refreshing={scanning} onRefresh={() => scanLibrary().catch(() => {})} tintColor={t.accent2} colors={[t.accent]} />;

  const header = (
    <View>
      <Chips<Tab>
        items={[
          { key: 'songs', label: `Songs ${filteredSongs.length}` },
          { key: 'albums', label: `Albums ${filteredAlbums.length}` },
          { key: 'artists', label: `Artists ${filteredArtists.length}` },
          { key: 'folders', label: `Folders ${filteredFolders.length}` },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'songs' && filteredSongs.length > 0 && (
        <View style={styles.actions}>
          <GradientButton small label="Shuffle" icon="shuffle" onPress={() => controller.playList(filteredSongs.map((s) => s.id), undefined, { label: nq ? `Search: ${dq}` : 'All songs', shuffle: true, isAll: !nq })} />
          <OutlineButton label="All Songs & Filters" icon="filter" onPress={() => navigate('AllSongs')} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
        </View>
      )}
    </View>
  );

  const empty = songs.length === 0 && !nq ? (
    <Empty icon="folder-open-outline" title={scanning ? 'Scanning…' : 'Your library is empty'} body="Pull down to scan your phone for music." />
  ) : (
    <Empty icon="search-outline" title="Nothing found" body={`No match for “${dq}”.`} />
  );

  return (
    <Screen>
      <Title right={<Pressable hitSlop={10} onPress={() => navigate('AllSongs')}><Ionicons name="filter-circle-outline" size={26} color={t.accent2} /></Pressable>}>Library</Title>
      <SearchBox value={q} onChangeText={setQ} placeholder="Search songs, artists, albums" />
      {tab === 'songs' ? (
        <TrackList tracks={filteredSongs} label={nq ? `Search: ${dq}` : 'All songs'} isAll={!nq} empty={empty} header={header} refreshControl={refresh} />
      ) : (
        <FlatList
          data={(tab === 'albums' ? filteredAlbums : tab === 'artists' ? filteredArtists : filteredFolders) as any[]}
          keyExtractor={(x: any) => x.key}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          refreshControl={refresh}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => {
            if (tab === 'albums') {
              const a = item as Album;
              return <GroupRow title={a.name} sub={`${a.artist} · ${a.trackIds.length} songs`} trackId={a.artTrackId} onPress={() => navigate('Collection', { kind: 'album', key: a.key, title: a.name })} />;
            }
            if (tab === 'artists') {
              const a = item as Artist;
              return <GroupRow title={a.name} sub={`${a.albumCount} albums · ${a.trackIds.length} songs`} trackId={a.trackIds[0]} onPress={() => navigate('Collection', { kind: 'artist', key: a.key, title: a.name })} />;
            }
            const f = item as Folder;
            return <GroupRow title={f.name} sub={`${f.trackIds.length} songs · ${f.path}`} icon="folder" onPress={() => navigate('Collection', { kind: 'folder', key: f.key, title: f.name })} />;
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, height: 68 },
  iconBox: { width: 52, height: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
});
