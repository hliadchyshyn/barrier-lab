import type { AnalysisEvent, Calibration, EventType, Run, ShotSpec, ShotTechnique } from '../types';
import { angle3, torsoLean, type FrameSize, type Landmark, type Side } from './poseMath';
import type { PoseFrame } from './hurdleKeyFrames';
import { stepFrameTime } from './frameTiming';

export const G = 9.81;
/** Inner diameter of a shot put circle, m (World Athletics Technical Rules, Rule 32). */
export const CIRCLE_DIAMETER_M = 2.135;
export const SHOT_MASSES_KG = [7.26, 6, 5, 4, 3] as const;
/** The kinematic chain needs at least this frame rate to order peaks a few ms apart. */
export const MIN_CHAIN_FPS = 60;

export const SHOT_EVENTS: readonly EventType[] = ['sp-start', 'sp-foot-off', 'sp-power-position', 'sp-front-foot-down', 'sp-release'];

const DEG = Math.PI / 180;
type Pt = { x: number; y: number };
type Foot = 'L' | 'R';

/** Leg names for a right-hander mirror for a left-hander: rear = throwing-hand side, front = the other. */
export function shotLegs(hand: Foot): { rear: Foot; front: Foot } {
  return hand === 'R' ? { rear: 'R', front: 'L' } : { rear: 'L', front: 'R' };
}

/** Which foot leaves the ground at sp-foot-off: glide = rear (support) leg, rotational = front leg. */
export function footOffLeg(spec: Pick<ShotSpec, 'technique' | 'hand'>): Foot {
  const legs = shotLegs(spec.hand);
  return spec.technique === 'glide' ? legs.rear : legs.front;
}

/** Metres per pixel from two taps on opposite edges of the circle. */
export function circleScale(circle: Calibration['circle']): number | null {
  if (!circle) return null;
  const d = Math.hypot(circle.x2 - circle.x1, circle.y2 - circle.y1);
  return d > 0 ? CIRCLE_DIAMETER_M / d : null;
}

/** Ballistic range without air drag, m. θ in degrees, h = release height above the landing level. */
export function predictDistance(v0: number, angleDeg: number, h: number): number {
  const s = Math.sin(angleDeg * DEG), c = Math.cos(angleDeg * DEG);
  return (v0 * c / G) * (v0 * s + Math.sqrt(v0 * v0 * s * s + 2 * G * h));
}

export interface Sensitivity { speedPlus: number; anglePlus: number; angleMinus: number }

/** Change of the forecast for +0.5 m/s and ±3°, m. */
export function sensitivity(v0: number, angleDeg: number, h: number): Sensitivity {
  const d = predictDistance(v0, angleDeg, h);
  return {
    speedPlus: predictDistance(v0 + 0.5, angleDeg, h) - d,
    anglePlus: predictDistance(v0, angleDeg + 3, h) - d,
    angleMinus: predictDistance(v0, angleDeg - 3, h) - d,
  };
}

export interface ReleaseParams {
  v0: number; angleDeg: number; heightM: number; distanceM: number;
  /** Gravity from a free parabola through the taps, m/s²; null when too few taps or too short a flight to tell. */
  gFit: number | null;
}

/** A free-gravity fit needs this many taps over this much real time; shorter tracks are dominated by tap noise. */
const G_CHECK_MIN_TAPS = 5;
const G_CHECK_MIN_SPAN_S = 0.2;
/** Beyond these relative deviations the forecast is flagged as unreliable. */
const G_TOLERANCE = 0.35;
const RESULT_TOLERANCE = 0.3;

/** Least-squares parabola y = a + b·x + c·x² (Cramer's rule on the normal equations); returns c. */
function quadCoef(xs: number[], ys: number[]): number | null {
  const s = [0, 0, 0, 0, 0], r = [0, 0, 0];
  xs.forEach((x, i) => {
    for (let k = 0; k <= 4; k++) s[k] += x ** k;
    for (let k = 0; k <= 2; k++) r[k] += ys[i] * x ** k;
  });
  const det3 = (m: number[][]) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const A = [[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]];
  const d = det3(A);
  if (Math.abs(d) < 1e-12) return null;
  return det3([[s[0], s[1], r[0]], [s[1], s[2], r[1]], [s[2], s[3], r[2]]]) / d;
}

