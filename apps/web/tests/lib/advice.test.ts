import { describe, it, expect } from 'vitest';
import { eliteComparisons, evaluateAdvice, runMetrics, type AdviceRule } from '../../src/lib/advice';
import type { AnalysisEvent, Run } from '../../src/types';

const ev = (type: AnalysisEvent['type'], videoTime: number, hurdleIndex?: number): AnalysisEvent => ({ type, videoTime, ...(hurdleIndex ? { hurdleIndex } : {}) });
// 110 m H, three hurdles marked with take-offs: clearance 0.40, 0.42, 0.38 s → mean 0.40
const hurdles = (discipline: Run['discipline'], height?: number): Run => ({
  id: 'h', name: '', date: '2026-12-21', kind: 'hurdles', discipline, hurdleCount: 10, notes: '', createdAt: 0,
  calibration: { mode: 'marks', fps: 60 },
  ...(height ? { course: { distance: 110, hurdleCount: 10, firstHurdle: 13.72, spacing: 9.14, hurdleHeight: height, marks: [] } } : {}),
  events: [ev('start', 0), ev('takeoff', 2.1, 1), ev('hurdle', 2.5, 1), ev('takeoff', 3.4, 2), ev('hurdle', 3.82, 2), ev('takeoff', 4.6, 3), ev('hurdle', 4.98, 3)],
});

describe('advice', () => {
  it('averages the clearance time per run', () => {
    expect(runMetrics(hurdles('110m-hurdles')).clearanceTime).toBeCloseTo(0.4, 9);
  });

  it('compares clearance with the elite reference without a verdict, senior 110 m H and 100 m H only', () => {
    const run = hurdles('110m-hurdles');
    const [c] = eliteComparisons(run, runMetrics(run));
    expect(c).toMatchObject({ metric: 'clearanceTime', value: expect.closeTo(0.4, 9), ref: { mean: 0.33, sd: 0.02 } });
    expect(c.source).toMatch(/Hanley/);
    expect(evaluateAdvice(run, runMetrics(run), [])).toEqual([]); // no built-in advice: elite numbers are not a target
    const u18 = hurdles('110m-hurdles', 0.914);
    expect(eliteComparisons(u18, runMetrics(u18))).toEqual([]); // the reference is for 1.067 m hurdles
    expect(eliteComparisons(hurdles('100m-hurdles'), { clearanceTime: 0.3 })[0].ref).toEqual({ mean: 0.28, sd: 0.02 });
    expect(eliteComparisons(hurdles('60m-hurdles-men'), { clearanceTime: 0.3 })).toEqual([]);
  });

  it('needs 60 real frames per second: at 30 one frame (33 ms) is more than the reference SD', () => {
    const run = { ...hurdles('110m-hurdles'), calibration: { mode: 'marks' as const, fps: 30 } };
    const [c] = eliteComparisons(run, runMetrics(run));
    expect(c.needsFps).toBe(60);
    expect(c.value).toBeUndefined();
    const slowMo = { ...hurdles('110m-hurdles'), calibration: { mode: 'marks' as const, fps: 30, slowMoFactor: 4 } }; // 120 real fps
    expect(eliteComparisons(slowMo, { clearanceTime: 0.35 })[0].value).toBe(0.35);
  });

  it("applies a coach's rules to their kind of session only", () => {
    const rule: AdviceRule = { id: 'r1', kind: 'hurdles', metric: 'intervalTime', op: '>', value: 1.0, text: 'Ритм між бар\'єрами' };
    const run = hurdles('110m-hurdles');
    expect(evaluateAdvice(run, { intervalTime: 1.1 }, [rule]).map(a => a.text)).toEqual(['Ритм між бар\'єрами']);
    expect(evaluateAdvice(run, { intervalTime: 0.9 }, [rule])).toEqual([]);
    expect(evaluateAdvice(run, {}, [rule])).toEqual([]); // no number, no advice
    expect(evaluateAdvice({ ...run, kind: 'sprint' }, { intervalTime: 1.1 }, [rule])).toEqual([]);
  });

  it('gives step metrics from contacts', () => {
    const run: Run = { ...hurdles('custom'), kind: 'sprint', events: [] };
    const m = runMetrics(run, [
      { n: 1, foot: 'L', time: 1, lengthM: 2.0, contactTime: 0.1 },
      { n: 2, foot: 'R', time: 1.25, lengthM: 2.2, frequency: 4, contactTime: 0.12 },
    ]);
    expect(m.stepLength).toBeCloseTo(2.1, 9);
    expect(m.contactTime).toBeCloseTo(0.11, 9);
    expect(m.stepAsymmetry).toBeCloseTo((0.2 / 2.1) * 100, 9);
  });
});
