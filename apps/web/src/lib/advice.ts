import { DISCIPLINE_PRESETS, type AdviceRule, type AnalysisKind, type MetricKey, type Run } from '../types';
import { computeStats } from './compute';
import { computeHurdleMetrics } from './hurdleMetrics';
import { analyzeSprint, frameMs, timeScale } from './sprint';
import { fitRelease, shotEventTimes } from './shotput';
import type { StepRow } from './sprintSteps';
import { firstContactAngles, maxVelocityAngles, topSpeedSteps, type PoseInput } from './sprintAngles';

export { METRICS } from '../types';
export type { AdviceRule, MetricKey };
export const METRIC_UNIT: Record<MetricKey, 's' | 'm' | 'mps' | 'pct' | 'deg' | 'perS'> = {
  totalTime: 's', clearanceTime: 's', intervalTime: 's', vmax: 'mps', speedDrop: 'pct', stepLength: 'm', stepFrequency: 'perS',
  contactTime: 's', flightTime: 's', stepAsymmetry: 'pct', v0: 'mps', releaseAngle: 'deg', releaseHeight: 'm', predictedDistance: 'm',
  gc1TrunkTD: 'deg', gc1TrunkTO: 'deg', gc1ShankTD: 'deg', gc1ShankTO: 'deg', gc1AnkleTD: 'deg', gc1Contact: 's',
  mvStepLength: 'm', mvStepFrequency: 'perS', mvContact: 's', mvFlight: 's',
  mvHipTD: 'deg', mvKneeTD: 'deg', mvAnkleTD: 'deg', mvHipTO: 'deg', mvKneeTO: 'deg', mvAnkleTO: 'deg',
};
export type RunMetrics = Partial<Record<MetricKey, number>>;

/**
 * A published reference for one metric, shown next to the athlete's value without a verdict: these are elite
 * numbers, not a target, so they never raise advice (thresholds are the coach's rules).
 * `population` and `note` are i18n keys under advice.elite.pop.* and advice.elite.note.*.
 */
export interface EliteRef {
  id: string; kind: AnalysisKind; metric: MetricKey; ref: { mean: number; sd: number }; source: string;
  population: string; note?: string;
  minFps: number; // real frames per second, so that ±1 frame stays within the reference SD; 0 = any
  applies: (run: Run) => boolean;
}

const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};
const near = (a: number | undefined, b: number, tol = 0.005) => a !== undefined && Math.abs(a - b) < tol;
/** Senior hurdle geometry: 60 m H shares the 110 m H / 100 m H height and spacing, and so does a custom course. */
const hurdleGeometry = (run: Run, height: number, spacing: number) => {
  const c = run.course ?? DISCIPLINE_PRESETS[run.discipline]?.course;
  return near(c?.hurdleHeight, height) && typeof c?.spacing === 'number' && near(c.spacing, spacing, 0.01);
};
const shot = (run: Run, massKg: number) => near(run.shot?.massKg, massKg, 0.01);

const HANLEY_2021 = 'Hanley B. et al. (2021) Biomechanics of World-Class Men and Women Hurdlers. Front. Sports Act. Living 3:704308';
// shortcut: shot put numbers are copied from the team's research notes; the PDFs refused automated download (403).
// Check against the originals when someone has them open.
const SCHAA_2010 = 'Schaa W. (2010) Biomechanical Analysis of the Shot Put at the 2009 IAAF World Championships. New Studies in Athletics 25:3/4';
const IDN = 'Normative kinematic parameters for Indonesian shot put athletes (glide). Jurnal Pendidikan Jasmani dan Olahraga';

const hurdleRef = (id: string, mean: number, height: number, spacing: number, population: string, note: string): EliteRef => ({
  id, kind: 'hurdles', metric: 'clearanceTime', ref: { mean, sd: 0.02 }, source: HANLEY_2021, population, note, minFps: 60,
  applies: r => hurdleGeometry(r, height, spacing),
});

type ShotRow = [MetricKey, number, number];
const shotRefs = (id: string, massKg: number, rows: ShotRow[], source: string, population: string,
  extra: (r: Run) => boolean = () => true, note?: string): EliteRef[] =>
  rows.map(([metric, m, sd]) => ({
    id: `${id}-${metric}`, kind: 'shotput', metric, ref: { mean: m, sd }, source, population, note, minFps: 0,
    applies: r => shot(r, massKg) && extra(r),
  }));

const WALKER_2021 = 'Walker J. et al. (2021) Kinematic factors associated with start performance in World-class male sprinters. Table 2 (accepted manuscript, eprints.glos.ac.uk/9874)';
// shortcut: copied from the team's research notes; the journal and PMC refused automated download. Check against
// Mattes et al. 2021 Table 2–3 when someone has the paper open.
const MATTES_2021 = 'Mattes K., Wolff S., Alizadeh S. (2021) Kinematic Stride Characteristics of Maximal Sprint Running of Elite Sprinters. J Hum Kinet 77:15–24';

