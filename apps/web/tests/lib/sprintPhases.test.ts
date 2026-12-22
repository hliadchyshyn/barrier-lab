import { describe, it, expect } from 'vitest';
import { analyzeSprint, sprintCourse } from '../../src/lib/sprint';
import { phaseSummary, sprintPhases } from '../../src/lib/sprintPhases';
import type { StepRow } from '../../src/lib/sprintSteps';
import type { AnalysisEvent } from '../../src/types';

const mark = (markIndex: number, videoTime: number): AnalysisEvent => ({ type: 'mark', markIndex, videoTime });
const phases = (course: ReturnType<typeof sprintCourse>, events: AnalysisEvent[]) => {
  const run = { course, events };
  return sprintPhases(run, analyzeSprint(run));
};
const ids = (ps: { id: string }[]) => ps.map(p => p.id);

// gun 1 s, first movement 1.15 s: 0–10 m 2.0 s (5 m/s), 10–20 m 1.1 s (9.09), 20–30 m 1.0 s (10), 30–40 m 1.04 s (9.62)
const c40 = sprintCourse(40, [10, 20, 30, 40], 'blocks');
const base = [{ type: 'start', videoTime: 1 }, { type: 'first-move', videoTime: 1.15 }, mark(0, 3), mark(1, 4.1), mark(2, 5.1), mark(3, 6.14)] as AnalysisEvent[];

describe('sprint phases', () => {
  it('splits a 40 m run: reaction, 0–10 m from movement onset, transition, top speed at ≥ 95% of the best split', () => {
    const p = phases(c40, base);
    expect(ids(p)).toEqual(['reaction', 'initial', 'transition', 'maxVelocity']);
    const [r, i, t, m] = p;
    expect(r.time).toBeCloseTo(0.15, 9);
    expect(r.speed).toBeNull();
    expect([i.fromM, i.toM, i.from, i.to]).toEqual([0, 10, 1.15, 3]);
    expect(i.time).toBeCloseTo(1.85, 9);
    expect(i.speed).toBeCloseTo(10 / 1.85, 9);
    expect([t.fromM, t.toM]).toEqual([10, 20]);
    expect(t.speed).toBeCloseTo(10 / 1.1, 9);
    expect([m.fromM, m.toM]).toEqual([20, 40]);
    expect(m.time).toBeCloseTo(2.04, 9);
    expect(p.every(x => !x.approx)).toBe(true);
  });

  it('adds the deceleration after the top-speed splits', () => {
    const c = sprintCourse(50, [10, 20, 30, 40, 50], 'blocks');
    const p = phases(c, [...base, mark(4, 7.3)]); // 40–50 m 1.16 s = 8.62 m/s < 95% of 10
    expect(ids(p)).toEqual(['reaction', 'initial', 'transition', 'maxVelocity', 'deceleration']);
    expect([p[4].fromM, p[4].toM]).toEqual([40, 50]);
  });

  it('interpolates the 10 m boundary between marks and flags it', () => {
    // 0–5 m 1.2 s, 5–15 m 1.6 s, 15–30 m 1.7 s (gun at 0 = movement onset)
    const c = sprintCourse(30, [5, 15, 30], 'blocks');
    const p = phases(c, [{ type: 'start', videoTime: 0 }, mark(0, 1.2), mark(1, 2.8), mark(2, 4.5)]);
    const i = p.find(x => x.id === 'initial')!;
    expect(i.to).toBeCloseTo(2.0, 9); // halfway through 5–15 m
    expect(i.approx).toBe(true);
    expect(ids(p)).not.toContain('reaction');
  });

  it('has no top-speed phase while the athlete is still speeding up at the last mark', () => {
    // 5.0, 8.0, 9.0 m/s: only the last split is fast, so the peak is not on video
    const c = sprintCourse(30, [10, 20, 30], 'blocks');
    const run = { course: c, events: [{ type: 'start', videoTime: 0 }, mark(0, 2), mark(1, 3.25), mark(2, 4.361)] as AnalysisEvent[] };
    const a = analyzeSprint(run);
    expect(a.topWindow).toBeNull();
    const p = sprintPhases(run, a);
    expect(ids(p)).toEqual(['initial', 'transition']);
    expect([p[1].fromM, p[1].toM]).toEqual([10, 30]);
  });

  it('starts a flying run at top speed, with no reaction or initial acceleration', () => {
    const c = sprintCourse(40, [10, 20, 30, 40], 'flying');
    const p = phases(c, [mark(0, 1), mark(1, 2), mark(2, 3), mark(3, 4)]);
    expect(ids(p)).toEqual(['maxVelocity']);
    expect([p[0].fromM, p[0].toM]).toEqual([10, 40]);
  });
});

describe('phase summary', () => {
  it('averages the touchdowns that fall inside the phase', () => {
    const rows: StepRow[] = [
      { n: 1, foot: 'L', time: 1.4, contactTime: 0.18 },
      { n: 2, foot: 'R', time: 1.8, lengthM: 1.2, frequency: 2.5, contactTime: 0.16, flightTime: 0.08 },
      { n: 3, foot: 'L', time: 3.2, lengthM: 2.1, frequency: 4.4, contactTime: 0.11 },
    ];
    const initial = phases(c40, base).find(p => p.id === 'initial')!;
    const s = phaseSummary(initial, rows, null);
    expect(s.steps).toBe(2);
    expect(s.contact).toBeCloseTo(0.17, 9);
    expect(s.length).toBeCloseTo(1.2, 9);
    expect(s.trunk).toBeUndefined();
  });
});
