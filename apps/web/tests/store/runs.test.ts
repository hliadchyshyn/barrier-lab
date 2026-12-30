import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/db';
import { useRunsStore } from '../../src/store/runs';
import type { Run } from '../../src/types';

const run = { id: 'r1', createdAt: 1 } as Run;
let calls: string[];

describe('deleteRun', () => {
  beforeEach(async () => {
    calls = [];
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({ removeEntry: async (name: string) => { calls.push(name); } }) } });
    await db.runs.put(run);
    useRunsStore.setState({ runs: [run] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the local video and the session when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(useRunsStore.getState().deleteRun('r1')).rejects.toThrow('Failed to fetch');
    expect(calls).toEqual([]);
    expect(await db.runs.get('r1')).toBeDefined();
    expect(useRunsStore.getState().runs).toHaveLength(1);
  });

  it('deletes on the server first, then locally', async () => {
    vi.stubGlobal('fetch', async (url: string) => { calls.push(url); return new Response('{"ok":true}'); });
    await useRunsStore.getState().deleteRun('r1');
    expect(calls).toEqual(['/api/runs/r1/video', '/api/runs/r1', 'video-r1']);
    expect(await db.runs.get('r1')).toBeUndefined();
    expect(useRunsStore.getState().runs).toHaveLength(0);
  });
});
