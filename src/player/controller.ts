/**
 * Queue brain. Owns: the current list ("context"), shuffle and repeat.
 * The audio engine (react-native-track-player) just plays whatever queue we hand it.
 *
 * Shuffle ON: the audio queue is exactly the current shuffle round (see shuffle.ts).
 *   With repeat-all, when the last song of a round starts we append the next round
 *   (built so it can't start with that last song). When playback crosses into it, the old
 *   round is removed. So rounds flow gaplessly and the no-repeat rules always hold.
 * Shuffle OFF: the audio queue is the list in its normal order; repeat-all loops the queue.
 */
import TrackPlayer, { RepeatMode as TPRepeat, State, Track as TPTrack } from 'react-native-track-player';
import { create } from 'zustand';
import { ShuffleEngine } from './shuffle';
import { lib, useLibrary } from '../store/library';
import { getSettings, useSettings } from '../store/settings';
import { readJSON, writeJSON } from '../store/persist';
import type { RepeatMode, Track } from '../types';

export type PlayerUi = {
  activeTrackId: string | null;
  isPreview: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  contextLabel: string;
  round: number; // shuffle round number
  sleepAt: number | null; // epoch ms
  sleepEndOfTrack: boolean;
  playbackRate: number; // 0.5 .. 2.0
};

export const usePlayerUi = create<PlayerUi>(() => ({
  activeTrackId: null,
  isPreview: false,
  shuffle: false,
  repeat: 'all',
  contextLabel: '',
  round: 0,
  sleepAt: null,
  sleepEndOfTrack: false,
  playbackRate: 1.0,
}));

type Context = { ids: string[]; label: string; isAll?: boolean };

/** Logs queue/round changes to the console (adb logcat). */
const DEBUG_QUEUE = __DEV__;

class Controller {
  engine = new ShuffleEngine();
  context: Context = { ids: [], label: '' };
  /** shuffle mode: the next round already appended to the audio queue */
  pending: string[] | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  /** Run queue operations one at a time so events and taps never interleave. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn);
    this.chain = p.catch(() => {});
    return p;
  }

  get shuffle() {
    return usePlayerUi.getState().shuffle;
  }
  get repeat() {
    return usePlayerUi.getState().repeat;
  }

  toTP(id: string): TPTrack | null {
    const t = lib().byId[id];
    if (!t) return null;
    return {
      url: t.uri,
      title: t.title,
      artist: t.artist,
      album: t.album,
      duration: t.duration || undefined,
      artwork: t.artwork || undefined,
      trackId: t.id,
    } as TPTrack;
  }
  private many(ids: string[]): TPTrack[] {
    return ids.map((id) => this.toTP(id)).filter(Boolean) as TPTrack[];
  }

  private async applyRepeatToEngine() {
    const r = this.repeat;
    let mode = TPRepeat.Off;
    if (r === 'one') mode = TPRepeat.Track;
    else if (r === 'all' && !this.shuffle) mode = TPRepeat.Queue;
    await TrackPlayer.setRepeatMode(mode);
  }

  /** Play a list. index = song tapped; omitted + shuffle = "shuffle all". */
  playList(ids: string[], index?: number, opts: { label?: string; shuffle?: boolean; isAll?: boolean } = {}) {
    return this.serial(async () => {
      const valid = ids.filter((id) => lib().byId[id]);
      if (!valid.length) return;
      this.context = { ids: valid, label: opts.label ?? '', isAll: opts.isAll };
      const shuffle = opts.shuffle ?? this.shuffle;
      usePlayerUi.setState({ shuffle, contextLabel: this.context.label, isPreview: false });
      this.pending = null;
      const startId = index !== undefined ? ids[index] : undefined;
      if (shuffle) {
        this.engine.start(valid, startId && lib().byId[startId] ? startId : undefined);
        usePlayerUi.setState({ round: this.engine.roundNumber, activeTrackId: this.engine.current });
        await TrackPlayer.setQueue(this.many(this.engine.round as string[]));
        await TrackPlayer.skip(0);
      } else {
        await TrackPlayer.setQueue(this.many(valid));
        const at = startId ? Math.max(0, valid.indexOf(startId)) : 0;
        usePlayerUi.setState({ activeTrackId: valid[at] ?? null });
        await TrackPlayer.skip(at);
      }
      await this.applyRepeatToEngine();
      await TrackPlayer.play();
      await this.maybeAppendNextRound();
      this.save();
    });
  }