type Row = [MetricKey, number, number, number]; // metric, mean, sd, minFps
const sprintRefs = (id: string, rows: Row[], source: string, population: string, note: string,
  applies: (r: Run) => boolean = () => true): EliteRef[] =>
  rows.map(([metric, m, sd, minFps]) => ({ id: `${id}-${metric}`, kind: 'sprint', metric, ref: { mean: m, sd }, source, population, note, minFps, applies }));

export const ELITE_REFS: EliteRef[] = [
  hurdleRef('clearance-men', 0.33, 1.067, 9.14, 'wc17Men', 'h6'),
  hurdleRef('clearance-women', 0.28, 0.838, 8.5, 'wc17Women', 'h5'),
  ...shotRefs('wc09-men', 7.26, [['v0', 13.83, 0.24], ['releaseAngle', 36.0, 2.8], ['releaseHeight', 2.23, 0.15]], SCHAA_2010, 'wc09Men'),
  // The report prints women's release height as "22.00 ± 0.10 m"; 2.00 m is meant.
  ...shotRefs('wc09-women', 4, [['v0', 13.3, 0.22], ['releaseAngle', 36.8, 1.6], ['releaseHeight', 2.0, 0.1]], SCHAA_2010, 'wc09Women'),
  ...shotRefs('idn-men', 7.26, [['v0', 11.84, 0.76], ['releaseAngle', 36.8, 3.2], ['releaseHeight', 2.08, 0.12]], IDN, 'idnMen',
    r => r.shot?.technique === 'glide', 'national'),
  ...shotRefs('idn-women', 4, [['v0', 9.92, 0.68], ['releaseAngle', 38.4, 2.9], ['releaseHeight', 1.94, 0.1]], IDN, 'idnWomen',
    r => r.shot?.technique === 'glide', 'national'),
  // 1 frame must stay within about one SD: 60 fps for angles (they change slowly), 120 fps for 0.014 s contacts
  ...sprintRefs('wi18', [
    ['gc1TrunkTD', 39, 3, 60], ['gc1TrunkTO', 43, 3, 60], ['gc1ShankTD', 35, 3, 60], ['gc1ShankTO', 26, 3, 60],
    ['gc1AnkleTD', 87, 8, 60], ['gc1Contact', 0.175, 0.014, 120],
  ], WALKER_2021, 'wi18Men', 'firstContact', r => r.course?.startType === 'blocks'),
  ...sprintRefs('ger', [
    ['mvStepLength', 2.32, 0.11, 0], ['mvStepFrequency', 4.56, 0.22, 120], ['mvContact', 0.096, 0.007, 120], ['mvFlight', 0.124, 0.007, 120],
    ['mvHipTD', 147, 8, 60], ['mvKneeTD', 156, 6, 60], ['mvAnkleTD', 127, 7, 60],
    ['mvHipTO', 181, 5, 60], ['mvKneeTO', 155, 7, 60], ['mvAnkleTO', 147, 7, 60],
  ], MATTES_2021, 'gerMen', 'maxVelocity'),
];

export interface EliteComparison {
  id: string; metric: MetricKey; ref: { mean: number; sd: number }; source: string; population: string; note?: string;
  value?: number;    // the athlete's; absent when not measured or the video is too slow
  needsFps?: number; // set when the real frame rate is below what the reference needs
}

/** References that fit the run (event, hurdle height), with the athlete's value when the video is fast enough. */
export function eliteComparisons(run: Run, metrics: RunMetrics): EliteComparison[] {
  const kind = run.kind ?? 'hurdles';
  const ms = frameMs(run.calibration);
  const realFps = ms ? 1000 / ms : 0;
  return ELITE_REFS.filter(e => e.kind === kind && e.applies(run)).map(e => {
    const base = { id: e.id, metric: e.metric, ref: e.ref, source: e.source, population: e.population, note: e.note };
    return realFps + 1e-6 < e.minFps ? { ...base, needsFps: e.minFps } : { ...base, value: metrics[e.metric] };
  });
}

/** One number per metric for the run; `steps` and `pose` come from the pose and contacts (sprint only). */
export function runMetrics(run: Run, steps: StepRow[] = [], pose: PoseInput | null = null): RunMetrics {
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
    const top = topSpeedSteps(steps, a.topWindow);
    return {
      ...firstContactAngles(steps, a.onset, timeScale(run.calibration), pose),
      ...maxVelocityAngles(top, pose),
      mvStepLength: mean(top.map(s => s.lengthM)),
      mvStepFrequency: mean(top.map(s => s.frequency)),
      mvContact: mean(top.map(s => s.contactTime)),
      mvFlight: mean(top.map(s => s.flightTime)),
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
