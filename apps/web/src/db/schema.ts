import Dexie, { type Table } from 'dexie';
import type { Run } from '../types';

/** Cached pose analysis; large and recomputable, so it never leaves the device. */
export interface PoseCacheEntry {
  runId: string;
  modelVersion: string;
  frames: unknown[];
  createdAt: number;
}

export class BarrierLabDB extends Dexie {
  runs!: Table<Run, string>;
  poseCache!: Table<PoseCacheEntry, [string, string]>;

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
  }
}
