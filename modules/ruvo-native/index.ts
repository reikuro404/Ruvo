import { Platform } from 'react-native';
import { requireOptionalNativeModule, EventSubscription } from 'expo-modules-core';

export type ScannedAudio = {
  mediaId: string;
  uri: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  albumId: string | null;
  duration: number;
  path: string | null;
  folder: string;
  dateAdded: number;
  mime: string | null;
  size: number;
  trackNo: number;
};

export type EqInfo = {
  supported: boolean;
  sessionId: number;
  minLevel?: number;
  maxLevel?: number;
  bands?: { index: number; centerHz: number; level: number }[];
  presets?: string[];
  bassSupported?: boolean;
};

type NativeShape = {
  scanAudio(minDurationMs: number): Promise<ScannedAudio[]>;
  getArtwork(uri: string, key: string, size: number): Promise<string | null>;
  clearArtworkCache(): Promise<boolean>;
  saveToMusic(src: string, displayName: string, mime: string, title: string, artist: string, album: string): Promise<{ mediaId: string | null; uri: string; path: string | null }>;
  getAudioSessionId(): number;
  eqInit(): Promise<EqInfo>;
  eqApply(enabled: boolean, levels: number[], bass: number): Promise<boolean>;
  eqPresetLevels(preset: number): Promise<number[]>;
  updateWidget(title: string, artist: string, artPath: string | null, playing: boolean): Promise<boolean>;
  ytdlpVersion(): Promise<string>;
  ytdlpUpdate(): Promise<{ status: string; version: string }>;
  ytdlpDownload(videoId: string, outDir: string): Promise<{ path: string; ext: string }>;
  ytdlpCancel(videoId: string): Promise<boolean>;
  mergeFiles(partPaths: string[], destPath: string): Promise<boolean>;
  addListener(event: 'onWidgetAction', cb: (e: { action: 'playPause' | 'next' | 'previous' }) => void): EventSubscription;
};

/** Android-only native helpers. On iOS this is null and callers use the JS fallbacks. */
export const RuvoNative: NativeShape | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeShape>('RuvoNative') : null;
