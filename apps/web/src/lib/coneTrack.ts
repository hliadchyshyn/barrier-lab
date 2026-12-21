import { interpolateCrossing } from './sprint';

/** Grayscale image, row-major. */
export interface Gray { width: number; height: number; data: ArrayLike<number> }
/** predicted: the object was not found (e.g. the athlete ran in front of it); position follows the pan. */
export interface Tracked { x: number; y: number; score: number; predicted?: boolean }

export interface TrackOptions {
  half: number;      // template = (2·half+1)² px
  radius: number;    // search ± px around the predicted position
  minScore: number;  // below this NCC the object is not found in a frame
  maxGap: number;    // frames to coast on the pan prediction before giving up
  gate?: number;     // once the pan speed is known, a match farther than this from the prediction is a look-alike (px per frame of gap)
}
// gate 6 px at 640 px: pan speed changes by ~1–3 px per frame; a shoe next to a hidden cone sits ≥ 10 px away
export const DEFAULT_TRACK: TrackOptions = { half: 12, radius: 40, minScore: 0.5, maxGap: 20, gate: 6 };

/** RGBA → luma (BT.601). */
export function toGray(rgba: ArrayLike<number>, width: number, height: number): Gray {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return { width, height, data };
}

/** Zero-mean patch around (cx, cy) with its norm; null when it leaves the image or is flat. */
export function patch(img: Gray, cx: number, cy: number, half: number): { v: Float32Array; norm: number } | null {
  if (cx - half < 0 || cy - half < 0 || cx + half >= img.width || cy + half >= img.height) return null;
  const n = (2 * half + 1) ** 2;
  const v = new Float32Array(n);
  let k = 0, sum = 0;
  for (let y = cy - half; y <= cy + half; y++) for (let x = cx - half; x <= cx + half; x++) { v[k] = img.data[y * img.width + x]; sum += v[k++]; }
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) { v[i] -= mean; ss += v[i] * v[i]; }
  return ss > 1e-6 ? { v, norm: Math.sqrt(ss) } : null;
}

/** Best normalized cross-correlation of `tpl` within ±radius of (cx, cy), with sub-pixel peak by parabola fit. */
export function matchTemplate(img: Gray, tpl: { v: Float32Array; norm: number }, half: number, cx: number, cy: number, radius: number): Tracked | null {
  const side = 2 * radius + 1;
  const scores = new Float32Array(side * side).fill(-2);
  let best = -2, bx = 0, by = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const p = patch(img, Math.round(cx) + dx, Math.round(cy) + dy, half);
      if (!p) continue;
      let dot = 0;
      for (let i = 0; i < p.v.length; i++) dot += p.v[i] * tpl.v[i];
      const s = dot / (p.norm * tpl.norm);
      scores[(dy + radius) * side + dx + radius] = s;
      if (s > best) { best = s; bx = dx; by = dy; }
    }
  }
  if (best <= -2) return null;
  const at = (dx: number, dy: number) => {
    const ix = dx + radius, iy = dy + radius;
    return ix < 0 || iy < 0 || ix >= side || iy >= side ? -2 : scores[iy * side + ix];
  };
  const sub = (l: number, c: number, r: number) => (l > -2 && r > -2 && l - 2 * c + r < 0 ? (l - r) / (2 * (l - 2 * c + r)) : 0);
  return {
    x: Math.round(cx) + bx + sub(at(bx - 1, by), best, at(bx + 1, by)),
    y: Math.round(cy) + by + sub(at(bx, by - 1), best, at(bx, by + 1)),
    score: best,
  };
}

/**
 * Follows a fixed object tapped at frames[start] forwards and backwards (the camera may pan).
 * Search is centred on a constant-velocity prediction from the last found position (pan speed averaged over
 * frames); the original template is matched first and the previous frame's patch is the fallback when the
 * object changes shape with perspective. A match far from the prediction is a look-alike (the leg covering a
 * cone leaves a shoe or lane mark nearby); a hidden object coasts on the prediction for up to maxGap frames
 * (flagged `predicted`); after that, null = lost.
 */
export function trackPoint(frames: Gray[], start: number, p: { x: number; y: number }, opts: TrackOptions = DEFAULT_TRACK): (Tracked | null)[] {
  const out: (Tracked | null)[] = frames.map(() => null);
  const origin = patch(frames[start], Math.round(p.x), Math.round(p.y), opts.half);
  if (!origin) return out;
  out[start] = { x: p.x, y: p.y, score: 1 };
  for (const dir of [1, -1]) {
    let found = { x: p.x, y: p.y, i: start }, v: { x: number; y: number } | null = null;
    let recent: { v: Float32Array; norm: number } = origin;
    for (let i = start + dir; i >= 0 && i < frames.length; i += dir) {
      const n = Math.abs(i - found.i), gap = n - 1;
      const cx = found.x + (v?.x ?? 0) * n, cy = found.y + (v?.y ?? 0) * n;
      let m = matchTemplate(frames[i], origin, opts.half, cx, cy, opts.radius);
      if ((!m || m.score < 0.8) && recent !== origin) {
        const alt = matchTemplate(frames[i], recent, opts.half, cx, cy, opts.radius);
        if (alt && (!m || alt.score > m.score)) m = alt;
      }
      // the prediction drifts while coasting, so the gate widens with the gap
      const lookAlike = m !== null && v !== null && opts.gate !== undefined && Math.hypot(m.x - cx, m.y - cy) > opts.gate * (1 + gap / 2);
      if (!m || m.score < opts.minScore || lookAlike) {
        if (n > opts.maxGap) break;
        out[i] = { x: cx, y: cy, score: m?.score ?? 0, predicted: true };
        continue;
      }
      const step = { x: (m.x - found.x) / n, y: (m.y - found.y) / n };
      v = v ? { x: (v.x + step.x) / 2, y: (v.y + step.y) / 2 } : step;
      out[i] = m;
      found = { x: m.x, y: m.y, i };
      if (m.score >= 0.8) recent = patch(frames[i], Math.round(m.x), Math.round(m.y), opts.half) ?? recent;
    }
  }
  return out;
}

/**
 * When the pelvis passes the tracked object on screen: sign change of pelvisX − objectX between two frames
 * (both in the same frame coordinates), linearly interpolated; the change nearest `near` (video s) wins.
 */
export function crossingTime(times: number[], pelvisX: (number | null)[], objectX: (number | null)[], near: number): number | null {
  let best: number | null = null;
  for (let i = 1; i < times.length; i++) {
    const [p0, p1, o0, o1] = [pelvisX[i - 1], pelvisX[i], objectX[i - 1], objectX[i]];
    if (p0 === null || p1 === null || o0 === null || o1 === null) continue;
    const d0 = p0 - o0, d1 = p1 - o1;
    if (d0 === 0 && d1 === 0) continue;
    if (d0 * d1 > 0) continue;
    const t = interpolateCrossing({ t: times[i - 1], x: d0 }, { t: times[i], x: d1 }, 0);
    if (best === null || Math.abs(t - near) < Math.abs(best - near)) best = t;
  }
  return best;
}
