import type { AnalysisEvent, Calibration, CourseSpec, Run } from '../types';
import { fitAcceleration, type AccelerationFit, type PositionTime } from './sprintModel';

export const SPRINT_DISTANCES = [10, 20, 30, 40, 60, 100, 150, 200];

export interface SprintSegment {
  from: number;     // m
  to: number;       // m
  time: number;     // s, real time (slow-motion corrected)
  cumTime: number;  // s from the timing zero
  speed: number;    // m/s
}

export interface SprintAnalysis {
  segments: SprintSegment[];
  totalTime: number | null;
  bestIdx: number | null;        // segment with the highest average speed
  speedDrop: number | null;      // % from the best segment to the last one
  fit: AccelerationFit | null;
  fitFrom: 'first-move' | 'start' | null;
  fitPoints: PositionTime[];     // splits from movement onset that the model was fitted to
  fitExcluded: number[];         // marks (m) after the speed peak, left out: the model only describes acceleration
  modelOffset: number;           // s from the timing zero to the model's t = 0 (reaction to first movement)
  onset: number | null;          // video s of movement onset (first movement, else the gun); null for a flying start
  topWindow: { from: number; to: number } | null; // video s of the segments at ≥ 95% of the best speed; null while still accelerating
  zero: number | null;           // video s of the timing zero (segment cumTime counts from here)
  frameMs: number | null;        // ±1 frame in real milliseconds
}

/** Real seconds per video second: slow-motion exports are divided by their factor. */
export function timeScale(cal?: Calibration): number {
  return 1 / (cal?.slowMoFactor && cal.slowMoFactor > 0 ? cal.slowMoFactor : 1);
}

export const SPEED_OF_SOUND = 343; // m/s, air at ~20 °C

/** Video time of the gun: a start marked by ear lags by the sound's travel to the camera. */
export function gunTime(start: AnalysisEvent, cal?: Calibration): number {
  return start.videoTime - (cal?.startDistanceM ?? 0) / SPEED_OF_SOUND / timeScale(cal);
}

export function frameMs(cal?: Calibration): number | null {
  return cal?.fps ? (1000 / cal.fps) * timeScale(cal) : null;
}

/** Marks from a preset step ("every 5 m") or a typed list; 0 is the start line, not a mark. */
export function sprintMarks(distance: number, step: number | null, custom: number[] = []): number[] {
  const raw = step ? Array.from({ length: Math.floor(distance / step) }, (_, i) => (i + 1) * step) : custom;
  const all = [...raw.filter(m => m > 0 && m <= distance), distance];
  return [...new Set(all.map(m => Math.round(m * 1000) / 1000))].sort((a, b) => a - b);
}

/** Parses "0, 10, 20, 30, 60" → [10, 20, 30, 60]; null when any entry is not a number. */
export function parseMarkList(text: string): number[] | null {
  const parts = text.split(/[,;\s]+/).filter(Boolean).map(p => Number(p.replace(',', '.')));
  return parts.length > 0 && parts.every(n => Number.isFinite(n) && n >= 0) ? parts.filter(n => n > 0) : null;
}

export function sprintCourse(distance: number, marks: number[], startType: CourseSpec['startType']): CourseSpec {
  return { distance, hurdleCount: 0, marks, startType };
}

function markEvents(events: AnalysisEvent[]): AnalysisEvent[] {
  const byIndex = new Map<number, AnalysisEvent>();
  for (const e of events) if (e.type === 'mark' && e.markIndex !== undefined) byIndex.set(e.markIndex, e);
  return [...byIndex.values()].sort((a, b) => a.markIndex! - b.markIndex!);
}

