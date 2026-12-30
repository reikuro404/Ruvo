import { create } from 'zustand';
import { readJSON, writeJSON } from './persist';
import type { RepeatMode } from '../types';

export type ThemeName = 'dark' | 'amoled';
export type DownloadMode = 'device' | 'server' | 'auto';

export type Settings = {
  theme: ThemeName;
  /** 0 = gapless (no fade) */
  crossfadeSec: number;
  eqEnabled: boolean;
  eqLevels: number[]; // millibels per band
  eqPreset: number; // -1 = custom
  bassBoost: number; // 0..1000
  downloadMode: DownloadMode;
  serverUrl: string;
  serverToken: string;
  /** Ignore audio shorter than this when scanning (ringtones, notification sounds) */
  minDurationSec: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Folders ignored during scanning (e.g. WhatsApp, Voice Notes, etc.) */
  excludedFolders: string[];
  termsAccepted: boolean;
  tutorialDone: boolean;
};

export const defaultSettings: Settings = {
  theme: 'dark',
  crossfadeSec: 0,
  eqEnabled: false,
  eqLevels: [],
  eqPreset: -1,
  bassBoost: 0,
  downloadMode: 'auto',
  serverUrl: '',
  serverToken: '',
  minDurationSec: 30,
  shuffle: false,
  repeat: 'all',
  excludedFolders: ['WhatsApp', 'Telegram', 'Recordings', 'Notifications', 'Ringtones'],
  termsAccepted: false,
  tutorialDone: false,
};

type S = Settings & {
  loaded: boolean;
  load: () => Promise<void>;
  set: (patch: Partial<Settings>) => void;
};

let loading: Promise<void> | null = null;

export const useSettings = create<S>((set, get) => ({
  ...defaultSettings,
  loaded: false,
  load: () => {
    if (!loading) {
      loading = (async () => {
        const saved = await readJSON<Partial<Settings>>('settings.json', {});
        set({ ...defaultSettings, ...saved, loaded: true });
      })();
    }
    return loading;
  },
  set: (patch) => {
    set(patch);
    const { loaded, load, set: _s, ...rest } = get();
    writeJSON('settings.json', rest);
  },
}));

export const getSettings = () => useSettings.getState();
