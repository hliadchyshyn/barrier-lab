import { describe, it, expect } from 'vitest';
import {
  airDensity, dragCoefficient, fitAcceleration, fitWarnings, forceVelocityProfile, modelPosition,
} from '../../src/lib/sprintModel';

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
  it('flags a poor fit and an implausible τ', () => {
    expect(fitWarnings({ vmax: 9, tau: 1.1, amax: 8.2, r2: 0.99 })).toEqual([]);
    expect(fitWarnings({ vmax: 9, tau: 1.1, amax: 8.2, r2: 0.9 })).toEqual(['r2']);
    expect(fitWarnings({ vmax: 9, tau: 2.5, amax: 3.6, r2: 0.99 })).toEqual(['tau']);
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

  // TODO: джерело — add a regression test against a published athlete (Samozino 2016 Table/Morin spreadsheet
  // example) once the numbers are available; the paper PDF was not readable from this environment.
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
