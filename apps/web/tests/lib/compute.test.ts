import { describe, it, expect } from 'vitest';
import { computeStats, computeDelta, formatTime, markPersonalBests, splitLabel, stdDev } from '../../src/lib/compute';
import type { HurdleEvent, Run } from '../../src/types';

const events: HurdleEvent[] = [
  { type: 'start',  videoTime: 0.00 },
  { type: 'hurdle', hurdleIndex: 1, videoTime: 2.75 },
  { type: 'hurdle', hurdleIndex: 2, videoTime: 4.10 },
  { type: 'hurdle', hurdleIndex: 3, videoTime: 5.42 },
  { type: 'finish', videoTime: 13.75 },
];

const makeRun = (evts: HurdleEvent[]): Run => ({
  id: '1', name: 'Test', date: '2026-06-01',
  discipline: '110m-hurdles', hurdleCount: 3,
  events: evts, notes: '', createdAt: 0,
});

describe('computeStats', () => {
  it('calculates total time', () => {
    const stats = computeStats(makeRun(events));
    expect(stats.totalTime).toBeCloseTo(13.75);
  });

  it('calculates splits correctly', () => {
    const stats = computeStats(makeRun(events));
    expect(stats.splits[0].label).toBe('Start→H1');
    expect(stats.splits[0].duration).toBeCloseTo(2.75);
    expect(stats.splits[1].label).toBe('H1→H2');
    expect(stats.splits[1].duration).toBeCloseTo(1.35);
    expect(stats.splits[3].label).toBe('H3→Finish');
    expect(stats.splits[3].duration).toBeCloseTo(8.33);
  });

  it('identifies inter-hurdle splits', () => {
    const stats = computeStats(makeRun(events));
    const inter = stats.splits.filter(s => s.isInterHurdle);
    expect(inter).toHaveLength(2); // H1→H2, H2→H3
  });

  it('returns null stats when events are incomplete', () => {
    const stats = computeStats(makeRun([{ type: 'start', videoTime: 0 }]));
    expect(stats.totalTime).toBeNull();
  });

  it('computes what exists when marked out of order: no start, a hurdle skipped', () => {
    const stats = computeStats(makeRun([
      { type: 'finish', videoTime: 13.75 },
      { type: 'hurdle', hurdleIndex: 3, videoTime: 5.42 },
      { type: 'hurdle', hurdleIndex: 1, videoTime: 2.75 },
    ]));
    expect(stats.totalTime).toBeNull();
    expect(stats.splits.map(s => s.label)).toEqual(['H1→H3', 'H3→Finish']);
    expect(stats.splits[0].duration).toBeCloseTo(2.67);
  });

  it('finds best and worst hurdle by inter-hurdle split', () => {
    const stats = computeStats(makeRun(events));
    // H1→H2 = 1.35, H2→H3 = 1.32 → best is H2→H3 (index 2), worst is H1→H2 (index 1)
    expect(stats.bestHurdleIndex).toBe(2);
    expect(stats.worstHurdleIndex).toBe(1);
  });

  it('names no best or worst when the intervals are equal, float noise included', () => {
    // 4.1 - 2.75 and 5.45 - 4.1 differ in the last bits
    const stats = computeStats(makeRun([2.75, 4.1, 5.45].map((videoTime, i) => ({ type: 'hurdle', hurdleIndex: i + 1, videoTime }))));
    expect(stats.bestHurdleIndex).toBeNull();
    expect(stats.worstHurdleIndex).toBeNull();
  });
});

describe('computeDelta', () => {
  it('computes delta between two stat sets', () => {
    const a = computeStats(makeRun(events));
    const b = computeStats(makeRun([
      { type: 'start', videoTime: 0 },
      { type: 'hurdle', hurdleIndex: 1, videoTime: 2.80 },
      { type: 'hurdle', hurdleIndex: 2, videoTime: 4.05 },
      { type: 'hurdle', hurdleIndex: 3, videoTime: 5.30 },
      { type: 'finish', videoTime: 13.60 },
    ]));
    const delta = computeDelta(a, b);
    expect(delta[0].delta).toBeCloseTo(0.05);  // B Start→H1 is 0.05s slower
    expect(delta[1].delta).toBeCloseTo(-0.10); // B H1→H2 is 0.10s faster
  });
});

describe('formatTime', () => {
  it('formats sub-minute times as SS.mm', () => {
    expect(formatTime(13.75)).toBe('13.75');
  });
  it('formats over-minute times as M:SS.mm', () => {
    expect(formatTime(63.45)).toBe('1:03.45');
  });
});

describe('stdDev', () => {
  it('calculates standard deviation', () => {
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.0);
  });
  it('returns 0 for single value', () => {
    expect(stdDev([5])).toBe(0);
  });
});

describe('splitLabel', () => {
  it('shows the start and finish ends in the UI language and leaves hurdle names alone', () => {
    expect(splitLabel('Start→H1', 'Старт', 'Фініш')).toBe('Старт→H1');
    expect(splitLabel('H5→Finish', 'Старт', 'Фініш')).toBe('H5→Фініш');
    expect(splitLabel('Start→Finish', 'Старт', 'Фініш')).toBe('Старт→Фініш');
    expect(splitLabel('H1→H2', 'Старт', 'Фініш')).toBe('H1→H2');
  });
});

describe('markPersonalBests', () => {
  const split = (label: string, duration: number) => ({ label, duration, isInterHurdle: true });
  it('marks a split only when it beats the same split in other runs', () => {
    const marked = markPersonalBests([split('H1→H2', 1.05), split('H2→H3', 1.1), split('H3→H4', 1.2)],
      [split('H1→H2', 1.08), split('H2→H3', 1.1)]);
    expect(marked.map(s => s.isPB)).toEqual([true, false, false]); // tie is not a PB; H3→H4 has nothing to beat
  });
  it('marks nothing on the first run of a discipline', () => {
    expect(markPersonalBests([split('H1→H2', 1.05)], []).some(s => s.isPB)).toBe(false);
  });
});
