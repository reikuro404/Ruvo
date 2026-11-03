import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { Share, Alert, Platform } from 'react-native';
import { useLibrary } from '../store/library';
import { safeFileName, normalize } from '../utils/format';
import type { Playlist, Track } from '../types';

export async function exportPlaylistM3U(playlist: Playlist): Promise<void> {
  const lib = useLibrary.getState();
  const tracks: Track[] = playlist.trackIds.map((id) => lib.byId[id]).filter(Boolean);
  if (!tracks.length) {
    Alert.alert('Empty Playlist', 'Cannot export an empty playlist.');
    return;
  }
  let content = '#EXTM3U\n';
  content += `#PLAYLIST:${playlist.name}\n`;
  for (const t of tracks) {
    const dur = Math.round(t.duration || 0);
    content += `#EXTINF:${dur},${t.artist} - ${t.title}\n`;
    content += `${t.uri}\n`;
  }
  const dir = (FileSystem.documentDirectory ?? '') + 'Playlists/';
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const fileName = safeFileName(playlist.name) + '.m3u8';
  const filePath = dir + fileName;
  await FileSystem.writeAsStringAsync(filePath, content, { encoding: FileSystem.EncodingType.UTF8 });

  try {
    await Share.share({
      title: `${playlist.name}.m3u8`,
      message: Platform.OS === 'android' ? content : undefined,
      url: filePath,
    });
  } catch (e: any) {
    Alert.alert('Exported', `Playlist saved to: ${filePath}`);
  }
}

export async function importPlaylistM3U(): Promise<void> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/x-mpegurl', 'application/x-mpegurl', 'text/*', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.length) return;
  const asset = result.assets[0];
  try {
    const text = await FileSystem.readAsStringAsync(asset.uri);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const lib = useLibrary.getState();
    const allTracks = lib.songs;
    const matchedTrackIds: string[] = [];

    let playlistName = asset.name ? asset.name.replace(/\.[^.]+$/, '') : 'Imported Playlist';

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.startsWith('#PLAYLIST:')) {
        playlistName = line.replace('#PLAYLIST:', '').trim() || playlistName;
        continue;
      }
      if (line.startsWith('#')) continue;

      const uri = line;
      const cleanUri = decodeURI(uri).toLowerCase();
      const filename = cleanUri.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || '';

      const matched = allTracks.find((t) => {
        if (t.uri && t.uri.toLowerCase().includes(cleanUri)) return true;
        if (filename && normalize(t.title).includes(normalize(filename))) return true;
        return false;
      });
      if (matched && !matchedTrackIds.includes(matched.id)) {
        matchedTrackIds.push(matched.id);
      }
    }

    if (!matchedTrackIds.length) {
      Alert.alert('No Tracks Matched', 'The playlist was read, but none of the songs were found in your local music library.');
      return;
    }

    lib.createPlaylist(playlistName, matchedTrackIds);
    Alert.alert('Playlist Imported', `Created playlist "${playlistName}" with ${matchedTrackIds.length} tracks.`);
  } catch (e: any) {
    Alert.alert('Import Failed', String(e?.message ?? e));
  }
}

