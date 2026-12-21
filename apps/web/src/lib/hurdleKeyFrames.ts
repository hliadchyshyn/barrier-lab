import { computeKinematics, type FrameSize, type Landmark, type Side } from './poseMath';
import type { Foot } from './hurdleMetrics';

export interface PoseFrame { time: number; landmarks: Landmark[] }

export interface ClearanceAngles {
  /** Trunk from vertical at takeoff, + = leaning forward. */
  trunkAtTakeoff?: number;
  /** Time of the highest pelvis between takeoff and touchdown. */
  peakTime?: number;
  leadKneeAtPeak?: number;
  /** Lead thigh from vertical at the peak, + = forward. */
  leadThighAtPeak?: number;
  /** Side the lead-leg angles were measured on; the near side when the lead leg is unknown. */
  side?: Side;
}

const footSide = (f: Foot): Side => (f === 'L' ? 'left' : 'right');
const pelvisY = (lm: Landmark[]) => (lm[23].y + lm[24].y) / 2;

function nearest(frames: PoseFrame[], time: number, tolerance: number): PoseFrame | null {
  let best: PoseFrame | null = null;
  for (const f of frames) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  return best && Math.abs(best.time - time) <= tolerance ? best : null;
}

/** Key angles of one hurdle clearance from a smoothed pose series; missing pieces stay undefined. */
export function clearanceAngles(frames: PoseFrame[], size: FrameSize, takeoff: number, touchdown: number, leadLeg?: Foot, fps = 30): ClearanceAngles {
  const out: ClearanceAngles = {};
  const tolerance = 1.5 / fps;
  const atTakeoff = nearest(frames, takeoff, tolerance);
  if (atTakeoff) out.trunkAtTakeoff = computeKinematics(atTakeoff.landmarks, size).segments.trunk;
  const flight = frames.filter(f => f.time > takeoff && f.time < touchdown);
  if (flight.length) {
    // screen y grows downward: the highest pelvis has the smallest y
    const peak = flight.reduce((a, b) => (pelvisY(b.landmarks) < pelvisY(a.landmarks) ? b : a));
    const k = computeKinematics(peak.landmarks, size, leadLeg ? footSide(leadLeg) : undefined);
    Object.assign(out, { peakTime: peak.time, leadKneeAtPeak: k.joints.knee, leadThighAtPeak: k.segments.thigh, side: k.side });
  }
  return out;
}

/**
 * Five kinogram moments of a clearance: takeoff, rise, peak (highest pelvis, else the midpoint),
 * descent, touchdown, plus the first step after it when a later contact is known.
 */
export function kinogramTimes(takeoff: number, touchdown: number, peak?: number, firstStep?: number): { key: string; time: number; approx: boolean }[] {
  const p = peak ?? (takeoff + touchdown) / 2;
  const list = [
    { key: 'takeoff', time: takeoff, approx: false },
    { key: 'peak', time: p, approx: peak === undefined },
    { key: 'descent', time: (p + touchdown) / 2, approx: true },
    { key: 'touchdown', time: touchdown, approx: false },
  ];
  return firstStep !== undefined ? [...list, { key: 'firstStep', time: firstStep, approx: false }] : list;
}
