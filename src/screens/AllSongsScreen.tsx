import React, { useMemo, useState, useDeferredValue } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Modal,
  FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../store/library';
import { SearchBox, GradientButton, OutlineButton, Empty } from '../components/UI';
import TrackList from '../components/TrackList';
import MiniPlayer from '../components/MiniPlayer';
import { useTheme } from '../theme';
import { controller } from '../player/controller';
import { normalize } from '../utils/format';
import type { Track } from '../types';

type SortOption =
  | 'title-asc'
  | 'title-desc'
  | 'artist-asc'
  | 'album-asc'
  | 'date-desc'
  | 'date-asc'
  | 'duration-desc'
  | 'duration-asc'
  | 'most-played';

type ScopeFilter = 'all' | 'favorites' | 'downloads' | 'device';
type DurationFilter = 'all' | 'short' | 'medium' | 'long';

const SORT_LABELS: Record<SortOption, { label: string; icon: string }> = {
  'title-asc': { label: 'Title (A → Z)', icon: 'arrow-down' },
  'title-desc': { label: 'Title (Z → A)', icon: 'arrow-up' },
  'artist-asc': { label: 'Artist (A → Z)', icon: 'person-outline' },
  'album-asc': { label: 'Album (A → Z)', icon: 'disc-outline' },
  'date-desc': { label: 'Recently Added', icon: 'time-outline' },
  'date-asc': { label: 'Oldest Added', icon: 'hourglass-outline' },
  'duration-desc': { label: 'Longest First', icon: 'trending-up' },
  'duration-asc': { label: 'Shortest First', icon: 'trending-down' },
  'most-played': { label: 'Most Played', icon: 'flame-outline' },
};

function formatTotalDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 min';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m} min`;
}

