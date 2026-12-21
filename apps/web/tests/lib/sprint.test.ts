import { describe, it, expect } from 'vitest';
import { analyzeSprint, frameMs, interpolateCrossing, parseMarkList, sprintCourse, sprintMarks } from '../../src/lib/sprint';
import { modelPosition } from '../../src/lib/sprintModel';
import type { AnalysisEvent } from '../../src/types';

describe('sprint marks', () => {
  it('builds "every 10 m" up to the distance', () => {
    expect(sprintMarks(30, 10)).toEqual([10, 20, 30]);
    expect(sprintMarks(25, 10)).toEqual([10, 20, 25]);
  });

  it('parses a custom list, dropping the start line', () => {
    expect(parseMarkList('0, 10, 20, 30, 60')).toEqual([10, 20, 30, 60]);
    expect(parseMarkList('0; 5 10')).toEqual([5, 10]);
    expect(parseMarkList('10, abc')).toBeNull();
    expect(sprintMarks(60, null, [10, 20, 30, 60, 75])).toEqual([10, 20, 30, 60]);
  });
});

const course = sprintCourse(30, [5, 10, 20, 30], 'blocks');
const mark = (markIndex: number, videoTime: number): AnalysisEvent => ({ type: 'mark', markIndex, videoTime });

describe('analyzeSprint', () => {
  it('gives segment times, cumulative times and m/s from the gun', () => {
    const a = analyzeSprint({
      course, calibration: { mode: 'marks', fps: 120 },
      events: [{ type: 'start', videoTime: 1 }, mark(0, 2.2), mark(1, 3.0), mark(2, 4.3), mark(3, 5.4)],
    });
    expect(a.segments.map(s => [s.from, s.to])).toEqual([[0, 5], [5, 10], [10, 20], [20, 30]]);
    expect(a.segments.map(s => s.time)).toEqual([1.2, 0.8, 1.3, 1.1].map(v => expect.closeTo(v, 9)));
    expect(a.segments[3].speed).toBeCloseTo(10 / 1.1, 9);
    expect(a.totalTime).toBeCloseTo(4.4, 9);
    expect(a.bestIdx).toBe(3);
    expect(a.speedDrop).toBeNull();
    expect(a.frameMs).toBeCloseTo(1000 / 120, 9);
  });

  it('divides by the slow-motion factor', () => {
    const a = analyzeSprint({
      course, calibration: { mode: 'marks', fps: 30, slowMoFactor: 4 },
      events: [{ type: 'start', videoTime: 0 }, mark(0, 4.8), mark(1, 8)],
    });
    expect(a.segments[0].time).toBeCloseTo(1.2, 9);
    expect(a.segments[1].speed).toBeCloseTo(5 / 0.8, 9);
    expect(a.frameMs).toBeCloseTo(1000 / 120, 9);
  });

  it('works on what is marked: skipped marks and any order', () => {
    const a = analyzeSprint({
      course, events: [mark(3, 5.4), { type: 'start', videoTime: 1 }, mark(1, 3.0)],
    });
    expect(a.segments.map(s => [s.from, s.to])).toEqual([[0, 10], [10, 30]]);
  });

  it('times a flying start from the first mark and skips the model', () => {
    const fly = sprintCourse(40, [10, 20, 30, 40], 'flying');
    const a = analyzeSprint({ course: fly, events: [mark(0, 1), mark(1, 2), mark(3, 4)] });
    expect(a.segments.map(s => [s.from, s.to])).toEqual([[10, 20], [20, 40]]);
    expect(a.segments[0].speed).toBeCloseTo(10, 9);
    expect(a.fit).toBeNull();
  });

  it('fits the acceleration from first movement when marked', () => {
    const vmax = 9.8, tau = 1.1, onset = 0.7, gun = 0.5;
    const at = (x: number) => {
      let lo = 0, hi = 20;
      for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (modelPosition(m, vmax, tau) < x) lo = m; else hi = m; }
      return onset + (lo + hi) / 2;
    };
    const a = analyzeSprint({
      course,
      events: [{ type: 'start', videoTime: gun }, { type: 'first-move', videoTime: onset }, ...course.marks.map((x, i) => mark(i, at(x)))],
    });
    expect(a.fitFrom).toBe('first-move');
    expect(a.modelOffset).toBeCloseTo(onset - gun, 9);
    expect(a.fit!.vmax).toBeCloseTo(vmax, 3);
    expect(a.fit!.tau).toBeCloseTo(tau, 3);
    // official segment times still run from the gun
    expect(a.segments[0].time).toBeCloseTo(at(5) - gun, 9);
  });

  it('reports the speed drop after the best segment', () => {
    const c = sprintCourse(60, [20, 40, 60], 'blocks');
    const a = analyzeSprint({ course: c, events: [{ type: 'start', videoTime: 0 }, mark(0, 3), mark(1, 5), mark(2, 7.5)] });
    expect(a.bestIdx).toBe(1);
    expect(a.speedDrop).toBeCloseTo(20, 9); // 10 → 8 m/s
  });

  it('moves a start marked by ear earlier by the sound travel time', () => {
    const c = sprintCourse(20, [10, 20], 'blocks');
    const events = [{ type: 'start' as const, videoTime: 1 }, mark(0, 3), mark(1, 4)];
    // 68.6 m / 343 m/s = 0.2 s; in a 2× slow-motion export that is 0.4 video seconds
    const a = analyzeSprint({ course: c, events, calibration: { mode: 'marks', fps: 60, startDistanceM: 68.6 } });
    expect(a.totalTime).toBeCloseTo(3.2, 9);
    const slow = analyzeSprint({ course: c, events, calibration: { mode: 'marks', fps: 60, slowMoFactor: 2, startDistanceM: 68.6 } });
    expect(slow.totalTime).toBeCloseTo(1.7, 9); // (4 − (1 − 0.4)) / 2
  });

  it('frameMs is null without fps', () => {
    expect(frameMs(undefined)).toBeNull();
  });
});