  toggleShuffle() {
    return this.serial(async () => {
      const turnOn = !this.shuffle;
      usePlayerUi.setState({ shuffle: turnOn });
      useSettings.getState().set({ shuffle: turnOn });
      const active = await TrackPlayer.getActiveTrack();
      const idx = await TrackPlayer.getActiveTrackIndex();
      const curId = (active as any)?.trackId as string | undefined;
      if (!curId || idx === undefined) {
        await this.applyRepeatToEngine();
        return;
      }
      if (!this.context.ids.length) this.context = { ids: [curId], label: '' };
      this.pending = null;
      await TrackPlayer.removeUpcomingTracks();
      if (idx > 0) await TrackPlayer.remove(Array.from({ length: idx }, (_, i) => i));
      if (turnOn) {
        this.engine.start(this.context.ids, curId);
        usePlayerUi.setState({ round: this.engine.roundNumber });
        await TrackPlayer.add(this.many(this.engine.upcoming()));
      } else {
        const ids = this.context.ids;
        const k = ids.indexOf(curId);
        if (k >= 0) {
          await TrackPlayer.add(this.many(ids.slice(k + 1)));
          const before = this.many(ids.slice(0, k));
          if (before.length) await TrackPlayer.add(before, 0);
        }
      }
      await this.applyRepeatToEngine();
      await this.maybeAppendNextRound();
      this.save();
    });
  }

  cycleRepeat() {
    const order: RepeatMode[] = ['all', 'one', 'off'];
    const next = order[(order.indexOf(this.repeat) + 1) % order.length];
    return this.setRepeat(next);
  }

  setRepeat(mode: RepeatMode) {
    return this.serial(async () => {
      usePlayerUi.setState({ repeat: mode });
      useSettings.getState().set({ repeat: mode });
      await this.applyRepeatToEngine();
      if (this.shuffle && mode !== 'all' && this.pending) await this.dropPending();
      await this.maybeAppendNextRound();
    });
  }

  private async dropPending() {
    if (!this.pending) return;
    const queue = await TrackPlayer.getQueue();
    const start = this.engine.size;
    const idx = [];
    for (let i = start; i < queue.length; i++) idx.push(i);
    this.pending = null;
    if (idx.length) await TrackPlayer.remove(idx);
  }

  /** Shuffle + repeat-all: when the round's last song is playing, queue the next round. */
  private async maybeAppendNextRound() {
    if (!this.shuffle || this.repeat !== 'all' || this.pending) return;
    if (!this.engine.size || !this.engine.isRoundOver()) return;
    this.pending = this.engine.peekNextRound();
    if (DEBUG_QUEUE) console.log('[ruvo] round', this.engine.roundNumber, (this.engine.round as string[]).map((id) => lib().byId[id]?.title).join(' > '), '|| next', this.pending.map((id) => lib().byId[id]?.title).join(' > '));
    await TrackPlayer.add(this.many(this.pending));
  }

  /** Called by the playback service whenever the audio engine moves to another song. */
  onActiveTrackChanged(index: number | undefined, trackId?: string) {
    return this.serial(async () => {
      const a: any = trackId ? { trackId } : await TrackPlayer.getActiveTrack();
      const activeId = (a?.trackId as string | undefined) ?? null;
      usePlayerUi.setState({ activeTrackId: activeId });

      if (usePlayerUi.getState().isPreview) return;

      if (DEBUG_QUEUE) {
        const q = await TrackPlayer.getQueue();
        console.log('[ruvo] active', index, a?.title, 'queue', q.length, 'round', this.engine.roundNumber, 'pos', this.engine.position, 'pending', !!this.pending);
      }
      if (index === undefined || !this.shuffle) return;
      const size = this.engine.size;
      if (this.pending && index >= size) {
        const finished = size;
        this.engine.startNextRound(this.pending);
        this.pending = null;
        usePlayerUi.setState({ round: this.engine.roundNumber });
        await TrackPlayer.remove(Array.from({ length: finished }, (_, i) => i));
        this.engine.setPosition(index - finished);
      } else {
        this.engine.setPosition(index);
      }

      // Self-heal if TrackPlayer queue and ShuffleEngine ever drifted out of sync
      if (activeId && this.engine.current !== activeId) {
        const actualIdx = (this.engine.round as string[]).indexOf(activeId);
        if (actualIdx !== -1) {
          this.engine.setPosition(actualIdx);
        } else if (this.context.ids.includes(activeId)) {
          this.pending = null;
          this.engine.start(this.context.ids, activeId);
          usePlayerUi.setState({ round: this.engine.roundNumber });
        }
      }

      await this.maybeAppendNextRound();
      this.save();
    });
  }

