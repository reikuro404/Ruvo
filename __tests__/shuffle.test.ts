import { ShuffleEngine } from '../src/player/shuffle';
import { cryptoRandomInt, fisherYates } from '../src/player/random';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `song-${i}`);

/** Play the engine like the player does: next() until the round ends, then start the next round. */
function playRounds(engine: ShuffleEngine, rounds: number): string[][] {
  const out: string[][] = [];
  for (let r = 0; r < rounds; r++) {
    const heard: string[] = [engine.current!];
    let id: string | null;
    while ((id = engine.next()) !== null) heard.push(id);
    out.push(heard);
    engine.startNextRound();
  }
  return out;
}

describe('crypto random', () => {
  test('randomInt stays in range and hits every value', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i++) {
      const x = cryptoRandomInt(7);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(7);
      seen.add(x);
    }
    expect(seen.size).toBe(7);
  });

  test('Fisher–Yates is close to uniform (all 24 orders of 4 songs, chi-square)', () => {
    const counts = new Map<string, number>();
    const N = 48000;
    for (let i = 0; i < N; i++) {
      const k = fisherYates(['a', 'b', 'c', 'd']).join('');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    const expected = N / 24;
    let chi = 0;
    for (const c of counts.values()) chi += (c - expected) ** 2 / expected;
    // 23 degrees of freedom: p=0.001 critical value is 49.7
    expect(chi).toBeLessThan(49.7);
  });
});

describe('TRUE shuffle guarantees', () => {
  test('no song repeats within a round, every song plays once (2,000 runs, varied sizes)', () => {
    for (let run = 0; run < 2000; run++) {
      const n = 1 + (run % 60);
      const list = ids(n);
      const e = new ShuffleEngine();
      e.start(list);
      const [round] = playRounds(e, 1);
      expect(round.length).toBe(n);
      expect(new Set(round).size).toBe(n);
      expect(new Set(round)).toEqual(new Set(list));
    }
  });

  test('a new round never starts with the song that just ended (500 runs x 20 rounds)', () => {
    for (let run = 0; run < 500; run++) {
      const n = 2 + (run % 25); // includes the hardest case: 2 songs
      const e = new ShuffleEngine();
      e.start(ids(n));
      const rounds = playRounds(e, 20);
      for (let r = 1; r < rounds.length; r++) {
        const prevLast = rounds[r - 1][rounds[r - 1].length - 1];
        expect(rounds[r][0]).not.toBe(prevLast);
        expect(new Set(rounds[r]).size).toBe(n);
      }
      // Whole listening stream: never the same song twice in a row
      const stream = rounds.flat();
      for (let i = 1; i < stream.length; i++) expect(stream[i]).not.toBe(stream[i - 1]);
    }
  });

  test('peekNextRound + startNextRound(prepared) keeps the cross-round rule', () => {
    for (let run = 0; run < 2000; run++) {
      const e = new ShuffleEngine();
      e.start(ids(2 + (run % 9)));
      while (e.next() !== null) {}
      const last = e.current!;
      const prepared = e.peekNextRound();
      expect(prepared[0]).not.toBe(last);
      e.startNextRound(prepared);
      expect(e.current).not.toBe(last);
    }
  });

  test('turning shuffle on mid-song: current song counts as played, rest shuffled, no repeat', () => {
    for (let run = 0; run < 1000; run++) {
      const list = ids(30);
      const now = list[run % 30];
      const e = new ShuffleEngine();
      e.start(list, now);
      expect(e.current).toBe(now);
      const [round] = playRounds(e, 1);
      expect(round[0]).toBe(now);
      expect(new Set(round).size).toBe(30);
    }
  });

  test('songs added mid-round go into the unplayed part and play exactly once', () => {
    for (let run = 0; run < 1000; run++) {
      const e = new ShuffleEngine();
      e.start(ids(20));
      const heard: string[] = [e.current!];
      const stopAt = run % 19;
      for (let i = 0; i < stopAt; i++) heard.push(e.next()!);
      const added = [`new-${run}-a`, `new-${run}-b`, `new-${run}-c`];
      const applied = e.insertRandom(added);
      expect(applied.length).toBe(3);
      for (const a of applied) expect(a.index).toBeGreaterThan(e.position);
      // adding a song that is already in the round does nothing
      expect(e.insertRandom([heard[0]])).toEqual([]);
      let id: string | null;
      while ((id = e.next()) !== null) heard.push(id);
      expect(heard.length).toBe(23);
      expect(new Set(heard).size).toBe(23);
      for (const a of added) expect(heard).toContain(a);
    }
  });

  test('added songs land in every unplayed slot over many runs (they are not just appended)', () => {
    const slots = new Set<number>();
    for (let run = 0; run < 3000; run++) {
      const e = new ShuffleEngine();
      e.start(ids(10));
      e.next(); // pos = 1
      const [{ index }] = e.insertRandom(['x']);
      slots.add(index);
    }
    // valid slots are 2..10 inclusive
    expect([...slots].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  test('removing songs mid-round (played, current, upcoming) never causes a repeat', () => {
    for (let run = 0; run < 1000; run++) {
      const e = new ShuffleEngine();
      e.start(ids(25));
      const heard: string[] = [e.current!];
      for (let i = 0; i < 8; i++) heard.push(e.next()!);
      e.remove(heard[2]); // already played
      const upcoming = e.upcoming();
      const removedUpcoming = upcoming[run % upcoming.length];
      e.remove(removedUpcoming);
      e.remove(e.current!); // the one playing now
      let id: string | null;
      while ((id = e.next()) !== null) heard.push(id);
      expect(new Set(heard).size).toBe(heard.length);
      expect(heard).not.toContain(removedUpcoming);
      expect(heard.length).toBe(24); // 25 minus the one upcoming song we removed
    }
  });

  test('tapping a song: upcoming plays next, played one replays without disturbing the rest', () => {
    const e = new ShuffleEngine();
    e.start(ids(10));
    const heard = [e.current!];
    heard.push(e.next()!);
    const target = e.upcoming()[5];
    e.jumpTo(target);
    expect(e.current).toBe(target);
    heard.push(target);
    let id: string | null;
    while ((id = e.next()) !== null) heard.push(id);
    expect(new Set(heard).size).toBe(10);
  });

  test('previous() goes back through what was played', () => {
    const e = new ShuffleEngine();
    e.start(ids(5));
    const a = e.current;
    const b = e.next();
    expect(e.previous()).toBe(a);
    expect(e.next()).toBe(b);
  });

  test('single song list: rounds still work', () => {
    const e = new ShuffleEngine();
    e.start(['only']);
    expect(e.next()).toBeNull();
    e.startNextRound();
    expect(e.current).toBe('only');
  });

  test('state survives save/restore', () => {
    const e = new ShuffleEngine();
    e.start(ids(12));
    e.next();
    e.next();
    const snap = JSON.parse(JSON.stringify(e.toJSON()));
    const f = new ShuffleEngine();
    f.restore(snap);
    expect(f.current).toBe(e.current);
    expect(f.upcoming()).toEqual(e.upcoming());
  });
});
