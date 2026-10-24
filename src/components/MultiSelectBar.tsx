import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { controller } from '../player/controller';
import { useLibrary } from '../store/library';
import { prompt } from './Prompt';
import { deleteTracksWithPrompt } from '../library/deleter';

export default function MultiSelectBar({
  selectedIds,
  totalCount,
  onSelectAll,
  onClear,
}: {
  selectedIds: string[];
  totalCount: number;
  onSelectAll: () => void;
  onClear: () => void;
}) {
  const t = useTheme();
  const [playlistModal, setPlaylistModal] = useState(false);
  const playlists = useLibrary((s) => s.playlists);
  const count = selectedIds.length;
  if (count === 0) return null;

  const isAll = count === totalCount;

  const handlePlay = () => {
    controller.playList(selectedIds, 0, { label: `${count} selected songs`, shuffle: false });
    onClear();
  };

  const handleQueue = () => {
    controller.addToQueue(selectedIds);
    onClear();
  };

  const handleDelete = () => {
    deleteTracksWithPrompt(selectedIds, onClear);
  };

  const handleAddToPlaylist = (playlistId: string) => {
    useLibrary.getState().addToPlaylist(playlistId, selectedIds);
    setPlaylistModal(false);
    onClear();
  };

  const handleCreatePlaylist = () => {
    setPlaylistModal(false);
    prompt(
      'New playlist',
      '',
      (name) => {
        useLibrary.getState().createPlaylist(name, selectedIds);
        onClear();
      },
      'Create'
    );
  };

  return (
    <>
      <View style={[styles.bar, { backgroundColor: t.card, borderColor: t.border }]}>
        <View style={styles.topRow}>
          <Text style={[styles.countText, { color: t.text }]}>
            {count} {count === 1 ? 'song' : 'songs'} selected
          </Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable hitSlop={6} onPress={isAll ? onClear : onSelectAll}>
              <Text style={[styles.actionText, { color: t.accent2 }]}>
                {isAll ? 'Deselect all' : 'Select all'}
              </Text>
            </Pressable>
            <Pressable hitSlop={6} onPress={onClear}>
              <Text style={[styles.actionText, { color: t.sub }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable style={styles.btn} onPress={handlePlay}>
            <View style={[styles.btnIcon, { backgroundColor: t.accent + '22' }]}>
              <Ionicons name="play" size={18} color={t.accent2} />
            </View>
            <Text style={[styles.btnLabel, { color: t.text }]}>Play</Text>
          </Pressable>

          <Pressable style={styles.btn} onPress={handleQueue}>
            <View style={[styles.btnIcon, { backgroundColor: t.surface }]}>
              <Ionicons name="list" size={18} color={t.text} />
            </View>
            <Text style={[styles.btnLabel, { color: t.text }]}>Queue</Text>
          </Pressable>

          <Pressable style={styles.btn} onPress={() => setPlaylistModal(true)}>
            <View style={[styles.btnIcon, { backgroundColor: t.surface }]}>
              <Ionicons name="add" size={18} color={t.text} />
            </View>
            <Text style={[styles.btnLabel, { color: t.text }]}>Playlist</Text>
          </Pressable>

          <Pressable style={styles.btn} onPress={handleDelete}>
            <View style={[styles.btnIcon, { backgroundColor: t.danger + '22' }]}>
              <Ionicons name="trash-outline" size={18} color={t.danger} />
            </View>
            <Text style={[styles.btnLabel, { color: t.danger }]}>Delete</Text>
          </Pressable>
        </View>
      </View>

      <Modal visible={playlistModal} transparent animationType="slide" onRequestClose={() => setPlaylistModal(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPlaylistModal(false)} />
        <View style={[styles.sheet, { backgroundColor: t.card }]}>
          <Text style={[styles.sheetTitle, { color: t.text }]}>Add {count} songs to playlist</Text>
          <ScrollView style={{ maxHeight: 350 }}>
            <Pressable style={styles.sheetItem} onPress={handleCreatePlaylist}>
              <Ionicons name="add" size={22} color={t.accent2} />
              <Text style={[styles.sheetItemText, { color: t.accent2, fontWeight: '700' }]}>New playlist…</Text>
            </Pressable>
            {playlists.map((p) => (
              <Pressable key={p.id} style={styles.sheetItem} onPress={() => handleAddToPlaylist(p.id)}>
                <Ionicons name="musical-notes-outline" size={20} color={t.text} />
                <Text style={[styles.sheetItemText, { color: t.text }]}>
                  {p.name} ({p.trackIds.length})
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    bottom: 58,
    left: 12,
    right: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ffffff14',
  },
  countText: { fontWeight: '700', fontSize: 13 },
  actionText: { fontSize: 13, fontWeight: '600' },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 8,
  },
  btn: { alignItems: 'center' },
  btnIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  btnLabel: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  backdrop: { flex: 1, backgroundColor: '#0008' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 28, paddingTop: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '700', paddingHorizontal: 20, marginBottom: 12 },
  sheetItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  sheetItemText: { fontSize: 15, marginLeft: 14 },
});
