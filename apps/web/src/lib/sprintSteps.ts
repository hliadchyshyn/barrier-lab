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

/** Frame px → track m at a video time; null where that frame has no mapping (mode D: outside the camera track). */
export type TrackAt = (time: number) => Homography | null;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Where the stance foot stood, m along the track. A foot in contact does not move on the track, so all frames
 * from touchdown to toe-off measure the same spot and their median rejects pose jitter; without a toe-off,
 * the frame nearest the touchdown.
 */
function stanceX(frames: PoseFrame[], foot: Foot, from: number, to: number | undefined, size: FrameSize, at: TrackAt, fps: number): number | undefined {
  const xs: number[] = [];
  const add = (f: PoseFrame) => { const H = at(f.time); if (H) xs.push(applyHomography(H, footPoint(f.landmarks, foot, size)).x); };
  if (to !== undefined) for (const f of frames) if (f.time >= from - 0.5 / fps && f.time <= to + 0.5 / fps) add(f);
  if (!xs.length) { const f = nearest(frames, from, 1.5 / fps); if (f) add(f); }
  return xs.length ? median(xs) : undefined;
}

export function nearest(frames: PoseFrame[], time: number, tolerance: number): PoseFrame | null {
  let best: PoseFrame | null = null;
  for (const f of frames) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  return best && Math.abs(best.time - time) <= tolerance ? best : null;
}

export interface StepRow {
  n: number;
  foot: Foot;
  time: number;          // touchdown, video s
  toeOff?: number;       // toe-off of the same foot, video s
  xM?: number;           // foot position along the track, m from the start line
  lengthM?: number;      // from the previous touchdown
  stepTime?: number;     // real s from the previous touchdown
  frequency?: number;    // steps/s
  contactTime?: number;  // touchdown → toe-off of the same foot, real s
  flightTime?: number;   // toe-off → next touchdown, real s
}

/** One row per touchdown; foot positions need the frame → track mapping and pose frames in the contact. */
export function stepsFromContacts(
  events: AnalysisEvent[], frames: PoseFrame[], size: FrameSize, at: TrackAt | null, timeScale: number, fps: number,
): StepRow[] {
  const tds = events.filter(e => e.type === 'touchdown' && e.foot).sort((a, b) => a.videoTime - b.videoTime);
  const toeoffs = events.filter(e => e.type === 'toeoff' && e.foot).sort((a, b) => a.videoTime - b.videoTime);
  const rows: StepRow[] = tds.map((td, i) => {
    const foot = td.foot as Foot;
    const next = tds[i + 1]?.videoTime ?? Infinity;
    const off = toeoffs.find(o => o.foot === foot && o.videoTime > td.videoTime && o.videoTime < next);
    const xM = at ? stanceX(frames, foot, td.videoTime, off?.videoTime, size, at, fps) : undefined;
    return {
      n: i + 1, foot, time: td.videoTime,
      ...(off ? { toeOff: off.videoTime } : {}),
      ...(xM !== undefined ? { xM } : {}),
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
export function groundPositions(frames: PoseFrame[], size: FrameSize, at: TrackAt): { time: number; x: number }[] {
  return frames.flatMap(f => {
    const H = at(f.time);
    if (!H) return [];
    const lm = f.landmarks;
    const pelvisX = ((lm[23].x + lm[24].x) / 2) * size.width;
    const groundY = Math.max(...ANKLES.map(i => lm[i].y)) * size.height;
    return [{ time: f.time, x: applyHomography(H, { x: pelvisX, y: groundY }).x }];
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
