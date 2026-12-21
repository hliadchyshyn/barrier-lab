import type { Landmark } from './poseMath';

export const MIN_VISIBILITY = 0.5;
export const MAX_GAP_FRAMES = 3;
export const DEFAULT_CUTOFF_HZ = 6;

/** Linear interpolation over gaps (null) of at most maxGap frames; longer gaps and the edges stay null. */
export function fillGaps(series: (number | null)[], maxGap = MAX_GAP_FRAMES): (number | null)[] {
  const out = [...series];
  let last = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i] === null) continue;
    const gap = i - last - 1;
    if (last >= 0 && gap > 0 && gap <= maxGap) {
      const a = out[last]!, b = out[i]!;
      for (let k = 1; k <= gap; k++) out[last + k] = a + ((b - a) * k) / (gap + 1);
    }
    last = i;
  }
  return out;
}

/** 2nd-order Butterworth low-pass coefficients (bilinear transform with pre-warping). */
function butterworth2(cutoffHz: number, fs: number) {
  const k = Math.tan((Math.PI * cutoffHz) / fs);
  const norm = 1 / (1 + Math.SQRT2 * k + k * k);
  const b0 = k * k * norm;
  return { b0, b1: 2 * b0, b2: b0, a1: 2 * (k * k - 1) * norm, a2: (1 - Math.SQRT2 * k + k * k) * norm };
}

function filterOnce(x: number[], c: ReturnType<typeof butterworth2>): number[] {
  // Start in steady state at the first value (unit DC gain), so there is no start-up transient
  let [x1, x2, y1, y2] = [x[0], x[0], x[0], x[0]];
  return x.map(v => {
    const y = c.b0 * v + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    [x2, x1, y2, y1] = [x1, v, y1, y];
    return y;
  });
}

/**
 * Zero-phase low-pass (forward + backward, like filtfilt): no time shift, so event timing is kept.
 * The ends are padded with an odd reflection to tame edge effects.
 */
export function butterworthFiltFilt(x: number[], fs: number, cutoffHz = DEFAULT_CUTOFF_HZ): number[] {
  if (x.length < 4 || cutoffHz <= 0 || cutoffHz >= fs / 2) return [...x];
  const c = butterworth2(cutoffHz, fs);
  const pad = Math.min(x.length - 1, 9);
  const head = Array.from({ length: pad }, (_, i) => 2 * x[0] - x[pad - i]);
  const tail = Array.from({ length: pad }, (_, i) => 2 * x[x.length - 1] - x[x.length - 2 - i]);
  const fwd = filterOnce([...head, ...x, ...tail], c);
  const back = filterOnce(fwd.reverse(), c).reverse();
  return back.slice(pad, pad + x.length);
}

/** Filters each run of consecutive non-null values; runs too short to filter are kept as they are. */
function filterRuns(series: (number | null)[], fs: number, cutoffHz: number): (number | null)[] {
  const out = [...series];
  let i = 0;
  while (i < out.length) {
    if (out[i] === null) { i++; continue; }
    let j = i;
    while (j < out.length && out[j] !== null) j++;
    const run = butterworthFiltFilt(out.slice(i, j) as number[], fs, cutoffHz);
    for (let k = i; k < j; k++) out[k] = run[k - i];
    i = j;
  }
  return out;
}

/**
 * Per-landmark smoothing over a frame sequence (one athlete, consecutive frames at `fps`):
 * points with visibility < 0.5 are dropped, gaps up to 3 frames interpolated, then zero-phase filtered.
 * A point that stays missing keeps its raw position and low visibility, so consumers can skip it.
 */
export function smoothLandmarks(frames: (Landmark[] | null)[], fps: number, cutoffHz = DEFAULT_CUTOFF_HZ): (Landmark[] | null)[] {
  const n = frames.length;
  const count = frames.find(f => f)?.length ?? 0;
  const out = frames.map(f => (f ? f.map(p => ({ ...p })) : null));
  for (let j = 0; j < count; j++) {
    for (const axis of ['x', 'y'] as const) {
      const raw = Array.from({ length: n }, (_, i) => {
        const p = frames[i]?.[j];
        return p && (p.visibility ?? 1) >= MIN_VISIBILITY ? p[axis] : null;
      });
      const smooth = filterRuns(fillGaps(raw), fps, cutoffHz);
      for (let i = 0; i < n; i++) {
        const p = out[i]?.[j];
        if (!p || smooth[i] === null) continue;
        p[axis] = smooth[i]!;
        if ((p.visibility ?? 1) < MIN_VISIBILITY) p.visibility = MIN_VISIBILITY; // interpolated
      }
    }
  }
  return out;
}
