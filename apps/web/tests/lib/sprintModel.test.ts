import { describe, it, expect } from 'vitest';
import {
  airDensity, athleteInRange, dragCoefficient, fitAcceleration, fitWarnings, forceVelocityProfile, modelPosition,
  outOfRange, profileWarnings, type PositionTime,
} from '../../src/lib/sprintModel';
import fx from './sprintModel.fixtures.json';

/** Time at which the model reaches distance x (bisection). */
function timeAt(x: number, vmax: number, tau: number): number {
  let lo = 0, hi = 20;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (modelPosition(mid, vmax, tau) < x) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

const DISTANCES = [5, 10, 20, 30, 40];

describe('fitAcceleration', () => {
  it('recovers vmax = 10 m/s, τ = 1.2 s from exact split times', () => {
    const pts = DISTANCES.map(x => ({ x, t: timeAt(x, 10, 1.2) }));
    const fit = fitAcceleration(pts)!;
    expect(fit.vmax).toBeCloseTo(10, 3);
    expect(fit.tau).toBeCloseTo(1.2, 3);
    expect(fit.amax).toBeCloseTo(10 / 1.2, 2);
    expect(fit.r2).toBeGreaterThan(0.9999);
  });

  it('stays within 2% with ±1 frame (8 ms at 120 fps) timing noise', () => {
    const noise = [0.008, -0.008, 0.004, -0.004, 0.008];
    const pts = DISTANCES.map((x, i) => ({ x, t: timeAt(x, 9.5, 1.0) + noise[i] }));
    const fit = fitAcceleration(pts)!;
    expect(Math.abs(fit.vmax - 9.5) / 9.5).toBeLessThan(0.02);
    expect(Math.abs(fit.tau - 1.0) / 1.0).toBeLessThan(0.05);
  });

  it('needs at least 3 split points', () => {
    expect(fitAcceleration([{ x: 10, t: 1.9 }, { x: 20, t: 3.1 }])).toBeNull();
  });
});

describe('fitWarnings', () => {
  const pts = DISTANCES.map(x => ({ x, t: timeAt(x, 9, 1.1) }));
  it('flags a poor fit and an implausible τ', () => {
    expect(fitWarnings({ vmax: 9, tau: 1.1, amax: 8.2, r2: 0.99 }, pts)).toEqual([]);
    expect(fitWarnings({ vmax: 9, tau: 1.1, amax: 8.2, r2: 0.9 }, pts)).toEqual(['r2']);
    expect(fitWarnings({ vmax: 9, tau: 2.5, amax: 3.6, r2: 0.99 }, pts)).toEqual(['tau']);
  });

  it('TC-12: fewer than 4 splits, times not increasing or a repeated distance block the profile', () => {
    const ok = { vmax: 9, tau: 1.1, amax: 8.2, r2: 0.99 };
    expect(fitWarnings(ok, pts.slice(0, 3))).toEqual(['splits']);
    expect(fitWarnings(ok, pts.map((p, i) => (i === 2 ? { ...p, t: pts[1].t } : p)))).toEqual(['order']);
    expect(fitWarnings(ok, [...pts, { ...pts[4], t: pts[4].t + 0.5 }])).toEqual(['order']);
  });
});

describe('forceVelocityProfile', () => {
  it('without air drag reduces to F0 = vmax/τ, V0 = vmax, Pmax = vmax²/4τ (analytic identity of the model)', () => {
    const p = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 0 });
    expect(p.f0).toBeCloseTo(10 / 1.2, 6);
    expect(p.v0).toBeCloseTo(10, 6);
    expect(p.pmax).toBeCloseTo(100 / 4.8, 6);
    expect(p.sfv).toBeCloseTo(-1 / 1.2, 6);
  });

  it('computes RFmax at t = 0.3 s and a negative DRF', () => {
    const p = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 0 });
    const f = (10 / 1.2) * Math.exp(-0.3 / 1.2);
    expect(p.rfMax).toBeCloseTo((100 * f) / Math.hypot(f, 9.81), 6);
    expect(p.drf).toBeLessThan(0);
  });

  it('air drag adds force at every velocity and pushes V0 beyond vmax', () => {
    const p = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 1.8 });
    const free = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 0 });
    p.samples.forEach((s, i) => expect(s.f).toBeGreaterThanOrEqual(free.samples[i].f));
    expect(p.v0).toBeGreaterThan(10);
    expect(p.pmax).toBeCloseTo((p.f0 * p.v0) / 4, 9);
  });

  it('a tailwind lowers the force needed against the air', () => {
    const still = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 1.8 });
    const tail = forceVelocityProfile({ vmax: 10, tau: 1.2, massKg: 75, heightM: 1.8, windMs: 2 });
    expect(tail.v0).toBeLessThan(still.v0);
  });

});

