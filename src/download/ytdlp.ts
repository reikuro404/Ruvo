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
  return false;
}

function timeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
    p.then((v) => (clearTimeout(t), resolve(v)), (e) => (clearTimeout(t), reject(e)));
  });
}

let updating: Promise<void> | null = null;

/** Update yt-dlp stub (bundled Python removed for lightweight builds). */
export function updateYtdlp(_force = false): Promise<void> {
  return Promise.resolve();
}

/** Download via yt-dlp stub. */
export async function ytdlpDownload(_videoId: string, _dir: string): Promise<{ path: string; ext: string }> {
  throw new Error('yt-dlp is not available');
}
