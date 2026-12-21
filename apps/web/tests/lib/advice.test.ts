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

  it('compares clearance with the elite reference without a verdict, by senior hurdle geometry', () => {
    const run = hurdles('110m-hurdles');
    const [c] = eliteComparisons(run, runMetrics(run));
    expect(c).toMatchObject({ metric: 'clearanceTime', value: expect.closeTo(0.4, 9), ref: { mean: 0.33, sd: 0.02 } });
    expect(c.source).toMatch(/Hanley/);
    expect(evaluateAdvice(run, runMetrics(run), [])).toEqual([]); // no built-in advice: elite numbers are not a target
    const u18 = hurdles('110m-hurdles', 0.914);
    expect(eliteComparisons(u18, runMetrics(u18))).toEqual([]); // the reference is for 1.067 m hurdles
    expect(eliteComparisons(hurdles('100m-hurdles'), { clearanceTime: 0.3 })[0].ref).toEqual({ mean: 0.28, sd: 0.02 });
    // 60 m H shares the height and spacing of 110 m H / 100 m H
    expect(eliteComparisons(hurdles('60m-hurdles-men'), { clearanceTime: 0.3 })[0]).toMatchObject({ ref: { mean: 0.33 }, note: 'h6' });
    expect(eliteComparisons(hurdles('60m-hurdles-women'), { clearanceTime: 0.3 })[0].ref.mean).toBe(0.28);
    expect(eliteComparisons(hurdles('60m-hurdles'), { clearanceTime: 0.3 })).toEqual([]); // legacy: sex and geometry unknown
    expect(eliteComparisons(hurdles('400m-hurdles-men'), { clearanceTime: 0.3 })).toEqual([]);
  });

  it('shot put: elite references by shot mass, national-level ones for the glide only', () => {
    const put = (massKg: number, technique: 'glide' | 'rotational'): Run => ({
      ...hurdles('custom'), kind: 'shotput', events: [], calibration: { mode: 'none', fps: 30 }, shot: { technique, hand: 'R', massKg },
    });
    const m = { v0: 12.1, releaseAngle: 35, releaseHeight: 2.1 };
    const men = eliteComparisons(put(7.26, 'rotational'), m);
    expect(men.map(c => [c.population, c.metric, c.ref.mean])).toEqual([
      ['wc09Men', 'v0', 13.83], ['wc09Men', 'releaseAngle', 36.0], ['wc09Men', 'releaseHeight', 2.23],
    ]);
    expect(men[0].value).toBe(12.1); // release parameters do not depend on a single frame
    expect(eliteComparisons(put(7.26, 'glide'), m).map(c => c.population)).toContain('idnMen');
    expect(eliteComparisons(put(4, 'glide'), m).filter(c => c.metric === 'v0').map(c => c.ref.mean)).toEqual([13.3, 9.92]);
    expect(eliteComparisons(put(5, 'glide'), m)).toEqual([]); // youth shot: no reference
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

  it('sprint: first-contact references for block starts only, top-speed ones for any start', () => {
    const sprint = (startType: 'blocks' | 'standing'): Run => ({
      ...hurdles('custom'), kind: 'sprint', events: [], calibration: { mode: 'marks', fps: 120 },
      course: { distance: 60, hurdleCount: 0, marks: [10, 20, 30, 40, 50, 60], startType },
    });
    const m = { gc1TrunkTD: 41, mvHipTO: 178 };
    const blocks = eliteComparisons(sprint('blocks'), m);
    expect(blocks.find(c => c.metric === 'gc1TrunkTD')).toMatchObject({ value: 41, ref: { mean: 39, sd: 3 }, population: 'wi18Men' });
    expect(blocks.find(c => c.metric === 'mvHipTO')).toMatchObject({ value: 178, ref: { mean: 181, sd: 5 }, population: 'gerMen' });
    const standing = eliteComparisons(sprint('standing'), m);
    expect(standing.some(c => c.population === 'wi18Men')).toBe(false);
    expect(standing.some(c => c.population === 'gerMen')).toBe(true);
    // 60 fps: angles still compared, 0.096 s contacts are not
    const at60 = eliteComparisons({ ...sprint('blocks'), calibration: { mode: 'marks', fps: 60 } }, { mvContact: 0.1, mvHipTO: 178 });
    expect(at60.find(c => c.metric === 'mvContact')!.needsFps).toBe(120);
    expect(at60.find(c => c.metric === 'mvHipTO')!.value).toBe(178);
  });
});
