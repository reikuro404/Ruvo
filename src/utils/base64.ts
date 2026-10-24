import { fromByteArray, toByteArray } from 'base64-js';
export const bytesToBase64 = (b: Uint8Array) => fromByteArray(b);
export const base64ToBytes = (s: string) => toByteArray(s);
