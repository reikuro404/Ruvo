export type LrcLine = { time: number; text: string };

/** Parse LRC text ("[01:02.34]line") into time-sorted lines. Handles several stamps per line. */
export function parseLrc(lrc: string): LrcLine[] {
  const out: LrcLine[] = [];
  const stamp = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const times: number[] = [];
    let m: RegExpExecArray | null;
    let last = 0;
    stamp.lastIndex = 0;
    while ((m = stamp.exec(raw))) {
      const frac = m[3] ? parseInt(m[3], 10) / Math.pow(10, m[3].length) : 0;
      times.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac);
      last = stamp.lastIndex;
    }
    if (!times.length) continue;
    const text = raw.slice(last).trim();
    for (const time of times) out.push({ time, text });
  }
  return out.sort((a, b) => a.time - b.time);
}

/** Index of the line that should be highlighted at `position` seconds (-1 before the first). */
export function activeLine(lines: LrcLine[], position: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= position + 0.15) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