export type ReleaseWarning = { kind: 'gravity'; g: number } | { kind: 'result'; pct: number };

/** Signs that the 2D fit does not hold: gravity off (wrong slow motion, taps in the hand) or far from the real result (camera not side-on). */
export function releaseWarnings(fit: ReleaseParams, resultM?: number): ReleaseWarning[] {
  const out: ReleaseWarning[] = [];
  if (fit.gFit !== null && Math.abs(fit.gFit / G - 1) > G_TOLERANCE) out.push({ kind: 'gravity', g: fit.gFit });
  if (resultM && resultM > 0 && Math.abs(fit.distanceM / resultM - 1) > RESULT_TOLERANCE) {
    out.push({ kind: 'result', pct: Math.round((fit.distanceM / resultM - 1) * 100) });
  }
  return out;
}

/** Least-squares line y = a + b·x. */
function linFit(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b };
}

/**
 * Release parameters from shot centre taps after release.
 * x is fitted as a line, y + ½gt² as a line (known gravity), both in real time; evaluated at `releaseTime`
 * (video s) or at the first tap. Height is above the circle level (mean y of the circle taps).
 * Taps before `releaseTime` are ignored: the shot is still in the hand there, not in free flight.
 * Assumes a side view perpendicular to the throw and square pixels.
 */
export function fitRelease(cal: Pick<Calibration, 'circle' | 'shotTrack'>, timeScale: number, releaseTime?: number): ReleaseParams | null {
  const scale = circleScale(cal.circle);
  const track = [...(cal.shotTrack ?? [])].filter(p => releaseTime === undefined || p.t >= releaseTime - 1e-6).sort((a, b) => a.t - b.t);
  if (!scale || !cal.circle || track.length < 2 || track[track.length - 1].t === track[0].t) return null;
  const groundY = (cal.circle.y1 + cal.circle.y2) / 2;
  const t0 = releaseTime ?? track[0].t;
  const ts = track.map(p => (p.t - t0) * timeScale);
  const X = linFit(ts, track.map(p => p.x * scale));
  const Y = linFit(ts, track.map((p, i) => (groundY - p.y) * scale + 0.5 * G * ts[i] ** 2));
  // at t = 0: horizontal speed is constant, vertical speed = b, height = a
  const vx = Math.abs(X.b), vy = Y.b, h = Y.a;
  const v0 = Math.hypot(vx, vy);
  const angleDeg = Math.atan2(vy, vx) / DEG;
  const span = ts[ts.length - 1] - ts[0];
  const c = track.length >= G_CHECK_MIN_TAPS && span >= G_CHECK_MIN_SPAN_S ? quadCoef(ts, track.map(p => (groundY - p.y) * scale)) : null;
  return { v0, angleDeg, heightM: h, distanceM: predictDistance(v0, angleDeg, Math.max(h, 0)), gFit: c === null ? null : -2 * c };
}

export interface ShotPhase { key: string; from: EventType; to: EventType; duration?: number }

const PHASES: { key: string; from: EventType; to: EventType }[] = [
  { key: 'entry', from: 'sp-start', to: 'sp-foot-off' },
  { key: 'transition', from: 'sp-foot-off', to: 'sp-power-position' },
  { key: 'singleSupport', from: 'sp-power-position', to: 'sp-front-foot-down' },
  { key: 'doubleSupport', from: 'sp-front-foot-down', to: 'sp-release' },
  { key: 'total', from: 'sp-start', to: 'sp-release' },
];

/** First marked time of each shot event, video s. */
export function shotEventTimes(events: AnalysisEvent[]): Partial<Record<EventType, number>> {
  const out: Partial<Record<EventType, number>> = {};
  for (const e of events) if (SHOT_EVENTS.includes(e.type) && out[e.type] === undefined) out[e.type] = e.videoTime;
  return out;
}

/** Phase durations in real seconds; a phase is missing when either event is unmarked or out of order. */
export function shotPhases(events: AnalysisEvent[], timeScale: number): ShotPhase[] {
  const t = shotEventTimes(events);
  return PHASES.map(p => {
    const a = t[p.from], b = t[p.to];
    return { ...p, duration: a !== undefined && b !== undefined && b > a ? (b - a) * timeScale : undefined };
  });
}

