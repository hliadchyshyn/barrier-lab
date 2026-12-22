import { describe, it, expect } from 'vitest';
import { toRun } from '../../src/lib/runRecord';
import { computeStats } from '../../src/lib/compute';

// Shape stored before stage 1: only discipline + hurdleCount, events without source
const legacyRow = {
  id: 'old', name: 'Old run', date: '2026-06-01', discipline: '60m-hurdles', hurdleCount: 3,
  notes: '', createdAt: '2026-06-01T10:00:00.000Z', userId: 'u', videoKey: null,
  events: [
    { type: 'start', videoTime: 0 },
    { type: 'hurdle', hurdleIndex: 1, videoTime: 2.75 },
    { type: 'hurdle', hurdleIndex: 2, videoTime: 4.1 },
    { type: 'hurdle', hurdleIndex: 3, videoTime: 5.42 },
    { type: 'finish', videoTime: 13.75 },
  ],
};

describe('legacy records', () => {
  it('open as hurdles sessions without inventing a course', () => {
    const run = toRun(legacyRow);
    expect(run.kind).toBe('hurdles');
    expect(run.discipline).toBe('60m-hurdles-men'); // legacy key without sex → men's event
    expect(toRun({ ...legacyRow, discipline: '400m-hurdles' }).discipline).toBe('400m-hurdles-men');
    expect(run.course).toBeUndefined();
    expect(run.shot).toBeUndefined();
    expect(run.createdAt).toBe(Date.parse('2026-06-01T10:00:00.000Z'));
  });

  it('give the same stats as before stage 1', () => {
    const stats = computeStats(toRun(legacyRow));
    expect(stats.totalTime).toBeCloseTo(13.75, 9);
    expect(stats.splits.map(s => [s.label, Number(s.duration.toFixed(6)), s.isInterHurdle])).toEqual([
      ['Start→H1', 2.75, false],
      ['H1→H2', 1.35, true],
      ['H2→H3', 1.32, true],
      ['H3→Finish', 8.33, false],
    ]);
    expect(stats.consistency).toBeCloseTo(0.015, 9);
    expect(stats.bestHurdleIndex).toBe(2);
    expect(stats.worstHurdleIndex).toBe(1);
    // the legacy 60 m key now means the men's event, whose geometry gives the inter-hurdle speeds
    expect(stats.splits.find(s => s.label === 'H1→H2')?.speed).toBeCloseTo(9.14 / 1.35, 6);
  });
});

describe('slow motion', () => {
  it('divides hurdle splits by the slow-motion factor', () => {
    const run = { ...toRun(legacyRow), calibration: { mode: 'none' as const, fps: 30, slowMoFactor: 2 } };
    const stats = computeStats(run);
    expect(stats.totalTime).toBeCloseTo(13.75 / 2, 9);
    expect(stats.splits[1].duration).toBeCloseTo(1.35 / 2, 9);
  });
});
