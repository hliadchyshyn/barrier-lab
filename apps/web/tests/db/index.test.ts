import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db';
import type { Run } from '../../src/types';

const sampleRun: Run = {
  id: 'test-1',
  name: 'Test Run',
  date: '2026-06-01',
  discipline: '110m-hurdles',
  hurdleCount: 10,
  events: [],
  notes: '',
  createdAt: Date.now(),
};

beforeEach(async () => {
  await db.runs.clear();
});

describe('db.runs', () => {
  it('saves and retrieves a run', async () => {
    await db.runs.put(sampleRun);
    const found = await db.runs.get('test-1');
    expect(found?.name).toBe('Test Run');
  });

  it('deletes a run', async () => {
    await db.runs.put(sampleRun);
    await db.runs.delete('test-1');
    const found = await db.runs.get('test-1');
    expect(found).toBeUndefined();
  });

  it('lists all runs', async () => {
    await db.runs.put(sampleRun);
    await db.runs.put({ ...sampleRun, id: 'test-2', name: 'Run 2' });
    const all = await db.runs.toArray();
    expect(all).toHaveLength(2);
  });
});

describe('version 3 migration', () => {
  it('upgrades a v2 record to kind = hurdles and keeps its data', async () => {
    const { default: Dexie } = await import('dexie');
    const { BarrierLabDB } = await import('../../src/db/schema');
    const name = 'migration-test-db';
    const legacy = new Dexie(name);
    legacy.version(2).stores({ runs: 'id, date, createdAt' });
    await legacy.table('runs').put({ ...sampleRun, id: 'legacy-1' });
    legacy.close();

    const upgraded = new BarrierLabDB(name);
    const run = await upgraded.runs.get('legacy-1');
    expect(run?.kind).toBe('hurdles');
    expect(run?.hurdleCount).toBe(10);
    await upgraded.poseCache.put({ runId: 'legacy-1', modelVersion: 'lite', frames: [], createdAt: 0 });
    expect(await upgraded.poseCache.get(['legacy-1', 'lite'])).toBeDefined();
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe('version 4 migration', () => {
  it('keeps v3 runs and pose cache, adds an empty drafts table', async () => {
    const { default: Dexie } = await import('dexie');
    const { BarrierLabDB } = await import('../../src/db/schema');
    const name = 'migration-v4-test-db';
    const v3 = new Dexie(name);
    v3.version(3).stores({ runs: 'id, date, createdAt, kind', poseCache: '[runId+modelVersion], runId' });
    await v3.table('runs').put({ ...sampleRun, id: 'v3-1', kind: 'sprint' });
    v3.close();

    const upgraded = new BarrierLabDB(name);
    expect((await upgraded.runs.get('v3-1'))?.kind).toBe('sprint');
    expect(await upgraded.drafts.count()).toBe(0);
    await upgraded.drafts.put({ runId: 'v3-1', events: [{ type: 'start', videoTime: 1 }], savedAt: 1 });
    expect((await upgraded.drafts.get('v3-1'))?.events).toHaveLength(1);
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe('version 5 migration', () => {
  it('opens a v4 database, keeps drafts and adds the camera-motion cache', async () => {
    const { default: Dexie } = await import('dexie');
    const { BarrierLabDB } = await import('../../src/db/schema');
    const name = 'migration-v5-test-db';
    const v4 = new Dexie(name);
    v4.version(4).stores({ runs: 'id, date, createdAt, kind', poseCache: '[runId+modelVersion], runId', drafts: 'runId' });
    await v4.table('drafts').put({ runId: 'r', events: [], savedAt: 1 });
    v4.close();
    const db5 = new BarrierLabDB(name);
    expect((await db5.drafts.get('r'))?.savedAt).toBe(1);
    await db5.panTracks.put({ runId: 'r', refTime: 1, times: [1], toRef: [[1, 0, 0, 0, 1, 0, 0, 0, 1]], createdAt: 0 });
    expect((await db5.panTracks.get('r'))?.times).toEqual([1]);
    db5.close();
    await Dexie.delete(name);
  });
});
