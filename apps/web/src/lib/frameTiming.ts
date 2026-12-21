export const DEFAULT_FPS = 30;

const COMMON_FPS = [24, 25, 30, 48, 50, 60, 90, 100, 120, 240];

/**
 * Estimate fps from consecutive presented-frame media times (requestVideoFrameCallback).
 * Dropped frames only lengthen gaps, so the smallest gap is the true frame duration.
 */
export function estimateFps(mediaTimes: number[]): number | null {
  const gaps: number[] = [];
  for (let i = 1; i < mediaTimes.length; i++) {
    const d = mediaTimes[i] - mediaTimes[i - 1];
    if (d > 1e-4) gaps.push(d);
  }
  if (gaps.length < 2) return null;
  const raw = 1 / Math.min(...gaps);
  const common = COMMON_FPS.find(f => Math.abs(f - raw) / f < 0.03);
  return common ?? Math.round(raw);
}

/**
 * Time of the neighbouring frame. Lands mid-frame so the browser shows exactly that frame
 * despite float rounding; the constant half-frame offset cancels out in splits.
 */
export function stepFrameTime(time: number, fps: number, dir: number): number {
  const frame = Math.floor(time * fps + 1e-6) + dir;
  return Math.max(0, (frame + 0.5) / fps);
}
