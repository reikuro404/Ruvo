/**
 * TRUE shuffle engine.
 *
 * A "round" is a random permutation (Fisher–Yates, crypto randomness) of every song in the
 * current list. The guarantees:
 *  1. Within a round every song plays exactly once – nothing repeats until the round is over.
 *  2. When a round ends, the next round is a fresh permutation whose first song is never the
 *     song that just finished (no back-to-back repeat across rounds).
 *  3. Songs added mid-round are inserted at a random spot in the UNPLAYED part, so they play
 *     exactly once this round. Removed songs simply disappear. Neither can cause a repeat.
 *  4. Turning shuffle on while a song plays starts a round with that song as "already played";
 *     the rest are shuffled after it.
 *
 * The engine only deals in ids. The player controller mirrors `order` into the audio queue.
 */
import { RandomInt, cryptoRandomInt, fisherYates } from './random';

export class ShuffleEngine {
  private order: string[] = [];
  private pos = -1; // index of the current song in `order`
  private rand: RandomInt;
  /** How many rounds have been started (for display / tests). */
  roundNumber = 0;

  constructor(rand: RandomInt = cryptoRandomInt) {
    this.rand = rand;
  }

  /** Build a permutation of ids. `first` forces a starting song; `avoidFirst` forbids one. */
  static makeRound(ids: string[], rand: RandomInt, opts: { first?: string; avoidFirst?: string | null } = {}): string[] {
    const unique = Array.from(new Set(ids));
    if (opts.first !== undefined && unique.includes(opts.first)) {
      const rest = unique.filter((x) => x !== opts.first);
      fisherYates(rest, rand);
      return [opts.first, ...rest];
    }
    const out = fisherYates(unique.slice(), rand);
    if (opts.avoidFirst != null && out.length > 1 && out[0] === opts.avoidFirst) {
      // Swap the forbidden first song with a uniformly chosen other position.
      // This keeps every allowed permutation exactly equally likely.
      const j = 1 + rand(out.length - 1);
      const t = out[0];
      out[0] = out[j];
      out[j] = t;
    }
    return out;
  }

  /** Start a fresh round. `startWith` = song that is playing / should play first. */
  start(ids: string[], startWith?: string, avoidFirst?: string | null): void {
    this.order = ShuffleEngine.makeRound(ids, this.rand, { first: startWith, avoidFirst });
    this.pos = this.order.length ? 0 : -1;
    this.roundNumber = 1;
  }

  get current(): string | null {
    return this.pos >= 0 && this.pos < this.order.length ? this.order[this.pos] : null;
  }
  get position(): number {
    return this.pos;
  }
  get round(): readonly string[] {
    return this.order;
  }
  get size(): number {
    return this.order.length;
  }
  played(): string[] {
    return this.order.slice(0, this.pos + 1);
  }
  upcoming(): string[] {
    return this.order.slice(this.pos + 1);
  }
  isRoundOver(): boolean {
    return this.pos >= this.order.length - 1;
  }

  /** Advance inside the round. Returns null at the end of the round (caller decides). */
  next(): string | null {
    if (this.pos + 1 < this.order.length) {
      this.pos++;
      return this.order[this.pos];
    }
    return null;
  }

  previous(): string | null {
    if (this.pos > 0) {
      this.pos--;
      return this.order[this.pos];
    }
    return null;
  }

  /** The order the next round would have (does not change state). */
  peekNextRound(): string[] {
    const last = this.order[this.order.length - 1] ?? null;
    return ShuffleEngine.makeRound(this.order, this.rand, { avoidFirst: last });
  }

  /** Begin the next round. Pass a peeked order to commit it, or let it build one. */
  startNextRound(prepared?: string[]): string[] {
    const last = this.order[this.order.length - 1] ?? null;
    let next = prepared ?? ShuffleEngine.makeRound(this.order, this.rand, { avoidFirst: last });
    if (next.length > 1 && next[0] === last) {
      next = ShuffleEngine.makeRound(next, this.rand, { avoidFirst: last });
    }
    this.order = next;
    this.pos = next.length ? 0 : -1;
    this.roundNumber++;
    return next;
  }

  /** Point at a given index (used to sync with the audio queue after a skip). */
  setPosition(index: number): void {
    if (index >= 0 && index < this.order.length) this.pos = index;
  }

  /**
   * User tapped a specific song.
   *  - upcoming: it is moved to play next and we advance to it (played part unchanged);
   *  - already played: explicit replay, it moves to the current slot. Upcoming is untouched,
   *    so no other song repeats.
   * Returns the new position.
   */
  jumpTo(id: string): number {
    const idx = this.order.indexOf(id);
    if (idx === -1) return this.pos;
    if (idx > this.pos) {
      this.order.splice(idx, 1);
      this.order.splice(this.pos + 1, 0, id);
      this.pos++;
    } else if (idx < this.pos) {
      this.order.splice(idx, 1);
      this.order.splice(this.pos, 0, id); // pos now points at it (things shifted left by one)
    }
    return this.pos;
  }

  /**
   * Insert new songs at random places in the unplayed part of the round.
   * Returns [{id, index}] in the order they were applied (apply the same way to a mirror queue).
   */
  insertRandom(ids: string[]): { id: string; index: number }[] {
    const applied: { id: string; index: number }[] = [];
    for (const id of ids) {
      if (this.order.includes(id)) continue;
      const lo = this.pos + 1;
      const index = lo + this.rand(this.order.length - lo + 1); // [pos+1, length]
      this.order.splice(index, 0, id);
      applied.push({ id, index });
    }
    return applied;
  }

  /** Insert right after the current song ("play next"). */
  insertNext(id: string): number {
    const existing = this.order.indexOf(id);
    if (existing !== -1) {
      if (existing === this.pos) return existing;
      this.remove(id);
    }
    const index = this.pos + 1;
    this.order.splice(index, 0, id);
    return index;
  }

  /** Remove a song. Returns the index it had, or -1. */
  remove(id: string): number {
    const idx = this.order.indexOf(id);
    if (idx === -1) return -1;
    this.order.splice(idx, 1);
    if (idx < this.pos) this.pos--;
    else if (idx === this.pos) this.pos--; // next() will continue with the song that followed
    if (this.order.length === 0) this.pos = -1;
    return idx;
  }

  /** Snapshot / restore so a round survives an app restart. */
  toJSON() {
    return { order: this.order.slice(), pos: this.pos, roundNumber: this.roundNumber };
  }
  restore(s: { order: string[]; pos: number; roundNumber?: number }) {
    this.order = s.order.slice();
    this.pos = Math.min(Math.max(s.pos, -1), this.order.length - 1);
    this.roundNumber = s.roundNumber ?? 1;
  }
}
