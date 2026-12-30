/**
 * Runs in the background with the audio service: lock screen / notification / headphone /
 * Bluetooth buttons, the widget buttons, play stats, sleep timer and crossfade.
 */
import TrackPlayer, { AppKilledPlaybackBehavior, Capability, Event, State } from 'react-native-track-player';
import { controller, usePlayerUi } from './controller';
import { lib, useLibrary } from '../store/library';
import { getSettings, useSettings } from '../store/settings';
import { getArtwork } from '../library/artwork';
import { RuvoNative } from '../../modules/ruvo-native';
import { ensureLoaded } from '../boot';

let fadeVolume = 1;
async function setVol(v: number) {
  v = Math.max(0, Math.min(1, v));
  if (Math.abs(v - fadeVolume) < 0.02) return;
  fadeVolume = v;
  await TrackPlayer.setVolume(v);
}

let lastWidget = '';
async function refreshWidget() {
  if (!RuvoNative) return;
  try {
    const active: any = await TrackPlayer.getActiveTrack();
    const { state } = await TrackPlayer.getPlaybackState();
    const playing = state === State.Playing || state === State.Buffering;
    const t = active?.trackId ? lib().byId[active.trackId] : undefined;
    const art = t ? await getArtwork(t) : null;
    const sig = `${active?.trackId}|${playing}|${art}`;
    if (sig === lastWidget) return;
    lastWidget = sig;
    await RuvoNative.updateWidget(t?.title ?? active?.title ?? 'Ruvo', t?.artist ?? active?.artist ?? 'Tap to open', art, playing);
  } catch {}
}

export async function PlaybackService() {
  await ensureLoaded();

  TrackPlayer.addEventListener(Event.RemotePlay, () => TrackPlayer.play());
  TrackPlayer.addEventListener(Event.RemotePause, () => TrackPlayer.pause());
  TrackPlayer.addEventListener(Event.RemoteStop, () => TrackPlayer.pause());
  TrackPlayer.addEventListener(Event.RemoteNext, () => controller.next());
  TrackPlayer.addEventListener(Event.RemotePrevious, () => controller.previous());
  TrackPlayer.addEventListener(Event.RemoteSeek, (e) => TrackPlayer.seekTo(e.position));
  TrackPlayer.addEventListener(Event.RemoteJumpForward, async (e) => {
    const { position } = await TrackPlayer.getProgress();
    await TrackPlayer.seekTo(position + (e.interval || 10));
  });
  TrackPlayer.addEventListener(Event.RemoteJumpBackward, async (e) => {
    const { position } = await TrackPlayer.getProgress();
    await TrackPlayer.seekTo(Math.max(0, position - (e.interval || 10)));
  });

  // Phone calls / other apps taking audio focus
  let pausedByDuck = false;
  TrackPlayer.addEventListener(Event.RemoteDuck, async (e) => {
    if (e.paused) {
      const { state } = await TrackPlayer.getPlaybackState();
      pausedByDuck = state === State.Playing;
      await TrackPlayer.pause();
    } else if (e.permanent) {
      pausedByDuck = false;
      await TrackPlayer.pause();
    } else if (pausedByDuck) {
      pausedByDuck = false;
      await TrackPlayer.play();
    }
  });

  TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, async (e) => {
    const ui = usePlayerUi.getState();
    if (ui.sleepEndOfTrack && e.lastTrack) {
      usePlayerUi.setState({ sleepEndOfTrack: false, sleepAt: null });
      await TrackPlayer.pause();
    }
    const id = (e.track as any)?.trackId as string | undefined;
    await controller.onActiveTrackChanged(e.index, id);
    if (id) {
      lib().markPlayed(id);
      // fill in album art for the lock screen / notification
      const t = lib().byId[id];
      if (t && !t.artwork && e.index !== undefined) {
        const art = await getArtwork(t);
        if (art) {
          try {
            const idx = await TrackPlayer.getActiveTrackIndex();
            if (idx === e.index) await TrackPlayer.updateMetadataForTrack(e.index, { artwork: art });
          } catch {}
        }
      }
    }
    // crossfade: start the new song quiet and fade it in (see progress handler)
    if (getSettings().crossfadeSec > 0 && e.lastTrack) await setVol(0.15);
    else await setVol(1);
    refreshWidget();
  });

  TrackPlayer.addEventListener(Event.PlaybackState, () => refreshWidget());

  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => controller.onQueueEnded());

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, async ({ position, duration }) => {
    const ui = usePlayerUi.getState();
    // Sleep timer: fade out over the last 10 s, then pause.
    if (ui.sleepAt) {
      const left = (ui.sleepAt - Date.now()) / 1000;
      if (left <= 0) {
        usePlayerUi.setState({ sleepAt: null });
        await TrackPlayer.pause();
        await setVol(1);
        return;
      }
      if (left < 10) {
        await setVol(left / 10);
        return;
      }
    }
    const cf = getSettings().crossfadeSec;
    if (cf > 0 && duration > cf * 2.5) {
      const remaining = duration - position;
      if (remaining <= cf) await setVol(Math.max(0.1, remaining / cf));
      else if (position < cf) await setVol(Math.min(1, 0.15 + (position / cf) * 0.85));
      else await setVol(1);
    } else if (fadeVolume !== 1) {
      await setVol(1);
    }
  });

  // Keep the progress tick fast enough for smooth fades
  useSettings.subscribe((s, prev) => {
    if (s.crossfadeSec !== prev.crossfadeSec) applyProgressInterval();
  });

  // Home-screen widget buttons (Android)
  RuvoNative?.addListener('onWidgetAction', ({ action }) => {
    if (action === 'playPause') controller.togglePlay();
    else if (action === 'next') controller.next();
    else if (action === 'previous') controller.previous();
  });

  // keep the widget's song list fresh when the library changes
  useLibrary.subscribe((s, prev) => {
    if (s.byId !== prev.byId) lastWidget = '';
  });
}

export const currentOptions = {
  android: { appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback },
  capabilities: [Capability.Play, Capability.Pause, Capability.SkipToNext, Capability.SkipToPrevious, Capability.SeekTo, Capability.Stop],
  compactCapabilities: [Capability.SkipToPrevious, Capability.Play, Capability.Pause, Capability.SkipToNext],
  notificationCapabilities: [Capability.Play, Capability.Pause, Capability.SkipToNext, Capability.SkipToPrevious, Capability.SeekTo],
  progressUpdateEventInterval: 1,
};

export async function applyProgressInterval() {
  await TrackPlayer.updateOptions({ ...currentOptions, progressUpdateEventInterval: getSettings().crossfadeSec > 0 ? 0.5 : 1 });
}