export function analyzeSprint(run: Pick<Run, 'events' | 'course' | 'calibration'>): SprintAnalysis {
  const empty: SprintAnalysis = {
    segments: [], totalTime: null, bestIdx: null, speedDrop: null, fit: null, fitFrom: null, fitPoints: [], fitExcluded: [],
    modelOffset: 0, onset: null, topWindow: null, zero: null,
    frameMs: frameMs(run.calibration),
  };
  const course = run.course;
  if (!course) return empty;
  const scale = timeScale(run.calibration);
  const marks = markEvents(run.events).filter(e => course.marks[e.markIndex!] !== undefined);
  const start = run.events.find(e => e.type === 'start');
  const firstMove = run.events.find(e => e.type === 'first-move');
  const flying = course.startType === 'flying';

  // Timing zero: the first crossed mark for a flying start, else the gun (or first movement without a gun)
  const anchor = flying
    ? (marks[0] ? { t: marks[0].videoTime, x: course.marks[marks[0].markIndex!] } : null)
    : start ? { t: gunTime(start, run.calibration), x: 0 }
    : firstMove ? { t: firstMove.videoTime, x: 0 } : null;
  if (!anchor) return empty;

  const points = marks
    .map(e => ({ t: (e.videoTime - anchor.t) * scale, x: course.marks[e.markIndex!] }))
    .filter(p => p.x > anchor.x && p.t > 0);

  const segments: SprintSegment[] = [];
  let prev = { t: 0, x: anchor.x };
  for (const p of points) {
    const time = p.t - prev.t;
    if (time > 0) segments.push({ from: prev.x, to: p.x, time, cumTime: p.t, speed: (p.x - prev.x) / time });
    prev = p;
  }
  if (segments.length === 0) return empty;

  const bestIdx = segments.reduce((b, s, i) => (s.speed > segments[b].speed ? i : b), 0);
  const last = segments[segments.length - 1];
  const speedDrop = bestIdx < segments.length - 1
    ? ((segments[bestIdx].speed - last.speed) / segments[bestIdx].speed) * 100
    : null;

  // The model needs movement onset; prefer first movement over the gun (reaction time biases τ)
  let fit: AccelerationFit | null = null;
  let fitFrom: SprintAnalysis['fitFrom'] = null;
  let fitPoints: PositionTime[] = [];
  let fitExcluded: number[] = [];
  let modelOffset = 0;
  const onsetT = firstMove ? firstMove.videoTime : start ? gunTime(start, run.calibration) : null;
  if (!flying && onsetT !== null) {
    const all = marks.map(e => ({ t: (e.videoTime - onsetT) * scale, x: course.marks[e.markIndex!] }));
    const peakX = accelerationEnd(segments);
    fitPoints = all.filter(p => p.x <= peakX);
    fitExcluded = all.filter(p => p.x > peakX).map(p => p.x);
    fitFrom = firstMove ? 'first-move' : 'start';
    fit = fitAcceleration(fitPoints);
    if (!fit) { fitFrom = null; fitPoints = []; fitExcluded = []; }
    else modelOffset = Math.max(0, (onsetT - anchor.t) * scale);
  }

  const top = segments.filter(s => s.speed >= segments[bestIdx].speed * TOP_SPEED);
  const video = (cum: number) => anchor.t + cum / scale;
  // From a standing start, one fast last split only means the athlete was still speeding up; a flying start is at speed by design
  const reached = flying || top.length > 1 || top[top.length - 1] !== last;
  const topWindow = reached ? { from: video(top[0].cumTime - top[0].time), to: video(top[top.length - 1].cumTime) } : null;

  return {
    segments, totalTime: last.cumTime, bestIdx, speedDrop, fit, fitFrom, fitPoints, fitExcluded, modelOffset,
    onset: flying ? null : onsetT, topWindow, zero: anchor.t, frameMs: frameMs(run.calibration),
  };
}

/** Segments this close to the best average speed count as the top-speed phase (maximal-velocity references). */
const TOP_SPEED = 0.95;

/** 1% below the best average speed still counts as the plateau, so ±1 frame noise does not cut a split. */
const PLATEAU_TOLERANCE = 0.01;

/** Distance (m) where the acceleration ends: the last segment still at top speed; later ones decelerate. */
export function accelerationEnd(segments: SprintSegment[]): number {
  const top = Math.max(...segments.map(s => s.speed));
  const last = segments.reduce((i, s, j) => (s.speed >= top * (1 - PLATEAU_TOLERANCE) ? j : i), 0);
  return segments[last].to;
}

/**
 * Sub-frame crossing time: linear interpolation between the last frame before and the first frame
 * after the pelvis passes the mark (x in any consistent unit, e.g. pixels on the same frame axis).
 */
export function interpolateCrossing(
  before: { t: number; x: number }, after: { t: number; x: number }, markX: number,
): number {
  if (after.x === before.x) return after.t;
  const f = Math.min(1, Math.max(0, (markX - before.x) / (after.x - before.x)));
  return before.t + f * (after.t - before.t);
}