describe('air terms', () => {
  it('ρ at 20 °C and 760 mmHg ≈ 1.205 kg/m³', () => {
    expect(airDensity()).toBeCloseTo(1.2047, 3);
  });

  it('k for 75 kg, 1.80 m ≈ 0.2 kg/m (typical sprinter value)', () => {
    const af = 0.2025 * 1.8 ** 0.725 * 75 ** 0.425 * 0.266;
    expect(dragCoefficient(75, 1.8)).toBeCloseTo(0.5 * 1.2047 * af * 0.9, 3);
    expect(dragCoefficient(75, 1.8)).toBeGreaterThan(0.15);
    expect(dragCoefficient(75, 1.8)).toBeLessThan(0.3);
  });
});

// Expected values: tools/fvp/fvp.py (reference implementation of Samozino et al. 2016)
const pts = (splits: number[][]): PositionTime[] => splits.map(([x, t]) => ({ x, t }));
const near = (got: number, want: number, tol: number) => expect(Math.abs(got / want - 1)).toBeLessThan(tol);

function profileOf(splits: number[][], massKg = fx.athleteA.bodyMass, heightM = fx.athleteA.height, extra = {}) {
  const p = pts(splits);
  const fit = fitAcceleration(p)!;
  const until = Math.max(...p.map(q => q.t));
  return { p, fit, fv: forceVelocityProfile({ vmax: fit.vmax, tau: fit.tau, massKg, heightM, until, ...extra }) };
}

