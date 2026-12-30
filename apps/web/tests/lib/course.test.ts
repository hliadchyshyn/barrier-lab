import { describe, it, expect } from 'vitest';
import { DISCIPLINE_PRESETS } from '../../src/types';
import { buildCourse, gaps, lastSegment, resolveCourse, sameCourse, validateCourse } from '../../src/lib/course';
import { computeStats } from '../../src/lib/compute';
import type { Discipline, Run } from '../../src/types';

// World Athletics: [to 1st, between, after last, count, height]
const WA: [Discipline, number, number, number, number, number][] = [
  ['110m-hurdles',       13.72, 9.14, 14.02, 10, 1.067],
  ['100m-hurdles',       13.00, 8.50, 10.50, 10, 0.838],
  ['60m-hurdles-men',    13.72, 9.14,  9.72,  5, 1.067],
  ['60m-hurdles-women',  13.00, 8.50, 13.00,  5, 0.838],
  ['400m-hurdles-men',   45.00, 35.0, 40.00, 10, 0.914],
  ['400m-hurdles-women', 45.00, 35.0, 40.00, 10, 0.762],
];

describe('discipline presets', () => {
  it.each(WA)('%s matches World Athletics geometry', (key, first, between, after, count, height) => {
    const c = DISCIPLINE_PRESETS[key].course!;
    expect(c.hurdleCount).toBe(count);
    expect(c.marks[0]).toBeCloseTo(first, 3);
    expect(gaps(c).every(g => Math.abs(g - between) < 1e-3)).toBe(true);
    expect(lastSegment(c)).toBeCloseTo(after, 3);
    expect(c.hurdleHeight).toBe(height);
  });

});

describe('custom course', () => {
  const input = { distance: 40, hurdleCount: 4, firstHurdle: 12, spacing: 8 };

  it('builds marks and the last segment', () => {
    const c = buildCourse(input);
    expect(c.marks).toEqual([12, 20, 28, 36]);
    expect(lastSegment(c)).toBe(4);
    expect(validateCourse(input)).toEqual([]);
  });

  it('supports uneven spacing', () => {
    const c = buildCourse({ ...input, spacing: [7, 8, 9] });
    expect(c.marks).toEqual([12, 19, 27, 36]);
  });

  it('rejects a negative last segment and wrong gap count', () => {
    expect(validateCourse({ ...input, spacing: 10 })).toEqual(['lastSegment']);
    expect(validateCourse({ ...input, spacing: [8, 8] })).toContain('spacing');
    expect(validateCourse({ ...input, hurdleCount: 16 })).toContain('hurdleCount');
  });

  it('allows 0 hurdles (sprint)', () => {
    expect(validateCourse({ ...input, hurdleCount: 0, firstHurdle: 0 })).toEqual([]);
    expect(buildCourse({ ...input, hurdleCount: 0 }).marks).toEqual([]);
  });

  it('gives m/s on every hurdle interval: 40 m, 4 hurdles, 12 / 8 m', () => {
    const run: Run = {
      id: 'c', name: 'c', date: '2026-12-21', discipline: 'custom', hurdleCount: 4,
      course: buildCourse(input), notes: '', createdAt: 0,
      events: [
        { type: 'start', videoTime: 0 },
        { type: 'hurdle', hurdleIndex: 1, videoTime: 2.5 },
        { type: 'hurdle', hurdleIndex: 2, videoTime: 3.5 },
        { type: 'hurdle', hurdleIndex: 3, videoTime: 4.6 },
        { type: 'hurdle', hurdleIndex: 4, videoTime: 5.6 },
        { type: 'finish', videoTime: 6.2 },
      ],
    };
    const s = computeStats(run).splits;
    expect(s.filter(x => x.isInterHurdle).map(x => x.speed)).toEqual([8, 8 / 1.1, 8].map(v => expect.closeTo(v, 6)));
    // touchdown offset unknown → no invented metres on start→H1 / H4→finish
    expect(s[0].speed).toBeUndefined();
    expect(s[4].speed).toBeUndefined();
  });

  it('uses the real distance when a hurdle in between is skipped', () => {
    const run: Run = {
      id: 'c', name: 'c', date: '2026-12-21', discipline: 'custom', hurdleCount: 4,
      course: buildCourse(input), notes: '', createdAt: 0,
      events: [
        { type: 'start', videoTime: 0 },
        { type: 'hurdle', hurdleIndex: 1, videoTime: 2.5 },
        { type: 'hurdle', hurdleIndex: 3, videoTime: 4.5 },
      ],
    };
    const inter = computeStats(run).splits[1];
    expect(inter.distance).toBe(16);
    expect(inter.speed).toBeCloseTo(8);
  });
});

describe('sameCourse', () => {
  const custom = (distance: number, marks: number[]) => ({ discipline: 'custom' as const, course: { distance, hurdleCount: marks.length, marks } });
  it('matches only the same distance and hurdle positions', () => {
    expect(sameCourse(custom(60, [13, 22]), custom(60, [13, 22]))).toBe(true);
    expect(sameCourse(custom(60, [13, 22]), custom(50, [13, 22]))).toBe(false);
    expect(sameCourse(custom(60, [13, 22]), custom(60, [13, 21.5]))).toBe(false);
  });
  it('uses the preset of an official discipline and matches nothing when the course is unknown', () => {
    expect(sameCourse({ discipline: '110m-hurdles' }, { discipline: '110m-hurdles' })).toBe(true);
    expect(sameCourse({ discipline: 'custom' }, { discipline: 'custom' })).toBe(false);
  });
});