/** Phase names depend on the technique; this picks the locale key suffix. */
export function phaseLabelKey(key: string, technique: ShotTechnique): string {
  return key === 'entry' || key === 'transition' ? `${key}.${technique}` : key;
}

// ---- pose metrics ----

const IDX = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
} as const;
const sideOf = (f: Foot): Side => (f === 'L' ? 'left' : 'right');
const px = (p: Landmark, size: FrameSize): Pt => ({ x: p.x * size.width, y: p.y * size.height });
const pelvis = (lm: Landmark[], size: FrameSize): Pt => {
  const a = px(lm[23], size), b = px(lm[24], size);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

function nearest(frames: PoseFrame[], time: number, tolerance: number): PoseFrame | null {
  let best: PoseFrame | null = null;
  for (const f of frames) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  return best && Math.abs(best.time - time) <= tolerance ? best : null;
}

export interface PowerPositionAngles { rearKnee: number; trunk: number }

/** Rear (support) knee and trunk from vertical at the power position. Shoulder–hip separation needs a rear view. */
export function powerPositionAngles(frames: PoseFrame[], size: FrameSize, time: number, hand: Foot, fps: number): PowerPositionAngles | null {
  const f = nearest(frames, time, 1.5 / fps);
  if (!f) return null;
  const s = IDX[sideOf(shotLegs(hand).rear)];
  return { rearKnee: angle3(f.landmarks[s.hip], f.landmarks[s.knee], f.landmarks[s.ankle], size), trunk: torsoLean(f.landmarks, size) };
}

export interface ReleaseAngles {
  elbow: number;
  /** Elbow above (+) or below (−) the shoulder: metres with a scale, else pixels. */
  elbowHeight: number;
  elbowHeightUnit: 'm' | 'px';
  trunk: number;
  frontKnee: number;
}

export function releaseAngles(frames: PoseFrame[], size: FrameSize, time: number, hand: Foot, fps: number, scale: number | null): ReleaseAngles | null {
  const f = nearest(frames, time, 1.5 / fps);
  if (!f) return null;
  const lm = f.landmarks;
  const arm = IDX[sideOf(hand)], front = IDX[sideOf(shotLegs(hand).front)];
  const dy = px(lm[arm.shoulder], size).y - px(lm[arm.elbow], size).y; // screen y grows downward
  return {
    elbow: angle3(lm[arm.shoulder], lm[arm.elbow], lm[arm.wrist], size),
    elbowHeight: scale ? dy * scale : dy,
    elbowHeightUnit: scale ? 'm' : 'px',
    trunk: torsoLean(lm, size),
    frontKnee: angle3(lm[front.hip], lm[front.knee], lm[front.ankle], size),
  };
}

/** Length of the throwing wrist path between two video times, m. */
export function handPath(frames: PoseFrame[], size: FrameSize, from: number, to: number, hand: Foot, scale: number): number | null {
  const w = IDX[sideOf(hand)].wrist;
  const pts = frames.filter(f => f.time >= from && f.time <= to).map(f => px(f.landmarks[w], size));
  if (pts.length < 2) return null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len * scale;
}

type Joint = 'pelvis' | 'shoulder' | 'elbow' | 'wrist';
export const CHAIN: readonly Joint[] = ['pelvis', 'shoulder', 'elbow', 'wrist'];

function jointPx(lm: Landmark[], size: FrameSize, joint: Joint, hand: Foot): Pt {
  return joint === 'pelvis' ? pelvis(lm, size) : px(lm[IDX[sideOf(hand)][joint]], size);
}

/** Central-difference speed of a joint, px per real second, at frames[1..n-2]. */
function jointSpeeds(frames: PoseFrame[], size: FrameSize, joint: Joint, hand: Foot, timeScale: number): { time: number; v: number }[] {
  const out: { time: number; v: number }[] = [];
  for (let i = 1; i < frames.length - 1; i++) {
    const a = jointPx(frames[i - 1].landmarks, size, joint, hand), b = jointPx(frames[i + 1].landmarks, size, joint, hand);
    const dt = (frames[i + 1].time - frames[i - 1].time) * timeScale;
    if (dt > 0) out.push({ time: frames[i].time, v: Math.hypot(b.x - a.x, b.y - a.y) / dt });
  }
  return out;
}

export interface ChainPeak { joint: Joint; msBeforeRelease: number }

/**
 * Time of each joint's peak speed before release, ms of real time (proximal → distal should decrease).
 * Searched from `from` (the power position) to release. `fps` = frames per video second; null below MIN_CHAIN_FPS of real time.
 */
export function kinematicChain(frames: PoseFrame[], size: FrameSize, from: number, release: number, hand: Foot, fps: number, timeScale: number): ChainPeak[] | null {
  if (fps / timeScale < MIN_CHAIN_FPS) return null;
  const pad = 1.5 / fps;
  const win = frames.filter(f => f.time >= from - pad && f.time <= release + pad);
  if (win.length < 3) return null;
  return CHAIN.map(joint => {
    const sp = jointSpeeds(win, size, joint, hand, timeScale).filter(s => s.time <= release + 1e-9);
    if (!sp.length) return null;
    const peak = sp.reduce((a, b) => (b.v > a.v ? b : a));
    return { joint, msBeforeRelease: (release - peak.time) * timeScale * 1000 };
  }).filter((p): p is ChainPeak => p !== null);
}

/** Wrist and pelvis speed, m/s, for the chart; time = video s. */
export function speedSeries(frames: PoseFrame[], size: FrameSize, from: number, to: number, hand: Foot, scale: number, timeScale: number): { time: number; wrist: number; pelvis: number }[] {
  const win = frames.filter(f => f.time >= from && f.time <= to);
  const wrist = jointSpeeds(win, size, 'wrist', hand, timeScale);
  const pel = jointSpeeds(win, size, 'pelvis', hand, timeScale);
  return wrist.map((w, i) => ({ time: w.time, wrist: w.v * scale, pelvis: pel[i].v * scale }));
}

/** Mean pelvis speed over a phase = displacement / real duration, m/s. */
export function pelvisPhaseSpeed(frames: PoseFrame[], size: FrameSize, from: number, to: number, scale: number, timeScale: number, fps: number): number | null {
  const a = nearest(frames, from, 1.5 / fps), b = nearest(frames, to, 1.5 / fps);
  if (!a || !b || b.time <= a.time) return null;
  const pa = pelvis(a.landmarks, size), pb = pelvis(b.landmarks, size);
  return (Math.hypot(pb.x - pa.x, pb.y - pa.y) * scale) / ((b.time - a.time) * timeScale);
}

/**
 * Tap of the shot centre at video time t, snapped to the middle of the shown frame (as frame stepping does):
 * half a frame of error at 30 fps changes v0 by ~15 %. A tap on the same frame replaces the earlier one.
 * Kept sorted, at most 100.
 */
export function addShotTap(track: { t: number; x: number; y: number }[], tap: { t: number; x: number; y: number }, fps: number) {
  const t = Math.round(stepFrameTime(tap.t, fps, 0) * 1e6) / 1e6;
  return [...track.filter(p => Math.abs(p.t - t) >= 0.5 / fps), { ...tap, t }].sort((a, b) => a.t - b.t).slice(-100);
}

export interface ShotTrendPoint { label: string; v0: number | null; result: number | null; forecast: number | null }

/** One point per shot put attempt in time order: v0 and forecast from the shot taps, result as entered. */
export function shotTrend(runs: Pick<Run, 'kind' | 'name' | 'date' | 'createdAt' | 'events' | 'calibration' | 'shot'>[], scaleOf: (cal?: Calibration) => number): ShotTrendPoint[] {
  return runs
    .filter(r => r.kind === 'shotput')
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(r => {
      const fit = fitRelease(r.calibration ?? {}, scaleOf(r.calibration), shotEventTimes(r.events)['sp-release']);
      return { label: `${r.date} ${r.name}`, v0: fit?.v0 ?? null, forecast: fit?.distanceM ?? null, result: r.shot?.resultM ?? null };
    })
    .filter(p => p.v0 !== null || p.result !== null);
}
