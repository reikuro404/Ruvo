import TrackPlayer from 'react-native-track-player';
import { useLibrary } from './store/library';
import { useSettings } from './store/settings';
import { controller } from './player/controller';
import { applyProgressInterval } from './player/service';
import { applyEq, watchEqSettings } from './player/eq';
import { randomSelfTest } from './player/random';

let dataLoaded: Promise<void> | null = null;
/** Settings + library from disk. Safe to call many times. */
export function ensureLoaded() {
  if (!dataLoaded) dataLoaded = Promise.all([useSettings.getState().load(), useLibrary.getState().load()]).then(() => {});
  return dataLoaded;
}

let playerReady: Promise<void> | null = null;
/** Start the audio service once and restore the last session. */
export function ensurePlayer() {
  if (!playerReady) {
    playerReady = (async () => {
      await ensureLoaded();
      try {
        await TrackPlayer.setupPlayer({ autoHandleInterruptions: true, minBuffer: 15, maxBuffer: 50 });
      } catch (e: any) {
        if (!String(e?.message ?? e).includes('already')) throw e;
      }
      console.log('[ruvo] random source:', randomSelfTest());
      await applyProgressInterval();
      await controller.restore().catch((e) => console.warn('restore', e));
      await applyEq();
      watchEqSettings();
    })();
    playerReady.catch(() => {
      playerReady = null;
    });
  }
  return playerReady;
}