  /** Play an online preview stream without overwriting the user's saved library context. */
  playPreview(item: { title: string; artist: string; url: string; artwork?: string; duration?: number; headers?: Record<string, string> }) {
    return this.serial(async () => {
      this.pending = null;
      usePlayerUi.setState({ isPreview: true, activeTrackId: null, contextLabel: 'Online Preview' });
      await TrackPlayer.setRepeatMode(TPRepeat.Off);
      await TrackPlayer.setQueue([
        {
          url: item.url,
          title: item.title,
          artist: item.artist,
          artwork: item.artwork,
          duration: item.duration || undefined,
          headers: item.headers,
        } as TPTrack,
      ]);
      await TrackPlayer.skip(0);
      await TrackPlayer.play();
    });
  }

  /** Queue ran out (repeat off, or something went wrong). With shuffle + repeat-all start a new round. */
  onQueueEnded() {
    return this.serial(async () => {
      if (this.shuffle && this.repeat === 'all' && this.engine.size) {
        this.pending = null;
        const next = this.engine.startNextRound();
        usePlayerUi.setState({ round: this.engine.roundNumber });
        await TrackPlayer.setQueue(this.many(next));
        await TrackPlayer.play();
      }
    });
  }

  async next() {
    try {
      await TrackPlayer.skipToNext();
    } catch {
      if (this.repeat === 'off') await TrackPlayer.pause();
    }
  }

  async previous() {
    const { position } = await TrackPlayer.getProgress();
    if (position > 3) return TrackPlayer.seekTo(0);
    try {
      await TrackPlayer.skipToPrevious();
    } catch {
      await TrackPlayer.seekTo(0);
    }
  }

  async togglePlay() {
    const { state } = await TrackPlayer.getPlaybackState();
    if (state === State.Playing || state === State.Buffering) await TrackPlayer.pause();
    else {
      const q = await TrackPlayer.getQueue();
      if (!q.length) {
        const all = lib().songs.map((s) => s.id);
        if (all.length) await this.playList(all, undefined, { label: 'All songs', shuffle: this.shuffle, isAll: true });
        return;
      }
      await TrackPlayer.play();
    }
  }

  /** Jump to an entry of the current audio queue (from the queue screen). */
  skipTo(index: number) {
    return this.serial(async () => {
      if (this.shuffle) {
        const queue = await TrackPlayer.getQueue();
        const id = (queue[index] as any)?.trackId;
        const cur = await TrackPlayer.getActiveTrackIndex();
        if (id && cur !== undefined && index < this.engine.size && index !== cur) {
          if (index > cur + 1) {
            // move it to "next" so the songs between are not skipped (they stay unplayed)
            this.engine.jumpTo(id);
            await TrackPlayer.move(index, cur + 1);
            await TrackPlayer.skip(cur + 1);
            this.engine.setPosition(cur + 1);
            await TrackPlayer.play();
            return;
          } else if (index < cur) {
            // replay an already-played song at the current slot without replaying songs in between
            this.engine.jumpTo(id);
            await TrackPlayer.move(index, cur);
            await TrackPlayer.skip(cur);
            this.engine.setPosition(cur);
            await TrackPlayer.play();
            return;
          }
        }
      }
      await TrackPlayer.skip(index);
      await TrackPlayer.play();
    });
  }

  /** "Play next": right after the current song. */
  playNext(id: string) {
    return this.serial(async () => {
      const tp = this.toTP(id);
      const cur = await TrackPlayer.getActiveTrackIndex();
      if (!tp) return;
      if (cur === undefined) {
        await TrackPlayer.setQueue([tp]);
        await TrackPlayer.play();
        this.context = { ids: [id], label: '' };
        if (this.shuffle) this.engine.start([id], id);
        return;
      }
      if (!this.context.ids.includes(id)) this.context.ids.push(id);
      if (this.shuffle) {
        const old = this.engine.round.indexOf(id);
        if (old === this.engine.position) return; // already playing right now
        if (old !== -1) await TrackPlayer.remove(old);
        if (this.pending) await this.dropPending();
        this.engine.insertNext(id);
        await TrackPlayer.add(tp, this.engine.position + 1);
      } else {
        await TrackPlayer.add(tp, cur + 1);
      }
      this.save();
    });
  }

