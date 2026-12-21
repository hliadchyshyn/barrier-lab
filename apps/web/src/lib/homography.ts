import type { TrackRect } from '../types';

export type Pt = { x: number; y: number };
/** Row-major 3×3, h[8] normalized to 1. */
export type Homography = number[];

/** Solves A·x = b in place by Gaussian elimination with partial pivoting; null when singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

/** Shift to the centroid and scale to mean distance √2 (Hartley): keeps the normal equations well conditioned. */
function normalizer(pts: Pt[]): Homography {
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const d = pts.reduce((a, p) => a + Math.hypot(p.x - cx, p.y - cy), 0) / pts.length || 1;
  const k = Math.SQRT2 / d;
  return [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1];
}

/**
 * Plane-to-plane homography from ≥ 4 point pairs (direct linear transform, h33 = 1): exact for four,
 * least squares for more.
 */
export function homographyFromPoints(src: Pt[], dst: Pt[]): Homography | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const Ns = normalizer(src), Nd = normalizer(dst);
  const AtA = Array.from({ length: 8 }, () => Array(8).fill(0)), Atb = Array(8).fill(0);
  const add = (row: number[], v: number) => {
    for (let r = 0; r < 8; r++) { Atb[r] += row[r] * v; for (let c = 0; c < 8; c++) AtA[r][c] += row[r] * row[c]; }
  };
  for (let i = 0; i < src.length; i++) {
    const { x, y } = applyHomography(Ns, src[i]), { x: u, y: v } = applyHomography(Nd, dst[i]);
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solve(AtA, Atb);
  if (!h) return null;
  const Hn = invert(Nd);
  return Hn ? compose(Hn, compose([...h, 1], Ns)) : null;
}

/** A∘B: apply B first, then A; normalized to h33 = 1. */
export function compose(A: Homography, B: Homography): Homography {
  const m = Array.from({ length: 9 }, (_, k) => {
    const r = Math.floor(k / 3), c = k % 3;
    return A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  });
  return m.map(v => v / m[8]);
}

export function invert(H: Homography): Homography | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const m = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d];
  return m.map(v => v / m[8]);
}

export function applyHomography(H: Homography, p: Pt): Pt {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

/**
 * Frame px → track metres: x = distance from the start line along the track, y = across, from the near cones.
 * Valid only for points on the track surface (feet in contact), not for the pelvis or a raised knee.
 */
export function trackHomography(rect: TrackRect): Homography | null {
  const { lengthM: L, widthM: W, startM: s } = rect;
  return homographyFromPoints(rect.img, [{ x: s, y: 0 }, { x: s, y: W }, { x: s + L, y: W }, { x: s + L, y: 0 }]);
}