export default function AllSongsScreen() {
  const t = useTheme();
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const allSongs = useLibrary((s) => s.songs);
  const byId = useLibrary((s) => s.byId);
  const favorites = useLibrary((s) => s.favorites);
  const playCounts = useLibrary((s) => s.playCounts);

  // Search & Filters state
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [sort, setSort] = useState<SortOption>('title-asc');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [duration, setDuration] = useState<DurationFilter>('all');
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);

  // Modals
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [artistPickerVisible, setArtistPickerVisible] = useState(false);
  const [albumPickerVisible, setAlbumPickerVisible] = useState(false);
  const [artistQuery, setArtistQuery] = useState('');
  const [albumQuery, setAlbumQuery] = useState('');

  // Extract unique artists and albums for filter pickers
  const uniqueArtists = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSongs) {
      if (s.artist && s.artist !== 'Unknown artist') set.add(s.artist);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allSongs]);

  const uniqueAlbums = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSongs) {
      if (s.album && s.album !== 'Unknown album') set.add(s.album);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allSongs]);

  const hasActiveFilters =
    scope !== 'all' ||
    duration !== 'all' ||
    selectedArtist !== null ||
    selectedAlbum !== null ||
    sort !== 'title-asc' ||
    q.trim().length > 0;

  const resetAllFilters = () => {
    setQ('');
    setSort('title-asc');
    setScope('all');
    setDuration('all');
    setSelectedArtist(null);
    setSelectedAlbum(null);
  };

  // Main Filtering and Sorting
  const filteredAndSorted = useMemo(() => {
    const nq = normalize(dq);
    const favSet = new Set(favorites);

    let list = allSongs.filter((track) => {
      // 1. Text search
      if (nq) {
        const text = normalize(`${track.title} ${track.artist} ${track.album} ${track.folder}`);
        const words = nq.split(' ');
        if (!words.every((w) => text.includes(w))) return false;
      }

      // 2. Scope filter
      if (scope === 'favorites' && !favSet.has(track.id)) return false;
      if (scope === 'downloads' && track.source !== 'download') return false;
      if (scope === 'device' && track.source !== 'device') return false;

      // 3. Duration filter
      if (duration === 'short' && track.duration >= 180) return false;
      if (duration === 'medium' && (track.duration < 180 || track.duration > 300)) return false;
      if (duration === 'long' && track.duration <= 300) return false;

      // 4. Artist filter
      if (selectedArtist && track.artist !== selectedArtist) return false;

      // 5. Album filter
      if (selectedAlbum && track.album !== selectedAlbum) return false;

      return true;
    });

    // Sort
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
    switch (sort) {
      case 'title-asc':
        list.sort((a, b) => collator.compare(a.title, b.title));
        break;
      case 'title-desc':
        list.sort((a, b) => collator.compare(b.title, a.title));
        break;
      case 'artist-asc':
        list.sort((a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title));
        break;
      case 'album-asc':
        list.sort((a, b) => collator.compare(a.album, b.album) || collator.compare(a.title, b.title));
        break;
      case 'date-desc':
        list.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));
        break;
      case 'date-asc':
        list.sort((a, b) => (a.dateAdded || 0) - (b.dateAdded || 0));
        break;
      case 'duration-desc':
        list.sort((a, b) => (b.duration || 0) - (a.duration || 0));
        break;
      case 'duration-asc':
        list.sort((a, b) => (a.duration || 0) - (b.duration || 0));
        break;
      case 'most-played':
        list.sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0));
        break;
    }

    return list;
  }, [allSongs, dq, scope, duration, selectedArtist, selectedAlbum, sort, favorites, playCounts]);

  const totalSeconds = useMemo(() => {
    return filteredAndSorted.reduce((acc, curr) => acc + (curr.duration || 0), 0);
  }, [filteredAndSorted]);

  const activeFilterCount =
    (scope !== 'all' ? 1 : 0) +
    (duration !== 'all' ? 1 : 0) +
    (selectedArtist ? 1 : 0) +
    (selectedAlbum ? 1 : 0) +
    (sort !== 'title-asc' ? 1 : 0);

  const playAllFiltered = () => {
    if (!filteredAndSorted.length) return;
    controller.playList(
      filteredAndSorted.map((x) => x.id),
      0,
      { label: `All songs (${filteredAndSorted.length})`, shuffle: false }
    );
  };

  const shuffleAllFiltered = () => {
    if (!filteredAndSorted.length) return;
    controller.playList(
      filteredAndSorted.map((x) => x.id),
      undefined,
      { label: `All songs (${filteredAndSorted.length})`, shuffle: true }
    );
  };

  const header = (
    <View style={styles.headerContainer}>
      <SearchBox
        value={q}
        onChangeText={setQ}
        placeholder="Filter by title, artist, album, folder…"
      />

      {/* Quick horizontal filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScroll}
      >
        <Pressable
          onPress={() => setScope('all')}
          style={[styles.pill, scope === 'all' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Text style={[styles.pillText, { color: scope === 'all' ? '#fff' : t.sub }]}>All ({allSongs.length})</Text>
        </Pressable>

        <Pressable
          onPress={() => setScope(scope === 'favorites' ? 'all' : 'favorites')}
          style={[styles.pill, scope === 'favorites' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Ionicons name="heart" size={13} color={scope === 'favorites' ? '#fff' : t.danger} style={{ marginRight: 4 }} />
          <Text style={[styles.pillText, { color: scope === 'favorites' ? '#fff' : t.sub }]}>Favourites</Text>
        </Pressable>

        <Pressable
          onPress={() => setScope(scope === 'downloads' ? 'all' : 'downloads')}
          style={[styles.pill, scope === 'downloads' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Ionicons name="cloud-download-outline" size={13} color={scope === 'downloads' ? '#fff' : t.accent2} style={{ marginRight: 4 }} />
          <Text style={[styles.pillText, { color: scope === 'downloads' ? '#fff' : t.sub }]}>Downloads</Text>
        </Pressable>

        <Pressable
          onPress={() => setScope(scope === 'device' ? 'all' : 'device')}
          style={[styles.pill, scope === 'device' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Ionicons name="phone-portrait-outline" size={13} color={scope === 'device' ? '#fff' : t.sub} style={{ marginRight: 4 }} />
          <Text style={[styles.pillText, { color: scope === 'device' ? '#fff' : t.sub }]}>Device</Text>
        </Pressable>

        <Pressable
          onPress={() => setDuration(duration === 'short' ? 'all' : 'short')}
          style={[styles.pill, duration === 'short' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Text style={[styles.pillText, { color: duration === 'short' ? '#fff' : t.sub }]}>&lt; 3 mins</Text>
        </Pressable>

        <Pressable
          onPress={() => setDuration(duration === 'medium' ? 'all' : 'medium')}
          style={[styles.pill, duration === 'medium' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Text style={[styles.pillText, { color: duration === 'medium' ? '#fff' : t.sub }]}>3–5 mins</Text>
        </Pressable>

        <Pressable
          onPress={() => setDuration(duration === 'long' ? 'all' : 'long')}
          style={[styles.pill, duration === 'long' && { backgroundColor: t.accent, borderColor: t.accent }]}
        >
          <Text style={[styles.pillText, { color: duration === 'long' ? '#fff' : t.sub }]}>&gt; 5 mins</Text>
        </Pressable>
      </ScrollView>

      {/* Filter & Sort Bar */}
      <View style={[styles.filterBar, { borderBottomColor: t.border }]}>
        <Pressable
          hitSlop={6}
          onPress={() => setSortModalVisible(true)}
          style={[styles.actionTag, { backgroundColor: t.card, borderColor: t.border }]}
        >
          <Ionicons name="swap-vertical" size={14} color={t.accent2} />
          <Text numberOfLines={1} style={[styles.actionTagText, { color: t.text }]}>
            {SORT_LABELS[sort].label}
          </Text>
          <Ionicons name="chevron-down" size={12} color={t.faint} />
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable
            hitSlop={6}
            onPress={() => setFilterModalVisible(true)}
            style={[
              styles.actionTag,
              {
                backgroundColor: activeFilterCount > 0 ? t.accent + '22' : t.card,
                borderColor: activeFilterCount > 0 ? t.accent : t.border,
              },
            ]}
          >
            <Ionicons name="funnel-outline" size={14} color={activeFilterCount > 0 ? t.accent2 : t.sub} />
            <Text style={[styles.actionTagText, { color: activeFilterCount > 0 ? t.accent2 : t.text }]}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </Pressable>

          {hasActiveFilters && (
            <Pressable hitSlop={6} onPress={resetAllFilters} style={styles.resetBtn}>
              <Text style={{ color: t.danger, fontSize: 13, fontWeight: '700' }}>Reset</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Stats and Play/Shuffle Buttons */}
      <View style={styles.controlRow}>
        <View>
          <Text style={{ color: t.text, fontWeight: '800', fontSize: 15 }}>
            {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'song' : 'songs'}
          </Text>
          <Text style={{ color: t.sub, fontSize: 12, marginTop: 1 }}>
            {formatTotalDuration(totalSeconds)}
          </Text>
        </View>

        {filteredAndSorted.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <GradientButton small label="Shuffle" icon="shuffle" onPress={shuffleAllFiltered} />
            <OutlineButton label="Play" icon="play" onPress={playAllFiltered} style={{ paddingVertical: 8, paddingHorizontal: 16 }} />
          </View>
        )}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* Top Navbar */}
      <View style={styles.navbar}>
        <Pressable hitSlop={10} onPress={() => nav.goBack()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={26} color={t.text} />
        </Pressable>
        <Text style={[styles.navTitle, { color: t.text }]}>All Songs</Text>
        <Pressable hitSlop={8} onPress={() => setFilterModalVisible(true)} style={styles.rightNavBtn}>
          <Ionicons name="filter" size={22} color={activeFilterCount > 0 ? t.accent2 : t.text} />
        </Pressable>
      </View>

      <TrackList
        tracks={filteredAndSorted}
        label={`All Songs (${filteredAndSorted.length})`}
        header={header}
        empty={
          <Empty
            icon="musical-notes-outline"
            title="No songs match your filters"
            body="Try adjusting or resetting your search, duration, or category filters."
            action={<OutlineButton label="Clear all filters" icon="refresh" onPress={resetAllFilters} />}
          />
        }
      />
      <MiniPlayer />

      {/* Sort Options Modal */}
      <Modal visible={sortModalVisible} transparent animationType="fade" onRequestClose={() => setSortModalVisible(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSortModalVisible(false)}>
          <View style={[styles.modalCard, { backgroundColor: t.card, borderColor: t.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: t.text }]}>Sort Songs By</Text>
              <Pressable hitSlop={8} onPress={() => setSortModalVisible(false)}>
                <Ionicons name="close" size={22} color={t.sub} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 380 }}>
              {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => {
                const isSelected = sort === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => {
                      setSort(opt);
                      setSortModalVisible(false);
                    }}
                    style={[styles.sortItem, isSelected && { backgroundColor: t.accent + '15' }]}
                  >
                    <Ionicons name={SORT_LABELS[opt].icon as any} size={18} color={isSelected ? t.accent2 : t.sub} style={{ width: 28 }} />
                    <Text style={{ flex: 1, color: isSelected ? t.accent2 : t.text, fontWeight: isSelected ? '700' : '500', fontSize: 15 }}>
                      {SORT_LABELS[opt].label}
                    </Text>
                    {isSelected && <Ionicons name="checkmark" size={18} color={t.accent2} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Comprehensive Filter Modal */}
      <Modal visible={filterModalVisible} transparent animationType="slide" onRequestClose={() => setFilterModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheetCard, { backgroundColor: t.surface, borderTopColor: t.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: t.text }]}>Filters</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Pressable hitSlop={6} onPress={resetAllFilters}>
                  <Text style={{ color: t.danger, fontWeight: '700', fontSize: 14 }}>Reset all</Text>
                </Pressable>
                <Pressable hitSlop={8} onPress={() => setFilterModalVisible(false)}>
                  <Ionicons name="close" size={24} color={t.text} />
                </Pressable>
              </View>
            </View>

            <ScrollView style={{ paddingHorizontal: 16 }}>
              {/* Category / Scope */}
              <Text style={[styles.sectionHeading, { color: t.sub }]}>SOURCE / CATEGORY</Text>
              <View style={styles.chipsWrap}>
                {[
                  { key: 'all', label: 'All Songs' },
                  { key: 'favorites', label: 'Favourites ❤️' },
                  { key: 'downloads', label: 'Downloaded ⬇️' },
                  { key: 'device', label: 'Device Music 📱' },
                ].map((item) => {
                  const on = scope === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setScope(item.key as ScopeFilter)}
                      style={[styles.chipItem, { backgroundColor: on ? t.accent : t.card, borderColor: on ? t.accent : t.border }]}
                    >
                      <Text style={{ color: on ? '#fff' : t.text, fontWeight: '600', fontSize: 13 }}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Duration Bracket */}
              <Text style={[styles.sectionHeading, { color: t.sub }]}>SONG DURATION</Text>
              <View style={styles.chipsWrap}>
                {[
                  { key: 'all', label: 'Any Length' },
                  { key: 'short', label: 'Under 3 mins' },
                  { key: 'medium', label: '3 to 5 mins' },
                  { key: 'long', label: 'Over 5 mins' },
                ].map((item) => {
                  const on = duration === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setDuration(item.key as DurationFilter)}
                      style={[styles.chipItem, { backgroundColor: on ? t.accent : t.card, borderColor: on ? t.accent : t.border }]}
                    >
                      <Text style={{ color: on ? '#fff' : t.text, fontWeight: '600', fontSize: 13 }}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Specific Artist Filter */}
              <Text style={[styles.sectionHeading, { color: t.sub }]}>ARTIST</Text>
              <Pressable
                onPress={() => {
                  setArtistQuery('');
                  setArtistPickerVisible(true);
                }}
                style={[styles.dropdownBtn, { backgroundColor: t.card, borderColor: t.border }]}
              >
                <Ionicons name="person-outline" size={17} color={t.accent2} />
                <Text numberOfLines={1} style={{ flex: 1, color: selectedArtist ? t.text : t.faint, fontSize: 14 }}>
                  {selectedArtist || 'Select an artist…'}
                </Text>
                {selectedArtist ? (
                  <Pressable hitSlop={6} onPress={() => setSelectedArtist(null)}>
                    <Ionicons name="close-circle" size={18} color={t.sub} />
                  </Pressable>
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                )}
              </Pressable>

              {/* Specific Album Filter */}
              <Text style={[styles.sectionHeading, { color: t.sub }]}>ALBUM</Text>
              <Pressable
                onPress={() => {
                  setAlbumQuery('');
                  setAlbumPickerVisible(true);
                }}
                style={[styles.dropdownBtn, { backgroundColor: t.card, borderColor: t.border }]}
              >
                <Ionicons name="disc-outline" size={17} color={t.accent2} />
                <Text numberOfLines={1} style={{ flex: 1, color: selectedAlbum ? t.text : t.faint, fontSize: 14 }}>
                  {selectedAlbum || 'Select an album…'}
                </Text>
                {selectedAlbum ? (
                  <Pressable hitSlop={6} onPress={() => setSelectedAlbum(null)}>
                    <Ionicons name="close-circle" size={18} color={t.sub} />
                  </Pressable>
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                )}
              </Pressable>
            </ScrollView>

            <View style={[styles.sheetFooter, { borderTopColor: t.border }]}>
              <GradientButton
                label={`Show ${filteredAndSorted.length} Songs`}
                onPress={() => setFilterModalVisible(false)}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Artist Picker Modal */}
      <Modal visible={artistPickerVisible} transparent animationType="slide" onRequestClose={() => setArtistPickerVisible(false)}>
        <View style={[styles.pickerScreen, { backgroundColor: t.bg, paddingTop: insets.top }]}>
          <View style={styles.navbar}>
            <Pressable hitSlop={10} onPress={() => setArtistPickerVisible(false)} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={26} color={t.text} />
            </Pressable>
            <Text style={[styles.navTitle, { color: t.text }]}>Choose Artist</Text>
          </View>
          <View style={{ paddingHorizontal: 16 }}>
            <SearchBox value={artistQuery} onChangeText={setArtistQuery} placeholder="Search artist…" />
          </View>
          <FlatList
            data={uniqueArtists.filter((a) => normalize(a).includes(normalize(artistQuery)))}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setSelectedArtist(item);
                  setArtistPickerVisible(false);
                }}
                style={[styles.pickerRow, { borderBottomColor: t.border }]}
              >
                <Ionicons name="person" size={16} color={t.accent2} style={{ marginRight: 12 }} />
                <Text style={{ flex: 1, color: t.text, fontSize: 15 }}>{item}</Text>
                {selectedArtist === item && <Ionicons name="checkmark" size={18} color={t.accent2} />}
              </Pressable>
            )}
          />
        </View>
      </Modal>

      {/* Album Picker Modal */}
      <Modal visible={albumPickerVisible} transparent animationType="slide" onRequestClose={() => setAlbumPickerVisible(false)}>
        <View style={[styles.pickerScreen, { backgroundColor: t.bg, paddingTop: insets.top }]}>
          <View style={styles.navbar}>
            <Pressable hitSlop={10} onPress={() => setAlbumPickerVisible(false)} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={26} color={t.text} />
            </Pressable>
            <Text style={[styles.navTitle, { color: t.text }]}>Choose Album</Text>
          </View>
          <View style={{ paddingHorizontal: 16 }}>
            <SearchBox value={albumQuery} onChangeText={setAlbumQuery} placeholder="Search album…" />
          </View>
          <FlatList
            data={uniqueAlbums.filter((a) => normalize(a).includes(normalize(albumQuery)))}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setSelectedAlbum(item);
                  setAlbumPickerVisible(false);
                }}
                style={[styles.pickerRow, { borderBottomColor: t.border }]}
              >
                <Ionicons name="disc" size={16} color={t.accent2} style={{ marginRight: 12 }} />
                <Text style={{ flex: 1, color: t.text, fontSize: 15 }}>{item}</Text>
                {selectedAlbum === item && <Ionicons name="checkmark" size={18} color={t.accent2} />}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    height: 48,
  },
  backBtn: { padding: 8 },
  navTitle: { fontSize: 20, fontWeight: '800', marginLeft: 4, flex: 1 },
  rightNavBtn: { padding: 8, marginRight: 8 },
  headerContainer: {
    paddingBottom: 8,
  },
  chipsScroll: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#ffffff0a',
    borderWidth: 1,
    borderColor: '#ffffff18',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  actionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionTagText: {
    fontSize: 12,
    fontWeight: '700',
  },
  resetBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  controlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: '#00000088',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    width: '88%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  sortItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  sheetCard: {
    width: '100%',
    maxHeight: '85%',
    marginTop: 'auto',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingTop: 16,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 8,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipItem: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
  },
  sheetFooter: {
    padding: 16,
    borderTopWidth: 1,
  },
  pickerScreen: {
    flex: 1,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    height: 52,
    borderBottomWidth: 1,
  },
});

