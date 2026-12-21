import { describe, it, expect } from 'vitest';
import { computeHurdleMetrics } from '../../src/lib/hurdleMetrics';
import type { AnalysisEvent } from '../../src/types';

// 60 m men: hurdles at 13.72, 22.86, 32.00 … (9.14 m apart)
const course = { distance: 60, hurdleCount: 5, firstHurdle: 13.72, spacing: 9.14, marks: [13.72, 22.86, 32, 41.14, 50.28] };
const ev = (type: AnalysisEvent['type'], videoTime: number, extra: Partial<AnalysisEvent> = {}): AnalysisEvent => ({ type, videoTime, ...extra });

const base = { discipline: '60m-hurdles-men' as const, hurdleCount: 5, course };

describe('computeHurdleMetrics', () => {
  it('computes interval times and speeds from marking only; H1 speed is approximate', () => {
    const { rows, hasTakeoffs, hasContacts } = computeHurdleMetrics({ ...base, events: [ev('start', 1), ev('hurdle', 3.6, { hurdleIndex: 1 }), ev('hurdle', 4.6, { hurdleIndex: 2 })] });
    expect(rows[0]).toMatchObject({ hurdle: 1, intervalTime: 2.6, distance: 13.72, speed: 5.28, approximate: true });
    expect(rows[1]).toMatchObject({ hurdle: 2, intervalTime: 1, distance: 9.14, speed: 9.14 });
    expect(rows[1].clearanceTime).toBeUndefined();
    expect(rows[2]).toEqual({ hurdle: 3 });
    expect(hasTakeoffs).toBe(false);
    expect(hasContacts).toBe(false);
  });

  it('applies slow motion to times', () => {
    const { rows } = computeHurdleMetrics({ ...base, calibration: { mode: 'none', fps: 30, slowMoFactor: 4 }, events: [ev('hurdle', 4, { hurdleIndex: 1 }), ev('hurdle', 8, { hurdleIndex: 2 })] });
    expect(rows[1].intervalTime).toBe(1);
  });

  it('computes clearance and ground time from takeoffs', () => {
    const { rows } = computeHurdleMetrics({ ...base, events: [
      ev('hurdle', 3.6, { hurdleIndex: 1 }), ev('takeoff', 4.3, { hurdleIndex: 2 }), ev('hurdle', 4.64, { hurdleIndex: 2 }),
    ] });
    expect(rows[1].clearanceTime).toBe(0.34);
    expect(rows[1].groundTime).toBe(0.7);
  });

  it('counts strides between touchdowns (3-step rhythm = 4 strides) and the lead leg', () => {
    const contacts = [3.6, 3.82, 4.04, 4.26, 4.64].map((t, i) => ev('touchdown', t, { foot: i % 2 ? 'L' : 'R', source: 'auto' }));
    const { rows, hasContacts } = computeHurdleMetrics({ ...base, events: [
      ev('hurdle', 3.6, { hurdleIndex: 1 }), ev('hurdle', 4.64, { hurdleIndex: 2 }), ...contacts,
    ] });
    expect(hasContacts).toBe(true);
    expect(rows[1].strides).toBe(4);
    expect(rows[1].avgStride).toBe(2.29); // 9.14 / 4
    expect(rows[0].leadLeg).toBe('R');
    expect(rows[1].leadLeg).toBe('R');
    expect(rows[1].legChange).toBe(false);
  });

  it('does not count strides where the contacts do not cover the interval', () => {
    const { rows } = computeHurdleMetrics({ ...base, events: [
      ev('hurdle', 3.6, { hurdleIndex: 1 }), ev('hurdle', 4.64, { hurdleIndex: 2 }), ev('touchdown', 4.0, { foot: 'L' }),
    ] });
    expect(rows[1].strides).toBeUndefined();
  });

  it('flags a lead-leg change set on the hurdle events', () => {
    const { rows } = computeHurdleMetrics({ ...base, events: [
      ev('hurdle', 3.6, { hurdleIndex: 1, foot: 'L' }), ev('hurdle', 4.6, { hurdleIndex: 2, foot: 'R' }),
    ] });
    expect(rows[1].legChange).toBe(true);
  });
});
