import Dexie, { type Table } from 'dexie';
import type { AnalysisEvent, Calibration, Run } from '../types';

/** Hand-corrected landmarks: raw frame index → landmark index → normalized point. */
export type PoseEdits = Record<number, Record<number, { x: number; y: number }>>;

/** Cached pose analysis; large and recomputable, so it never leaves the device. */
export interface PoseCacheEntry {
  runId: string;
  modelVersion: string;
  frames: unknown[];
  createdAt: number;
  range?: [number, number]; // analysed video time, s
  size?: { width: number; height: number }; // upright frame size, px
  pick?: { frame: number; pose: number };   // chosen athlete (before anchors; read when picks is absent)
  picks?: { frame: number; pose: number }[]; // frames where the user tapped the athlete
  edits?: PoseEdits;                        // landmarks moved by hand
}

/** Marking not yet confirmed by the server; survives a closed tab and offline use. */
export interface DraftEntry {
  runId: string;
  events: AnalysisEvent[];
  calibration?: Calibration;
  savedAt: number;
}

/** Camera motion for mode D (panning camera), derived from the video; recomputable, never leaves the device. */
export interface PanTrackEntry {
  runId: string;
  refTime: number;                 // the frame the cones were tapped in
  times: number[];                 // decoded frames, video s
  toRef: (number[] | null)[];      // per frame: 3×3 row-major, frame px → px of the frame at refTime
  createdAt: number;
}

export class BarrierLabDB extends Dexie {
  runs!: Table<Run, string>;
  poseCache!: Table<PoseCacheEntry, [string, string]>;
  drafts!: Table<DraftEntry, string>;
  panTracks!: Table<PanTrackEntry, string>;

  constructor(name = 'barrier-lab-db') {
    super(name);
    this.version(1).stores({
      runs: 'id, date, createdAt',
    });
    // version 2: videos table dropped — video files live in OPFS
    this.version(2).stores({
      runs: 'id, date, createdAt',
      videos: null,
    });
    // version 3: analysis sessions (kind, course, calibration) + pose cache
    this.version(3).stores({
      runs: 'id, date, createdAt, kind',
      poseCache: '[runId+modelVersion], runId',
    }).upgrade(tx => tx.table('runs').toCollection().modify(run => {
      if (!run.kind) run.kind = 'hurdles';
    }));
    // version 4: autosave drafts
    this.version(4).stores({ drafts: 'runId' });
    // version 5: camera motion for sprint mode D
    this.version(5).stores({ panTracks: 'runId' });
  }
}