  /** "Add to queue": shuffle on = random spot in the unplayed part; off = the end. */
  async addToQueue(ids: string[]) {
    const cur = await TrackPlayer.getActiveTrackIndex();
    if (cur === undefined) return this.playList(ids, 0, { label: 'Queue' });
    return this.serial(async () => {
      const valid = ids.filter((id) => lib().byId[id]);
      this.context.ids.push(...valid.filter((id) => !this.context.ids.includes(id)));
      if (this.shuffle) {
        if (this.pending) await this.dropPending();
        for (const { id, index } of this.engine.insertRandom(valid)) {
          await TrackPlayer.add(this.toTP(id)!, index);
        }
      } else {
        await TrackPlayer.add(this.many(valid));
      }
      this.save();
    });
  }

  /** New songs arrived in the library (e.g. a finished download). */
  onLibraryAdded(ids: string[]) {
    if (!this.context.isAll) return Promise.resolve();
    return this.addToQueue(ids);
  }

  /** A song was deleted from the library. */
  onLibraryRemoved(id: string) {
    return this.serial(async () => {
      this.context.ids = this.context.ids.filter((x) => x !== id);
      const queue = await TrackPlayer.getQueue();
      const cur = await TrackPlayer.getActiveTrackIndex();
      const idx = queue.findIndex((q: any) => q.trackId === id);
      if (idx !== -1 && idx !== cur) {
        if (this.shuffle) {
          if (this.pending) await this.dropPending();
          this.engine.remove(id);
        }
        await TrackPlayer.remove(idx);
      }
    });
  }

  // ---------- sleep timer ----------
  setSleep(minutes: number | null, endOfTrack = false) {
    usePlayerUi.setState({ sleepAt: minutes ? Date.now() + minutes * 60000 : null, sleepEndOfTrack: endOfTrack });
  }

  // ---------- playback speed ----------
  async setPlaybackRate(rate: number) {
    usePlayerUi.setState({ playbackRate: rate });
    try {
      await TrackPlayer.setRate(rate);
    } catch {}
  }

  // ---------- persistence ----------
  private saveTimer: any = null;
  save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      try {
        const idx = await TrackPlayer.getActiveTrackIndex();
        const active: any = await TrackPlayer.getActiveTrack();
        const { position } = await TrackPlayer.getProgress();
        writeJSON('session.json', {
          context: this.context,
          engine: this.engine.toJSON(),
          shuffle: this.shuffle,
          index: idx ?? 0,
          trackId: active?.trackId ?? null,
          position,
        });
      } catch {}
    }, 1500);
  }

  /** Put the last session back in the queue (paused) after the app starts. */
  async restore() {
    const s = await readJSON<any>('session.json', null);
    const settings = getSettings();
    usePlayerUi.setState({ shuffle: settings.shuffle, repeat: settings.repeat });
    await this.applyRepeatToEngine();
    if (!s || !s.trackId || !lib().byId[s.trackId]) return;
    this.context = { ...s.context, ids: (s.context?.ids ?? []).filter((id: string) => lib().byId[id]) };
    usePlayerUi.setState({ contextLabel: this.context.label, activeTrackId: s.trackId });
    if (this.shuffle && s.engine) {
      this.engine.restore({ ...s.engine, order: s.engine.order.filter((id: string) => lib().byId[id]) });
      const at = this.engine.round.indexOf(s.trackId);
      if (at === -1) this.engine.start(this.context.ids, s.trackId);
      else this.engine.setPosition(at);
      await TrackPlayer.setQueue(this.many(this.engine.round as string[]));
      await TrackPlayer.skip(this.engine.position);
    } else {
      const ids = this.context.ids.length ? this.context.ids : [s.trackId];
      await TrackPlayer.setQueue(this.many(ids));
      await TrackPlayer.skip(Math.max(0, ids.indexOf(s.trackId)));
    }
    if (s.position > 1) await TrackPlayer.seekTo(s.position);
    await this.maybeAppendNextRound();
  }
}

export const controller = new Controller();

export function currentTrackFromTP(t: TPTrack | undefined | null): Track | undefined {
  const id = (t as any)?.trackId;
  return id ? useLibrary.getState().byId[id] : undefined;
}
