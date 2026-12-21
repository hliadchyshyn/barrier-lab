import type { AnalysisEvent, TrackRect } from '../types';
import type { FrameSize, Landmark } from './poseMath';
import type { PoseFrame } from './hurdleKeyFrames';
import { applyHomography, type Homography, type Pt } from './homography';
import { interpolateCrossing } from './sprint';

type Foot = 'L' | 'R';
// BlazePose heel / foot index per side
const FOOT_IDX = { L: { heel: 29, toe: 31 }, R: { heel: 30, toe: 32 } } as const;
const ANKLES = [27, 28];

const px = (p: Landmark, size: FrameSize): Pt => ({ x: p.x * size.width, y: p.y * size.height });

/** Middle of heel and toe of one foot, frame px. */
export function footPoint(lm: Landmark[], foot: Foot, size: FrameSize): Pt {
  const a = px(lm[FOOT_IDX[foot].heel], size), b = px(lm[FOOT_IDX[foot].toe], size);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function nearest(frames: PoseFrame[], time: number, tolerance: number): PoseFrame | null {
  let best: PoseFrame | null = null;
  for (const f of frames) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  return best && Math.abs(best.time - time) <= tolerance ? best : null;
}

export interface StepRow {
  n: number;
  foot: Foot;
  time: number;          // touchdown, video s
  xM?: number;           // foot position along the track, m from the start line
  lengthM?: number;      // from the previous touchdown
  stepTime?: number;     // real s from the previous touchdown
  frequency?: number;    // steps/s
  contactTime?: number;  // touchdown → toe-off of the same foot, real s
  flightTime?: number;   // toe-off → next touchdown, real s
}

/** One row per touchdown; foot positions need the homography and a pose frame at the touchdown. */
export function stepsFromContacts(
  events: AnalysisEvent[], frames: PoseFrame[], size: FrameSize, H: Homography | null, timeScale: number, fps: number,
): StepRow[] {
  const tds = events.filter(e => e.type === 'touchdown' && e.foot).sort((a, b) => a.videoTime - b.videoTime);
  const toeoffs = events.filter(e => e.type === 'toeoff' && e.foot).sort((a, b) => a.videoTime - b.videoTime);
  const rows: StepRow[] = tds.map((td, i) => {
    const foot = td.foot as Foot;
    const frame = H ? nearest(frames, td.videoTime, 1.5 / fps) : null;
    const next = tds[i + 1]?.videoTime ?? Infinity;
    const off = toeoffs.find(o => o.foot === foot && o.videoTime > td.videoTime && o.videoTime < next);
    return {
      n: i + 1, foot, time: td.videoTime,
      ...(frame && H ? { xM: applyHomography(H, footPoint(frame.landmarks, foot, size)).x } : {}),
      ...(off ? { contactTime: (off.videoTime - td.videoTime) * timeScale } : {}),
      ...(off && Number.isFinite(next) ? { flightTime: (next - off.videoTime) * timeScale } : {}),
    };
  });
  return rows.map((r, i) => {
    const prev = rows[i - 1];
    if (!prev) return r;
    const stepTime = (r.time - prev.time) * timeScale;
    return {
      ...r, stepTime, frequency: stepTime > 0 ? 1 / stepTime : undefined,
      ...(r.xM !== undefined && prev.xM !== undefined ? { lengthM: Math.abs(r.xM - prev.xM) } : {}),
    };
  });
}

/**
 * Position along the track per frame, m: the pelvis's x on screen dropped to the lower ankle's y,
 * which lies near the track surface; only that point may go through the ground-plane homography.
 */
export function groundPositions(frames: PoseFrame[], size: FrameSize, H: Homography): { time: number; x: number }[] {
  return frames.map(f => {
    const lm = f.landmarks;
    const pelvisX = ((lm[23].x + lm[24].x) / 2) * size.width;
    const groundY = Math.max(...ANKLES.map(i => lm[i].y)) * size.height;
    return { time: f.time, x: applyHomography(H, { x: pelvisX, y: groundY }).x };
  });
}

/** Speed by central difference over ±`half` frames, m/s of real time. */
/** Fastest measured sprint ≈ 12.3 m/s (Bolt, Berlin 2009, IAAF biomechanics report); above this the positions are wrong. */
export const MAX_SPRINT_SPEED = 13;

export function speedFromPositions(series: { time: number; x: number }[], timeScale: number, half: number): { time: number; v: number }[] {
  const out: { time: number; v: number }[] = [];
  for (let i = half; i < series.length - half; i++) {
    const a = series[i - half], b = series[i + half];
    const dt = (b.time - a.time) * timeScale;
    const v = dt > 0 ? Math.abs(b.x - a.x) / dt : Infinity;
    if (v <= MAX_SPRINT_SPEED) out.push({ time: series[i].time, v });
  }
  return out;
}

export interface MarkCrossing { markIndex: number; time: number; extrapolated: boolean }

/** First time the ground position passes each course mark, interpolated between frames. Outside the cones = extrapolated. */
export function markCrossings(series: { time: number; x: number }[], marks: number[], rect: Pick<TrackRect, 'startM' | 'lengthM'>): MarkCrossing[] {
  const out: MarkCrossing[] = [];
  marks.forEach((m, markIndex) => {
    for (let i = 1; i < series.length; i++) {
      const a = series[i - 1], b = series[i];
      if ((a.x - m) * (b.x - m) <= 0 && a.x !== b.x) {
        out.push({
          markIndex, time: interpolateCrossing({ t: a.time, x: a.x }, { t: b.time, x: b.x }, m),
          extrapolated: m < rect.startM - 1e-9 || m > rect.startM + rect.lengthM + 1e-9,
        });
        return;
      }
    }
  });
  return out;
}
