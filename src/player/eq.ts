import { Platform } from 'react-native';
import { RuvoNative, EqInfo } from '../../modules/ruvo-native';
import { getSettings, useSettings } from '../store/settings';

export const eqAvailable = Platform.OS === 'android' && !!RuvoNative;

let info: EqInfo | null = null;
export async function getEqInfo(): Promise<EqInfo | null> {
  if (!eqAvailable) return null;
  info = await RuvoNative!.eqInit();
  return info;
}

/** Push the saved equalizer settings to the audio session. */
export async function applyEq() {
  if (!eqAvailable) return;
  try {
    const s = getSettings();
    if (!info) info = await RuvoNative!.eqInit();
    if (!info?.supported) return;
    const n = info.bands?.length ?? 0;
    const levels = Array.from({ length: n }, (_, i) => s.eqLevels[i] ?? 0);
    await RuvoNative!.eqApply(s.eqEnabled, levels, s.bassBoost);
  } catch (e) {
    console.warn('eq', e);
  }
}

export async function presetLevels(preset: number): Promise<number[]> {
  if (!eqAvailable) return [];
  return RuvoNative!.eqPresetLevels(preset);
}

let subscribed = false;
export function watchEqSettings() {
  if (subscribed) return;
  subscribed = true;
  useSettings.subscribe((s, p) => {
    if (s.eqEnabled !== p.eqEnabled || s.eqLevels !== p.eqLevels || s.bassBoost !== p.bassBoost) applyEq();
  });
}