describe('interpolateCrossing', () => {
  it('puts the crossing between frames in proportion to the pelvis position', () => {
    // 120 fps: pelvis at 400 px then 440 px, cone at 410 px → a quarter of a frame later
    expect(interpolateCrossing({ t: 2, x: 400 }, { t: 2 + 1 / 120, x: 440 }, 410)).toBeCloseTo(2 + 0.25 / 120, 9);
  });

  it('works right-to-left and clamps to the frame pair', () => {
    expect(interpolateCrossing({ t: 1, x: 500 }, { t: 1.1, x: 400 }, 450)).toBeCloseTo(1.05, 9);
    expect(interpolateCrossing({ t: 1, x: 500 }, { t: 1.1, x: 400 }, 300)).toBeCloseTo(1.1, 9);
  });
});

describe('marks after the speed peak (TC-13)', () => {
  const c = sprintCourse(60, [5, 10, 20, 30, 40, 60], 'standing');
  const times = [1.2907, 1.967, 3.1101, 4.1626, 5.184];
  const base = [{ type: 'first-move' as const, videoTime: 0 }, ...times.map((t, i) => mark(i, t))];

  it('leaves the decelerating 40–60 m split out; the fit equals the one without it', () => {
    const slow = analyzeSprint({ course: c, events: [...base, mark(5, 7.406)] });
    const plain = analyzeSprint({ course: c, events: base });
    expect(slow.fitExcluded).toEqual([60]);
    expect(slow.fitPoints).toHaveLength(5);
    expect(slow.fit!.vmax).toBeCloseTo(plain.fit!.vmax, 9);
    expect(slow.fit!.tau).toBeCloseTo(1.2, 3);
  });

  it('keeps a split within 1% of the top speed (frame noise, not deceleration)', () => {
    // 40–60 m at 9.95 m/s vs the 30–40 m best ≈ 9.79 m/s: still accelerating, kept
    const a = analyzeSprint({ course: c, events: [...base, mark(5, 5.184 + 20 / 9.95)] });
    expect(a.fitExcluded).toEqual([]);
    const flat = analyzeSprint({ course: c, events: [...base, mark(5, 5.184 + 20 / 9.75)] });
    expect(flat.fitExcluded).toEqual([]);
  });
});

describe('top-speed window', () => {
  it('spans the segments at ≥ 95% of the best speed, in video seconds', () => {
    // gun at 1 s: 0–10 m 2.0 s (5 m/s), 10–20 m 1.1 s (9.09), 20–30 m 1.0 s (10), 30–40 m 1.04 s (9.62)
    const c = sprintCourse(40, [10, 20, 30, 40], 'blocks');
    const a = analyzeSprint({ course: c, events: [{ type: 'start', videoTime: 1 }, mark(0, 3), mark(1, 4.1), mark(2, 5.1), mark(3, 6.14)] });
    expect(a.topWindow!.from).toBeCloseTo(4.1, 9);
    expect(a.topWindow!.to).toBeCloseTo(6.14, 9);
    expect(a.onset).toBe(1);
  });

  it('has no onset for a flying start', () => {
    const fly = sprintCourse(30, [10, 20, 30], 'flying');
    expect(analyzeSprint({ course: fly, events: [mark(0, 1), mark(1, 2), mark(2, 3)] }).onset).toBeNull();
  });
});
