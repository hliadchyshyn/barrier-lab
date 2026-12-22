import type { Run } from '../types';
import { gunTime, timeScale, type SprintAnalysis } from './sprint';
import { nearest, type StepRow } from './sprintSteps';
import { computeKinematics } from './poseMath';
import type { PoseInput } from './sprintAngles';

/**
 * Sprint phases after Delecluse et al. 1995 (initial acceleration 0–10 m, then the transition to top speed) and
 * Mero, Komi & Gregor 1992 (reaction, acceleration, maximal speed, deceleration). Top speed = splits at ≥ 95% of the best.
 */
export type SprintPhaseId = 'reaction' | 'initial' | 'transition' | 'maxVelocity' | 'deceleration';

/** End of the initial acceleration, m (Delecluse et al. 1995). */
export const INITIAL_ACCELERATION_M = 10;

export interface SprintPhase {
  id: SprintPhaseId;
  from: number; to: number;    // video s
  fromM: number; toM: number;  // m from the start line
  time: number;                // real s
  speed: number | null;        // mean m/s over the phase; null for the reaction
  approx: boolean;             // a boundary falls between marks and is interpolated
}

/** Phase boundaries from the marked splits; a phase the run does not cover is left out. */
export function sprintPhases(run: Pick<Run, 'events' | 'course' | 'calibration'>, a: SprintAnalysis): SprintPhase[] {
  const segs = a.segments;
  if (!segs.length || a.zero === null) return [];
  const scale = timeScale(run.calibration);
  const zero = a.zero;
  const video = (t: number) => zero + t / scale;
  const pts = [{ x: segs[0].from, t: 0 }, ...segs.map(s => ({ x: s.to, t: s.cumTime }))];
  const end = pts[pts.length - 1];
  /** Real s from the timing zero at distance x, linear between marks. */
  const at = (x: number) => {
    const i = pts.findIndex(p => p.x >= x);
    if (i < 0) return { t: end.t, exact: true };
    if (i === 0) return { t: pts[0].t, exact: true };
    const p = pts[i - 1], q = pts[i];
    return { t: p.t + ((x - p.x) / (q.x - p.x)) * (q.t - p.t), exact: q.x === x };
  };
  const span = (id: SprintPhaseId, fromM: number, toM: number, approx = false): SprintPhase | null => {
    if (toM <= fromM) return null;
    const f = at(fromM), g = at(toM), time = g.t - f.t;
    return time > 0 ? { id, from: video(f.t), to: video(g.t), fromM, toM, time, speed: (toM - fromM) / time, approx: approx || !f.exact || !g.exact } : null;
  };

  const out: (SprintPhase | null)[] = [];
  const flying = run.course?.startType === 'flying';
  let accelEnd = segs[0].from;
  if (!flying && a.onset !== null) {
    const start = run.events.find(e => e.type === 'start');
    const gun = start ? gunTime(start, run.calibration) : null;
    if (gun !== null && a.onset > gun) {
      out.push({ id: 'reaction', from: gun, to: a.onset, fromM: 0, toM: 0, time: (a.onset - gun) * scale, speed: null, approx: false });
    }
    const toM = Math.min(INITIAL_ACCELERATION_M, end.x);
    const g = at(toM), onsetT = (a.onset - zero) * scale, time = g.t - onsetT;
    if (time > 0) out.push({ id: 'initial', from: a.onset, to: video(g.t), fromM: 0, toM, time, speed: toM / time, approx: !g.exact });
    accelEnd = toM;
  }
  const top = a.topWindow ? segs.filter(s => video(s.cumTime - s.time) >= a.topWindow!.from - 1e-9 && video(s.cumTime) <= a.topWindow!.to + 1e-9) : [];
  const topFrom = top.length ? Math.max(top[0].from, accelEnd) : end.x;
  const topTo = top.length ? top[top.length - 1].to : end.x;
  out.push(span('transition', accelEnd, topFrom));
  if (top.length) {
    out.push(span('maxVelocity', topFrom, topTo));
    out.push(span('deceleration', topTo, end.x));
  }
  return out.filter((p): p is SprintPhase => p !== null);
}

export interface PhaseSummary {
  steps: number;
  length?: number; frequency?: number; contact?: number; flight?: number;
  trunk?: number; // ° from vertical at touchdown, + forward
}

const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined;
};

/** Touchdowns inside the phase; the step metrics and trunk lean averaged over them. */
export function phaseSummary(phase: SprintPhase, rows: StepRow[], pose: PoseInput | null): PhaseSummary {
  const steps = rows.filter(r => r.time >= phase.from && r.time < phase.to);
  const trunk = pose ? mean(steps.map(s => {
    const f = nearest(pose.frames, s.time, 1.5 / pose.fps);
    return f ? computeKinematics(f.landmarks, pose.size).segments.trunk : undefined;
  })) : undefined;
  return {
    steps: steps.length,
    length: mean(steps.map(s => s.lengthM)), frequency: mean(steps.map(s => s.frequency)),
    contact: mean(steps.map(s => s.contactTime)), flight: mean(steps.map(s => s.flightTime)), trunk,
  };
}
