/**
 * Crypto-quality random integers.
 *
 * On the phone, `crypto.getRandomValues` is backed by the OS secure random source
 * (polyfilled by react-native-get-random-values). In tests it is Node's WebCrypto.
 * We use rejection sampling so every value in [0, n) is exactly equally likely
 * (a plain `x % n` is slightly biased).
 */
export type RandomInt = (n: number) => number;

// On the phone: bytes straight from the OS secure random generator (SecureRandom / SecRandomCopyBytes)
// via expo-crypto. Elsewhere (unit tests): WebCrypto.
let nativeBytes: ((n: number) => Uint8Array) | null = null;
try {
  const ec = require('expo-crypto');
  if (typeof ec?.getRandomBytes === 'function') {
    const probe = ec.getRandomBytes(4);
    if (probe && probe.length === 4) nativeBytes = ec.getRandomBytes;
  }
} catch {
  nativeBytes = null;
}

let pool: Uint8Array = new Uint8Array(0);
let poolPos = 0;
function refill() {
  if (nativeBytes) {
    pool = nativeBytes(256);
  } else {
    const c: any = (globalThis as any).crypto;
    if (!c || typeof c.getRandomValues !== 'function') throw new Error('No secure random source available');
    pool = new Uint8Array(256);
    c.getRandomValues(pool);
  }
  poolPos = 0;
}

function u32(): number {
  if (poolPos + 4 > pool.length) refill();
  const b = pool;
  const p = poolPos;
  poolPos += 4;
  return ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
}

/** Quick health check of the random source (logged at startup). */
export function randomSelfTest(): string {
  const counts = new Array(7).fill(0);
  for (let i = 0; i < 7000; i++) counts[cryptoRandomInt(7)]++;
  let chi = 0;
  for (const c of counts) chi += (c - 1000) ** 2 / 1000;
  return `rand(7) x7000 counts=${counts.join(',')} chi2=${chi.toFixed(1)} (ok if < 22.5)`;
}

/** Uniform integer in [0, n). */
export const cryptoRandomInt: RandomInt = (n: number) => {
  if (!Number.isInteger(n) || n <= 0) throw new Error(`randomInt: bad range ${n}`);
  if (n === 1) return 0;
  const RANGE = 0x100000000; // 2^32
  const limit = RANGE - (RANGE % n); // largest multiple of n below 2^32
  let x = u32();
  while (x >= limit) x = u32();
  return x % n;
};

/** In-place Fisher–Yates (Durstenfeld) shuffle of arr[from..end). */
export function fisherYates<T>(arr: T[], rand: RandomInt = cryptoRandomInt, from = 0): T[] {
  for (let i = arr.length - 1; i > from; i--) {
    const j = from + rand(i - from + 1); // j in [from, i]
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}
