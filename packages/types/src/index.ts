export type AnalysisKind = 'hurdles' | 'sprint' | 'shotput';

/** Per-run numbers an advice rule can test. */
export const METRICS = {
  hurdles: ['totalTime', 'clearanceTime', 'intervalTime'],
  sprint: [
    'totalTime', 'vmax', 'speedDrop', 'stepLength', 'stepFrequency', 'contactTime', 'flightTime', 'stepAsymmetry',
    // first contact after the blocks (angles in the convention of Walker et al. 2021: segments from the forward horizontal)
    'gc1TrunkTD', 'gc1TrunkTO', 'gc1ShankTD', 'gc1ShankTO', 'gc1AnkleTD', 'gc1Contact',
    // steps at top speed (≥ 95% of the best segment); joint angles are inner, 180° = straight
    'mvStepLength', 'mvStepFrequency', 'mvContact', 'mvFlight',
    'mvHipTD', 'mvKneeTD', 'mvAnkleTD', 'mvHipTO', 'mvKneeTO', 'mvAnkleTO',
  ],
  shotput: ['v0', 'releaseAngle', 'releaseHeight', 'predictedDistance'],
} as const satisfies Record<AnalysisKind, readonly string[]>;
export type MetricKey = (typeof METRICS)[AnalysisKind][number];

/** A coach's own rule, saved in the profile: when `metric op value`, show `text`. */
export interface AdviceRule { id: string; kind: AnalysisKind; metric: MetricKey; op: '<' | '>'; value: number; text: string }
export type Sex = 'men' | 'women';

/** Track geometry for hurdles and sprint. All distances in metres. */
export interface CourseSpec {
  distance: number;
  hurdleCount: number;          // 0 for sprint
  firstHurdle?: number;         // start → 1st hurdle
  spacing?: number | number[];  // between hurdles: one value (even) or one per gap
  hurdleHeight?: number;        // reference only
  marks: number[];              // positions of all marks (cones, lines, hurdles)
  startType?: StartType;        // sprint only
}

export type StartType = 'blocks' | 'standing' | 'flying';

export interface Calibration {
  mode: 'none' | 'marks' | 'static-homography' | 'pan-tracking';
  points?: { t: number; markIndex: number; x: number; y: number }[];
  fps: number;
  slowMoFactor?: number;
  bodyMassKg?: number;
  heightM?: number;
  windMs?: number;              // + = tailwind
  startDistanceM?: number;      // camera → start line; a start marked by ear lags by distance / speed of sound
  circle?: { x1: number; y1: number; x2: number; y2: number }; // shot put: two taps on the circle edges, frame px
  shotTrack?: { t: number; x: number; y: number }[];          // shot put: shot centre after release, video time + frame px
  homography?: TrackRect;       // sprint mode C (fixed camera) or D (panning), four cones on the track plane
}

/**
 * A rectangle of four cones on the track, tapped in frame px in this order:
 * start-near, start-far, end-far, end-near (near = closer to the camera).
 * lengthM runs along the track, widthM across it; startM = distance of the start-side cones from the start line.
 */
export interface TrackRect {
  img: { x: number; y: number }[];
  lengthM: number;
  widthM: number;
  startM: number;
  time?: number;     // video s of the frame the cones were tapped in (mode D maps every frame back to it)
  panning?: boolean; // mode D: the camera pans; experimental
}

export type ShotTechnique = 'glide' | 'rotational';

/** Shot put attempt settings. Leg names are for a right-hander; hand 'L' mirrors them. */
export interface ShotSpec {
  technique: ShotTechnique;
  hand: 'R' | 'L';
  massKg: number;
  resultM?: number;
}

export type EventType =
  | 'start' | 'finish' | 'hurdle' | 'takeoff'
  | 'mark'
  | 'touchdown' | 'toeoff'
  | 'reaction' | 'first-move'
  | 'sp-start' | 'sp-foot-off' | 'sp-power-position' | 'sp-front-foot-down' | 'sp-release';

export const EVENT_TYPES: readonly EventType[] = [
  'start', 'finish', 'hurdle', 'takeoff', 'mark', 'touchdown', 'toeoff', 'reaction', 'first-move',
  'sp-start', 'sp-foot-off', 'sp-power-position', 'sp-front-foot-down', 'sp-release',
];

export interface AnalysisEvent {
  type: EventType;
  hurdleIndex?: number; // 1-based: 'hurdle' = touchdown of the lead leg after hurdle n; 'takeoff' = last contact before hurdle n
  markIndex?: number;   // index into course.marks, for type === 'mark'
  foot?: 'L' | 'R';
  source?: 'manual' | 'auto'; // absent on records created before stage 1 = manual
  confidence?: number;        // 0..1, auto events only
  videoTime: number;          // seconds from video start
}

/** @deprecated use AnalysisEvent */
export type HurdleEvent = AnalysisEvent;

