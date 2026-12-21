import type { Landmark } from './poseMath';
import { MIN_VISIBILITY } from './poseFilter';

/** Every pose MediaPipe found in one video frame (normalized coordinates). */
export interface RawPoseFrame {
  time: number;
  poses: Landmark[][];
}

interface Box { x0: number; y0: number; x1: number; y1: number }

function bbox(pose: Landmark[]): Box {
  const pts = pose.filter(p => (p.visibility ?? 1) >= MIN_VISIBILITY);
  const use = pts.length ? pts : pose;
  const xs = use.map(p => p.x), ys = use.map(p => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

const center = (b: Box) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });

/** The pose under a tap: the smallest box containing the point, else the nearest centre. */
export function poseAt(poses: Landmark[][], point: { x: number; y: number }): number {
  if (!poses.length) return -1;
  const boxes = poses.map(bbox);
  const inside = boxes.map((b, i) => ({ b, i })).filter(({ b }) => point.x >= b.x0 && point.x <= b.x1 && point.y >= b.y0 && point.y <= b.y1);
  if (inside.length) return inside.sort((p, q) => (p.b.x1 - p.b.x0) * (p.b.y1 - p.b.y0) - (q.b.x1 - q.b.x0) * (q.b.y1 - q.b.y0))[0].i;
  const dist = (b: Box) => Math.hypot(center(b).x - point.x, center(b).y - point.y);
  return boxes.reduce((best, b, i) => (dist(b) < dist(boxes[best]) ? i : best), 0);
}

/** Default athlete when nobody tapped: the tallest pose in the middle frame that has any. */
export function defaultPick(frames: RawPoseFrame[]): { frame: number; pose: number } | null {
  const withPoses = frames.map((_, i) => i).filter(i => frames[i].poses.length);
  if (!withPoses.length) return null;
  const frame = withPoses[Math.floor(withPoses.length / 2)];
  const heights = frames[frame].poses.map(p => { const b = bbox(p); return b.y1 - b.y0; });
  return { frame, pose: heights.indexOf(Math.max(...heights)) };
}

/**
 * Follows one athlete forward and backward from the picked frame by bounding-box centre.
 * A jump larger than 0.6 body heights per frame is treated as another person and the frame is left empty.
 */
export function trackAthlete(frames: RawPoseFrame[], frame: number, pose: number): (Landmark[] | null)[] {
  const out: (Landmark[] | null)[] = frames.map(() => null);
  const start = frames[frame]?.poses[pose];
  if (!start) return out;
  out[frame] = start;
  for (const step of [1, -1]) {
    let last = bbox(start), missed = 0;
    for (let i = frame + step; i >= 0 && i < frames.length; i += step) {
      const c = center(last), h = Math.max(last.y1 - last.y0, 1e-3);
      const cands = frames[i].poses.map(p => ({ p, b: bbox(p) }));
      const best = cands.map(({ p, b }) => ({ p, b, d: Math.hypot(center(b).x - c.x, center(b).y - c.y) })).sort((a, b) => a.d - b.d)[0];
      if (best && best.d <= 0.6 * h * (missed + 1)) {
        out[i] = best.p; last = best.b; missed = 0;
      } else missed++;
    }
  }
  return out;
}
