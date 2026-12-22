import { computeAngles, computeKinematics, type FrameSize, type Kinematics, type Landmark, type PoseAngles } from '../../../lib/poseMath';
import { smoothLandmarks, DEFAULT_CUTOFF_HZ } from '../../../lib/poseFilter';
import { trackAthlete, type RawPoseFrame } from '../../../lib/athleteTrack';
import { detectContacts, type ContactEvent } from '../../../lib/contacts';
import { detectHurdlePhase, type HurdlePhase } from '../angleConfig';
import type { PoseEdits } from '../../../db/schema';

export interface FrameAnalysis {
  time: number;
  angles: PoseAngles;
  kinematics: Kinematics;
  phase: HurdlePhase;
  rawPhase: HurdlePhase;
  landmarks: Landmark[];
}

export interface TimedContact extends ContactEvent { time: number }

export interface PoseSeries {
  frames: FrameAnalysis[];
  contacts: TimedContact[];
  fps: number;
}

/** Frame rate of the analysed frames: median spacing, so a dropped frame does not skew it. */
export function seriesFps(times: number[]): number {
  const dt = times.slice(1).map((t, i) => t - times[i]).filter(d => d > 0).sort((a, b) => a - b);
  return dt.length ? 1 / dt[Math.floor(dt.length / 2)] : 0;
}

// Majority vote over ±2 frames: single-frame phase flips are noise
function smoothPhases(frames: FrameAnalysis[]): FrameAnalysis[] {
  return frames.map((f, i) => {
    const counts = new Map<HurdlePhase, number>();
    frames.slice(Math.max(0, i - 2), i + 3).forEach(g => counts.set(g.rawPhase, (counts.get(g.rawPhase) ?? 0) + 1));
    return { ...f, phase: [...counts].sort((a, b) => b[1] - a[1])[0][0] };
  });
}

/** Hand-moved points replace the model's after smoothing, so a corrected frame keeps exactly what the user set. */
export function applyEdits(series: (Landmark[] | null)[], edits: PoseEdits = {}): (Landmark[] | null)[] {
  return series.map((lm, i) => {
    const e = edits[i];
    if (!lm || !e) return lm;
    return lm.map((p, j) => (e[j] ? { ...p, x: e[j].x, y: e[j].y, visibility: 1 } : p));
  });
}

/** One athlete's smoothed pose, angles and foot contacts from all poses detected in a range of frames. */
export function derivePoseSeries(raw: RawPoseFrame[], pick: { frame: number; pose: number }, size: FrameSize, cutoffHz = DEFAULT_CUTOFF_HZ, edits?: PoseEdits): PoseSeries {
  const fps = seriesFps(raw.map(f => f.time));
  const tracked = trackAthlete(raw, pick.frame, pick.pose);
  const smooth = applyEdits(fps > 0 ? smoothLandmarks(tracked, fps, cutoffHz) : tracked, edits);
  const frames = smoothPhases(smooth.flatMap((lm, i) => {
    if (!lm) return [];
    const angles = computeAngles(lm, size);
    const rawPhase = detectHurdlePhase(lm as Parameters<typeof detectHurdlePhase>[0], angles);
    return [{ time: raw[i].time, angles, kinematics: computeKinematics(lm, size), phase: rawPhase, rawPhase, landmarks: lm }];
  }));
  const contacts = fps > 0 ? detectContacts(smooth, fps, size).map(c => ({ ...c, time: raw[c.frame].time })) : [];
  return { frames, contacts, fps };
}

/** The analysed frame closest to `time`, if one lies within half a frame (or 0.3 s for sparse data). */
export function frameAtTime<T extends { time: number }>(frames: T[], time: number, fps = 0): T | null {
  let best: T | null = null;
  for (const f of frames) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  const tolerance = fps > 0 ? 0.5 / fps + 1e-3 : 0.3;
  return best && Math.abs(best.time - time) <= tolerance ? best : null;
}