describe('F-v profile against the reference fixture', () => {
  it('TC-01: without drag F0 = vmax/τ, V0 = vmax', () => {
    const { fit, fv } = profileOf(fx.athleteA.splits, 75, 0);
    const c = fx.TC01_noDrag;
    near(fit.vmax, c.vmax, c.tol); near(fit.tau, c.tau, c.tol);
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol); near(fv.sfv, c.SFvRel, c.tol);
  });

  it('TC-02: full model, standard air', () => {
    const { p, fit, fv } = profileOf(fx.athleteA.splits);
    const c = fx.TC02_full;
    near(airDensity(), c.rho, c.tol);
    near(dragCoefficient(75, 1.8), c.k, c.tol);
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol); near(fv.sfv, c.SFvRel, c.tol);
    near(fv.rfMax, c.RFmax, c.tol); near(fv.drf, c.DRF, c.tol);
    expect(profileWarnings(fit, p, fv)).toEqual([]);
  });

  it('TC-03: mean splits of the 9 sprinters in the paper, no warnings', () => {
    const c = fx.TC03_samozinoMeans;
    const { p, fit, fv } = profileOf(c.splits, c.bodyMass, c.height);
    near(fit.vmax, c.vmax, c.tol); near(fit.tau, c.tau, c.tol); near(fit.r2, c.r2, 1e-4);
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
    near(fv.rfMax, c.RFmax, c.tol); near(fv.drf, c.DRF, c.tol);
    expect(profileWarnings(fit, p, fv)).toEqual([]);
  });

  it('TC-05: a late start keeps R² high but inflates F0, caught only by the range check', () => {
    for (const c of [fx.TC05a_lateStart, fx.TC05b_lateStart]) {
      const { p, fit, fv } = profileOf(c.splits);
      near(fv.f0, c.F0rel, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
      expect(fit.r2).toBeGreaterThan(0.999);
      expect(profileWarnings(fit, p, fv)).toEqual(['outOfRange']);
      expect(outOfRange(fv)).toContain('f0');
    }
  });

  it('TC-06: four splits still fit, with a warning', () => {
    const c = fx.TC06_fourSplits;
    const { p, fit, fv } = profileOf(c.splits);
    near(fit.vmax, c.vmax, c.tol); near(fit.tau, c.tau, c.tol);
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
    expect(fitWarnings(fit, p)).toEqual([]);
    expect(profileWarnings(fit, p, fv)).toEqual(['fewSplits']);
  });

  it('TC-07: tail and head wind', () => {
    const c = fx.TC07_wind;
    for (const w of [c.tail, c.head]) {
      const { fv } = profileOf(fx.athleteA.splits, 75, 1.8, { windMs: w.wind });
      near(fv.f0, w.F0rel, c.tol); near(fv.v0, w.V0, c.tol); near(fv.pmax, w.PmaxRel, c.tol);
    }
  });

  it('TC-08: warm air at low pressure', () => {
    const c = fx.TC08_air;
    near(airDensity(c.temperature, c.pressure), c.rho, c.tol);
    near(dragCoefficient(75, 1.8, c.temperature, c.pressure), c.k, c.tol);
    const { fv } = profileOf(fx.athleteA.splits, 75, 1.8, { tempC: c.temperature, pressureMmHg: c.pressure });
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
  });

  it('TC-09: times rounded to 0.01 s', () => {
    const c = fx.TC09_rounded;
    const { fit, fv } = profileOf(c.splits);
    near(fit.vmax, c.vmax, c.tol); near(fit.tau, c.tau, c.tol);
    near(fv.f0, c.F0rel, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
  });

  it('TC-10: a lighter, slower athlete', () => {
    const c = fx.TC10_athleteB;
    const { fv } = profileOf(c.splits, c.bodyMass, c.height);
    near(dragCoefficient(c.bodyMass, c.height), c.k, c.tol);
    near(fv.f0, c.F0rel, c.tol); near(fv.v0, c.V0, c.tol); near(fv.pmax, c.PmaxRel, c.tol);
    near(fv.rfMax, c.RFmax, c.tol); near(fv.drf, c.DRF, c.tol);
  });

  it('TC-14: 20 m is too short to reach the plateau', () => {
    const c = fx.TC14_noPlateau;
    const { p, fit, fv } = profileOf(c.splits);
    near(fit.vmax, c.vmax, c.tol); near(fit.tau, c.tau, c.tol);
    expect(profileWarnings(fit, p, fv)).toEqual(expect.arrayContaining(['fewSplits', 'shortDistance', 'plateau']));
  });

  it('TC-15: split order does not matter', () => {
    const shuffled = [2, 0, 4, 1, 3].map(i => fx.athleteA.splits[i]);
    const a = profileOf(fx.athleteA.splits), b = profileOf(shuffled);
    expect(b.fv.f0).toBeCloseTo(a.fv.f0, 9);
    expect(fitWarnings(b.fit, b.p)).toEqual([]);
  });
});

describe('athleteInRange', () => {
  it('accepts 30–200 kg and 1.2–2.3 m only', () => {
    expect(athleteInRange(75, 1.8)).toBe(true);
    expect(athleteInRange(25, 1.8)).toBe(false);
    expect(athleteInRange(75, 2.5)).toBe(false);
    expect(athleteInRange(undefined, 1.8)).toBe(false);
  });
});
