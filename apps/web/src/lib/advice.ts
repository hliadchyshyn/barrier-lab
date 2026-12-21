import { DISCIPLINE_PRESETS, type AdviceRule, type AnalysisKind, type MetricKey, type Run } from '../types';
import { computeStats } from './compute';
import { computeHurdleMetrics } from './hurdleMetrics';
import { analyzeSprint, frameMs, timeScale } from './sprint';
import { fitRelease, shotEventTimes } from './shotput';
import type { StepRow } from './sprintSteps';

export { METRICS } from '../types';
export type { AdviceRule, MetricKey };
export const METRIC_UNIT: Record<MetricKey, 's' | 'm' | 'mps' | 'pct' | 'deg' | 'perS'> = {
  totalTime: 's', clearanceTime: 's', intervalTime: 's', vmax: 'mps', speedDrop: 'pct', stepLength: 'm', stepFrequency: 'perS',
  contactTime: 's', flightTime: 's', stepAsymmetry: 'pct', v0: 'mps', releaseAngle: 'deg', releaseHeight: 'm', predictedDistance: 'm',
};
export type RunMetrics = Partial<Record<MetricKey, number>>;

/**
 * A published reference for one metric, shown next to the athlete's value without a verdict: these are elite
 * numbers, not a target, so they never raise advice (thresholds are the coach's rules).
 */
export interface EliteRef {
  id: string; kind: AnalysisKind; metric: MetricKey; ref: { mean: number; sd: number }; source: string;
  minFps: number; // real frames per second, so that ±1 frame stays within the reference SD
  applies: (run: Run) => boolean;
}

const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};
const hurdleHeight = (run: Run) => (run.course ?? DISCIPLINE_PRESETS[run.discipline]?.course)?.hurdleHeight;
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.005;

const HANLEY_2021 = 'Hanley B. et al. (2021) Biomechanics of World-Class Men and Women Hurdlers. Front. Sports Act. Living 3:704308 — finalists, World Championships 2017';

export const ELITE_REFS: EliteRef[] = [
  { id: 'clearance-110mh', kind: 'hurdles', metric: 'clearanceTime', ref: { mean: 0.33, sd: 0.02 }, source: HANLEY_2021, minFps: 60,
    applies: r => r.discipline === '110m-hurdles' && near(hurdleHeight(r), 1.067) },
  { id: 'clearance-100mh', kind: 'hurdles', metric: 'clearanceTime', ref: { mean: 0.28, sd: 0.02 }, source: HANLEY_2021, minFps: 60,
    applies: r => r.discipline === '100m-hurdles' && near(hurdleHeight(r), 0.838) },
];

export interface EliteComparison {
  id: string; metric: MetricKey; ref: { mean: number; sd: number }; source: string;
  value?: number;    // the athlete's; absent when not measured or the video is too slow
  needsFps?: number; // set when the real frame rate is below what the reference needs
}

/** References that fit the run (event, hurdle height), with the athlete's value when the video is fast enough. */
export function eliteComparisons(run: Run, metrics: RunMetrics): EliteComparison[] {
  const kind = run.kind ?? 'hurdles';
  const ms = frameMs(run.calibration);
  const realFps = ms ? 1000 / ms : 0;
  return ELITE_REFS.filter(e => e.kind === kind && e.applies(run)).map(e => {
    const base = { id: e.id, metric: e.metric, ref: e.ref, source: e.source };
    return realFps + 1e-6 < e.minFps ? { ...base, needsFps: e.minFps } : { ...base, value: metrics[e.metric] };
  });
}

/** One number per metric for the run; `steps` comes from the pose and contacts (sprint only). */
export function runMetrics(run: Run, steps: StepRow[] = []): RunMetrics {
  const kind = run.kind ?? 'hurdles';
  if (kind === 'hurdles') {
    const rows = computeHurdleMetrics(run).rows;
    return {
      totalTime: computeStats(run).totalTime ?? undefined,
      clearanceTime: mean(rows.map(r => r.clearanceTime)),
      intervalTime: mean(rows.filter(r => r.hurdle > 1).map(r => r.intervalTime)),
    };
  }
  if (kind === 'sprint') {
    const a = analyzeSprint(run);
    const side = (f: 'L' | 'R') => mean(steps.filter(s => s.foot === f).map(s => s.lengthM));
    const [l, r] = [side('L'), side('R')];
    return {
      totalTime: a.totalTime ?? undefined,
      vmax: a.segments.length ? Math.max(...a.segments.map(s => s.speed)) : undefined,
      speedDrop: a.speedDrop ?? undefined,
      stepLength: mean(steps.map(s => s.lengthM)),
      stepFrequency: mean(steps.map(s => s.frequency)),
      contactTime: mean(steps.map(s => s.contactTime)),
      flightTime: mean(steps.map(s => s.flightTime)),
      stepAsymmetry: l !== undefined && r !== undefined ? (Math.abs(l - r) / ((l + r) / 2)) * 100 : undefined,
    };
  }
  const fit = run.calibration ? fitRelease(run.calibration, timeScale(run.calibration), shotEventTimes(run.events)['sp-release']) : null;
  return fit ? { v0: fit.v0, releaseAngle: fit.angleDeg, releaseHeight: fit.heightM, predictedDistance: fit.distanceM } : {};
}

export interface Advice { id: string; metric: MetricKey; value: number; op: '<' | '>'; threshold: number; text: string }

const fires = (v: number | undefined, op: '<' | '>', x: number): v is number => v !== undefined && (op === '<' ? v < x : v > x);

/** The coach's rules that fire for this run. */
export function evaluateAdvice(run: Run, metrics: RunMetrics, rules: AdviceRule[]): Advice[] {
  const kind = run.kind ?? 'hurdles';
  return rules.flatMap(r => {
    const v = metrics[r.metric];
    return r.kind === kind && fires(v, r.op, r.value) ? [{ id: r.id, metric: r.metric, value: v, op: r.op, threshold: r.value, text: r.text }] : [];
  });
}
