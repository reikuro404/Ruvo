/**
 * Pure helpers for the seek bar / sliders (no React, no native code) so they can be unit-tested.
 */

export function clamp(v: number, lo: number, hi: number): number {
  if (!isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

/** Position of `value` along [min, max] as 0..1. */
export function fractionOf(value: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  return clamp((value - min) / (max - min), 0, 1);
}

/**
 * Value under a finger at `x` (px from the left of the usable track of `width` px).
 * Snaps to `step` when step > 0. Never leaves [min, max].
 */
export function valueFromX(x: number, width: number, min: number, max: number, step = 0): number {
  if (!(width > 0) || !(max > min)) return min;
  let v = min + clamp(x / width, 0, 1) * (max - min);
  if (step > 0) v = min + Math.round((v - min) / step) * step;
  return clamp(v, min, max);
}

/**
 * Duration to use for the seek bar. The player reports 0 while it does not know the length yet
 * (or for files it can't measure); then fall back to the length we know from the library / queue.
 */
export function effectiveDuration(playerDuration: number | undefined | null, knownDuration?: number | null): number {
  if (playerDuration && isFinite(playerDuration) && playerDuration > 0) return playerDuration;
  if (knownDuration && isFinite(knownDuration) && knownDuration > 0) return knownDuration;
  return 0;
}

export type PendingSeek = { target: number; at: number };

/** How long to keep showing the seek target while the player catches up (ms). */
export const SEEK_HOLD_MS = 2500;
/** The player counts as "caught up" when its position is within this many seconds of the target. */
export const SEEK_TOLERANCE_S = 1.5;

/**
 * Position to show right after a seek. The progress poll can still return the old position for a
 * moment after seekTo, which would make the thumb jump back and forth; hold the target until the
 * player reports a position near it (or SEEK_HOLD_MS passes).
 */
export function shownPosition(position: number, pending: PendingSeek | null, now: number): number {
  if (!pending) return position;
  if (now - pending.at > SEEK_HOLD_MS) return position;
  if (Math.abs(position - pending.target) <= SEEK_TOLERANCE_S) return position;
  return pending.target;
}

/** True once a pending seek can be dropped. */
export function seekSettled(position: number, pending: PendingSeek | null, now: number): boolean {
  if (!pending) return true;
  return now - pending.at > SEEK_HOLD_MS || Math.abs(position - pending.target) <= SEEK_TOLERANCE_S;
}
