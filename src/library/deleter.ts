import { Alert, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { RuvoNative } from '../../modules/ruvo-native';
import { useLibrary } from '../store/library';
import { controller } from '../player/controller';

export function deleteTracksWithPrompt(trackIds: string[], onDone?: () => void) {
  if (!trackIds.length) return;
  const count = trackIds.length;
  const title = count === 1 ? 'Delete song?' : `Delete ${count} songs?`;
  const message =
    count === 1
      ? 'This song will be permanently deleted from your device.'
      : `These ${count} songs will be permanently deleted from your device.`;

  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: async () => {
        await executeDelete(trackIds);
        onDone?.();
      },
    },
  ]);
}

export async function executeDelete(trackIds: string[]) {
  const lib = useLibrary.getState();
  for (const id of trackIds) {
    controller.onLibraryRemoved(id).catch(() => {});
    const t = lib.byId[id];
    if (t?.uri) {
      if (Platform.OS === 'android' && RuvoNative?.deleteAudio) {
        try {
          await RuvoNative.deleteAudio(t.uri, t.folder ? `${t.folder}/${t.title}` : null);
        } catch {}
      }
      try {
        await FileSystem.deleteAsync(t.uri, { idempotent: true });
      } catch {}
    }
  }
  lib.removeTracks(trackIds);
}