/** Builds a hurdle course; marks = hurdle positions from the start line. */
export function hurdleCourse(
  distance: number, hurdleCount: number, firstHurdle: number,
  spacing: number | number[], hurdleHeight?: number,
): CourseSpec {
  const gaps = Array.isArray(spacing) ? spacing : Array(Math.max(0, hurdleCount - 1)).fill(spacing);
  const marks: number[] = [];
  for (let i = 0; i < hurdleCount; i++) {
    marks.push(round(i === 0 ? firstHurdle : marks[i - 1] + gaps[i - 1]));
  }
  return { distance, hurdleCount, firstHurdle, spacing, hurdleHeight, marks };
}

function round(v: number) { return Math.round(v * 1000) / 1000; }

export interface HeightOption { group: 'senior' | 'u20' | 'u18'; height: number }

export interface DisciplinePreset {
  label: string;
  hurdleCount: number;
  sex?: Sex;
  course?: CourseSpec;        // absent: geometry unknown (custom or ambiguous legacy key)
  heights?: HeightOption[];   // first = senior default
  legacy?: boolean;           // kept so old records resolve, not offered for new runs
}

export type Discipline =
  | '60m-hurdles-men' | '60m-hurdles-women'
  | '100m-hurdles' | '110m-hurdles'
  | '400m-hurdles-men' | '400m-hurdles-women'
  | '60m-hurdles' | '400m-hurdles' // legacy keys (sex unknown)
  | 'custom';

// World Athletics Competition Rules (Technical Rules, Rule 22 table). Youth heights per WA U18/U20 specs.
const H110 = [{ group: 'senior', height: 1.067 }, { group: 'u20', height: 0.991 }, { group: 'u18', height: 0.914 }] as HeightOption[];
const H100 = [{ group: 'senior', height: 0.838 }, { group: 'u18', height: 0.762 }] as HeightOption[];
const H400M = [{ group: 'senior', height: 0.914 }, { group: 'u18', height: 0.838 }] as HeightOption[];
const H400W = [{ group: 'senior', height: 0.762 }] as HeightOption[];

export const DISCIPLINE_PRESETS: Record<Discipline, DisciplinePreset> = {
  '60m-hurdles-men':    { label: '60m Hurdles (men)',    hurdleCount: 5,  sex: 'men',   heights: H110,  course: hurdleCourse(60, 5, 13.72, 9.14, 1.067) },
  '60m-hurdles-women':  { label: '60m Hurdles (women)',  hurdleCount: 5,  sex: 'women', heights: H100,  course: hurdleCourse(60, 5, 13.0, 8.5, 0.838) },
  '100m-hurdles':       { label: '100m Hurdles (women)', hurdleCount: 10, sex: 'women', heights: H100,  course: hurdleCourse(100, 10, 13.0, 8.5, 0.838) },
  '110m-hurdles':       { label: '110m Hurdles (men)',   hurdleCount: 10, sex: 'men',   heights: H110,  course: hurdleCourse(110, 10, 13.72, 9.14, 1.067) },
  '400m-hurdles-men':   { label: '400m Hurdles (men)',   hurdleCount: 10, sex: 'men',   heights: H400M, course: hurdleCourse(400, 10, 45, 35, 0.914) },
  '400m-hurdles-women': { label: '400m Hurdles (women)', hurdleCount: 10, sex: 'women', heights: H400W, course: hurdleCourse(400, 10, 45, 35, 0.762) },
  // Legacy: 400 m spacing is identical for both sexes, so the geometry is still known; 60 m is not.
  '60m-hurdles':        { label: '60m Hurdles',          hurdleCount: 5,  legacy: true },
  '400m-hurdles':       { label: '400m Hurdles',         hurdleCount: 10, legacy: true, course: hurdleCourse(400, 10, 45, 35) },
  'custom':             { label: 'Custom',               hurdleCount: 10 },
};

export interface Run {
  id: string;
  name: string;
  date: string;        // ISO date string
  kind?: AnalysisKind; // absent on records created before stage 1 = 'hurdles'
  discipline: Discipline;
  hurdleCount: number;
  course?: CourseSpec;
  calibration?: Calibration;
  shot?: ShotSpec;     // shotput only
  events: AnalysisEvent[];
  notes: string;
  createdAt: number;   // Unix timestamp ms
}

export interface SplitStat {
  label: string;
  duration: number;
  isInterHurdle: boolean;
  isPB?: boolean;
  distance?: number;   // metres, only when known exactly from the course
  speed?: number;      // m/s = distance / duration
}

export interface RunStats {
  totalTime: number | null;
  splits: SplitStat[];
  interHurdleSplits: number[];
  consistency: number | null;
  bestHurdleIndex: number | null;
  worstHurdleIndex: number | null;
}

export interface SplitDelta {
  label: string;
  durationA: number | null;
  durationB: number | null;
  delta: number | null; // B - A, negative = B faster
}
