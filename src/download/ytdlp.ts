/**
 * yt-dlp running on the phone (Android only), via the native youtubedl-android library
 * (bundled Python 3.12 + yt-dlp + QuickJS). yt-dlp updates itself from its GitHub releases
 * at app start (at most once a day), so YouTube changes are picked up without a new APK.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RuvoNative } from '../../modules/ruvo-native';

const KEY = 'ruvo.ytdlp.updatedAt';
const DAY = 24 * 60 * 60 * 1000;

export function ytdlpAvailable(): boolean {
  return Platform.OS === 'android' && typeof (RuvoNative as any)?.ytdlpDownload === 'function';
}

function timeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
    p.then((v) => (clearTimeout(t), resolve(v)), (e) => (clearTimeout(t), reject(e)));
  });
}

let updating: Promise<void> | null = null;

/** Update yt-dlp if the last successful update is older than a day (or `force`). Never throws. */
export function updateYtdlp(force = false): Promise<void> {
  if (!ytdlpAvailable()) return Promise.resolve();
  if (updating) return updating;
  updating = (async () => {
    try {
      const last = Number((await AsyncStorage.getItem(KEY)) ?? 0);
      if (!force && Date.now() - last < DAY) return;
      const r = await timeout(RuvoNative!.ytdlpUpdate(), 120000, 'yt-dlp update');
      console.log('[ruvo] yt-dlp update', r.status, r.version);
      await AsyncStorage.setItem(KEY, String(Date.now()));
    } catch (e: any) {
      console.log('[ruvo] yt-dlp update failed', String(e?.message ?? e));
    } finally {
      updating = null;
    }
  })();
  return updating;
}

/** Download the best m4a audio for a video into `dir`. Returns the file path. Throws with yt-dlp's error. */
export async function ytdlpDownload(videoId: string, dir: string): Promise<{ path: string; ext: string }> {
  if (!ytdlpAvailable()) throw new Error('not available');
  // The yt-dlp inside the APK is older than YouTube's latest changes: make sure it has updated once.
  const last = Number((await AsyncStorage.getItem(KEY)) ?? 0);
  if (!last) await updateYtdlp(true);
  else if (updating) await updating;
  try {
    return await timeout(RuvoNative!.ytdlpDownload(videoId, dir), 45000, 'yt-dlp');
  } catch (e) {
    RuvoNative!.ytdlpCancel(videoId).catch(() => {});
    throw e;
  }
}
