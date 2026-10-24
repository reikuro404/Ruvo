import * as FileSystem from 'expo-file-system/legacy';

const dir = (FileSystem.documentDirectory ?? '') + 'ruvo-data/';
let dirReady: Promise<void> | null = null;
function ensureDir() {
  if (!dirReady) {
    dirReady = FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  }
  return dirReady;
}

export async function readJSON<T>(name: string, fallback: T): Promise<T> {
  try {
    await ensureDir();
    const info = await FileSystem.getInfoAsync(dir + name);
    if (!info.exists) return fallback;
    return JSON.parse(await FileSystem.readAsStringAsync(dir + name)) as T;
  } catch {
    return fallback;
  }
}

const timers: Record<string, ReturnType<typeof setTimeout>> = {};
const latest: Record<string, unknown> = {};

/** Debounced write so rapid changes do not hammer storage. */
export function writeJSON(name: string, value: unknown, delayMs = 400) {
  latest[name] = value;
  if (timers[name]) clearTimeout(timers[name]);
  timers[name] = setTimeout(() => {
    delete timers[name];
    flush(name);
  }, delayMs);
}

export async function flush(name: string) {
  await ensureDir();
  const tmp = dir + name + '.tmp';
  try {
    await FileSystem.writeAsStringAsync(tmp, JSON.stringify(latest[name]));
    await FileSystem.moveAsync({ from: tmp, to: dir + name });
  } catch (e) {
    console.warn('persist failed', name, e);
  }
}
