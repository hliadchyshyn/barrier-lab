import { matchTemplate, patch, type Gray } from './coneTrack';
import type { TrackRect } from '../types';
import { applyHomography, compose, homographyFromPoints, invert, trackHomography, type Homography, type Pt } from './homography';

/**
 * Mode D: a panning camera. A hand-held pan is mostly a rotation about the lens, and frames of a rotating
 * camera are related by one homography whatever the depth of each point, so the whole picture (track,
 * stands, hurdles) can vote for it; the athlete moves differently and RANSAC drops those points.
 * Chaining the frame-to-frame links back to the frame where the four cones were tapped gives a
 * frame → track mapping for every frame.
 */
export interface PanOptions {
  cell: number;      // one candidate point per cell × cell px
  half: number;      // template = (2·half+1)² px
  radius: number;    // search ± px with no prediction (first link, or after a failed one)
  radiusGuess: number; // search ± px around the prediction from the previous link
  minScore: number;  // NCC below this = no match for that point
  maxPoints: number;
  inlierPx: number;  // RANSAC reprojection tolerance
  iterations: number;
}
export const DEFAULT_PAN: PanOptions = { cell: 40, half: 7, radius: 24, radiusGuess: 8, minScore: 0.8, maxPoints: 80, inlierPx: 1.5, iterations: 300 };

/** Textured points (Shi–Tomasi: smaller eigenvalue of the gradient structure tensor), best per grid cell. */
export function goodFeatures(img: Gray, o: Pick<PanOptions, 'cell' | 'half' | 'maxPoints'>): Pt[] {
  const { width: w, height: h, data } = img;
  const at = (x: number, y: number) => data[y * w + x];
  const m = o.half + 1, found: { p: Pt; s: number }[] = [];
  for (let y0 = m; y0 + o.cell <= h - m; y0 += o.cell) for (let x0 = m; x0 + o.cell <= w - m; x0 += o.cell) {
    let best: { p: Pt; s: number } | null = null;
    for (let y = y0 + o.half; y < y0 + o.cell - o.half; y += 2) for (let x = x0 + o.half; x < x0 + o.cell - o.half; x += 2) {
      let xx = 0, yy = 0, xy = 0;
      for (let v = y - o.half; v <= y + o.half; v += 2) for (let u = x - o.half; u <= x + o.half; u += 2) {
        const gx = at(u + 1, v) - at(u - 1, v), gy = at(u, v + 1) - at(u, v - 1);
        xx += gx * gx; yy += gy * gy; xy += gx * gy;
      }
      const s = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
      if (!best || s > best.s) best = { p: { x, y }, s };
    }
    if (best && best.s > 0) found.push(best);
  }
  return found.sort((a, b) => b.s - a.s).slice(0, o.maxPoints).map(f => f.p);
}

/** Deterministic PRNG (mulberry32) so a run gives the same answer every time. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Homography that most point pairs agree on, refitted on its inliers; null with fewer than 8 inliers. */
export function ransacHomography(src: Pt[], dst: Pt[], inlierPx: number, iterations: number, seed = 1): { H: Homography; inliers: number } | null {
  if (src.length < 8) return null;
  const rand = rng(seed);
  const inliersOf = (H: Homography) => src.map((p, i) => {
    const q = applyHomography(H, p);
    return Math.hypot(q.x - dst[i].x, q.y - dst[i].y) <= inlierPx;
  });
  let best: boolean[] | null = null, bestCount = 0;
  for (let it = 0; it < iterations; it++) {
    const idx = new Set<number>();
    while (idx.size < 4) idx.add(Math.floor(rand() * src.length));
    const k = [...idx];
    const H = homographyFromPoints(k.map(i => src[i]), k.map(i => dst[i]));
    if (!H) continue;
    const inl = inliersOf(H), n = inl.filter(Boolean).length;
    if (n > bestCount) { best = inl; bestCount = n; }
  }
  if (!best || bestCount < 8) return null;
  const keep = (pts: Pt[]) => pts.filter((_, i) => best![i]);
  const H = homographyFromPoints(keep(src), keep(dst));
  return H ? { H, inliers: inliersOf(H).filter(Boolean).length } : null;
}

/** Frame a px → frame b px. `guess` (usually the previous link) narrows the search; a miss retries wide. */
export function interFrame(a: Gray, b: Gray, guess: Homography | null, o: PanOptions = DEFAULT_PAN): { H: Homography; inliers: number; points: number } | null {
  const features = goodFeatures(a, o);
  const attempt = (g: Homography | null, radius: number) => {
    const src: Pt[] = [], dst: Pt[] = [];
    for (const p of features) {
      const tpl = patch(a, p.x, p.y, o.half);
      if (!tpl) continue;
      const c = g ? applyHomography(g, p) : p;
      const m = matchTemplate(b, tpl, o.half, c.x, c.y, radius);
      if (m && m.score >= o.minScore) { src.push(p); dst.push(m); }
    }
    const r = ransacHomography(src, dst, o.inlierPx, o.iterations);
    return r ? { ...r, points: src.length } : null;
  };
  return (guess && attempt(guess, o.radiusGuess)) || attempt(null, o.radius);
}

/**
 * links[k] maps frame k → k+1. Returns, per frame, the mapping frame px → reference frame px;
 * a missing link breaks the chain from there on (null).
 */
export function chainToReference(links: (Homography | null)[], ref: number): (Homography | null)[] {
  const n = links.length + 1;
  const out: (Homography | null)[] = Array(n).fill(null);
  out[ref] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let t = ref + 1; t < n; t++) {
    const back = links[t - 1] ? invert(links[t - 1]!) : null;
    if (!back || !out[t - 1]) break;
    out[t] = compose(out[t - 1]!, back);
  }
  for (let t = ref - 1; t >= 0; t--) {
    if (!links[t] || !out[t + 1]) break;
    out[t] = compose(out[t + 1]!, links[t]!);
  }
  return out;
}

/** Camera motion of a run: per decoded frame, frame px → px of the frame at refTime (where the cones were tapped). */
export interface PanSeries { refTime: number; times: number[]; toRef: (Homography | null)[] }

/** Camera motion at a video time (frame px → reference frame px); null outside the measured frames. */
export function motionAt(pan: PanSeries, time: number, fps: number): Homography | null {
  if (!pan.times.length) return null;
  let lo = 0, hi = pan.times.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pan.times[mid] <= time) lo = mid; else hi = mid; }
  const i = Math.abs(pan.times[lo] - time) <= Math.abs(pan.times[hi] - time) ? lo : hi;
  return Math.abs(pan.times[i] - time) <= 0.75 / fps ? pan.toRef[i] : null;
}

/** Whether `pan` was measured for the frame the cones were tapped in. */
export const panFits = (rect: TrackRect, pan: PanSeries | null, fps: number): pan is PanSeries =>
  !!pan && rect.time !== undefined && Math.abs(pan.refTime - rect.time) <= 0.5 / fps;

/**
 * Frame → track mapping for any video time. Fixed camera: the cone homography for every frame. Panning camera
 * (rect.panning): the cone homography after the frame's camera motion; null until the motion is computed for the
 * frame the cones were tapped in, and for frames outside it.
 */
export function trackAt(rect: TrackRect, pan: PanSeries | null, fps: number): ((time: number) => Homography | null) | null {
  const H = trackHomography(rect);
  if (!H) return null;
  if (!rect.panning) return () => H;
  if (!panFits(rect, pan, fps)) return null;
  return time => {
    const M = motionAt(pan, time, fps);
    return M ? compose(H, M) : null;
  };
}
