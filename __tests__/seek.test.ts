import { clamp, effectiveDuration, fractionOf, seekSettled, shownPosition, valueFromX, SEEK_HOLD_MS } from '../src/player/seek';

describe('seek math', () => {
  test('valueFromX maps finger position to a time and clamps', () => {
    expect(valueFromX(0, 300, 0, 240)).toBe(0);
    expect(valueFromX(150, 300, 0, 240)).toBe(120);
    expect(valueFromX(300, 300, 0, 240)).toBe(240);
    expect(valueFromX(-40, 300, 0, 240)).toBe(0);
    expect(valueFromX(999, 300, 0, 240)).toBe(240);
  });
  test('valueFromX snaps to step', () => {
    expect(valueFromX(101, 300, 0, 12, 1)).toBe(4);
    expect(valueFromX(150, 300, -1500, 1500, 50)).toBe(0);
  });
  test('valueFromX is safe with no width or an empty range', () => {
    expect(valueFromX(10, 0, 0, 240)).toBe(0);
    expect(valueFromX(10, 300, 5, 5)).toBe(5);
  });
  test('fractionOf / clamp', () => {
    expect(fractionOf(60, 0, 240)).toBe(0.25);
    expect(fractionOf(500, 0, 240)).toBe(1);
    expect(fractionOf(1, 0, 0)).toBe(0);
    expect(clamp(NaN, 0, 1)).toBe(0);
  });
});

describe('duration fallback', () => {
  test('uses the player duration when it knows it', () => {
    expect(effectiveDuration(213.4, 200)).toBe(213.4);
  });
  test('falls back to the library duration when the player reports 0', () => {
    expect(effectiveDuration(0, 245)).toBe(245);
    expect(effectiveDuration(undefined, 245)).toBe(245);
  });
  test('0 when nobody knows', () => {
    expect(effectiveDuration(0, 0)).toBe(0);
    expect(effectiveDuration(NaN, undefined)).toBe(0);
  });
});

describe('hold the seek target until the player catches up', () => {
  const pending = { target: 120, at: 1000 };
  test('shows the target while the poll still returns the old position', () => {
    expect(shownPosition(10, pending, 1200)).toBe(120);
    expect(seekSettled(10, pending, 1200)).toBe(false);
  });
  test('switches to the real position once it is near the target', () => {
    expect(shownPosition(120.4, pending, 1600)).toBe(120.4);
    expect(seekSettled(120.4, pending, 1600)).toBe(true);
  });
  test('gives up after the hold time', () => {
    expect(shownPosition(10, pending, 1000 + SEEK_HOLD_MS + 1)).toBe(10);
    expect(seekSettled(10, pending, 1000 + SEEK_HOLD_MS + 1)).toBe(true);
  });
  test('no pending seek: plain position', () => {
    expect(shownPosition(33, null, 0)).toBe(33);
  });
});
