/**
 * Sprint acceleration model (Samozino et al., 2016, Scand J Med Sci Sports 26:648–658;
 * split-time implementation as in Morin's spreadsheet / MySprint):
 *   v(t) = vmax·(1 − e^(−t/τ)),  x(t) = vmax·(t + τ·e^(−t/τ) − τ),  a(t) = (vmax/τ)·e^(−t/τ)
 *   F_H(t) = m·a(t) + k·(v(t) − v_wind)²,  k = ½·ρ·Af·Cd
 *   Af = 0.2025·h^0.725·m^0.425·0.266,  Cd = 0.9,  ρ = 1.293·(P/760)·(273/(273+T))
 * F0 and V0 are the intercepts of the linear F_H(v) regression; Pmax = F0·V0/4.
 * RF = F_H / √(F_H² + (m·g)²); RFmax = max RF for t ≥ 0.3 s; DRF = slope of RF(v) over the same range.
 */

export interface PositionTime {
  t: number; // s from movement onset
  x: number; // m from start line
}

export interface AccelerationFit {
  vmax: number;  // m/s
  tau: number;   // s
  amax: number;  // m/s², = vmax/τ
  r2: number;
}

export interface FvInput {
  vmax: number;
  tau: number;
  massKg: number;
  heightM: number;
  windMs?: number;       // + = tailwind
  tempC?: number;
  pressureMmHg?: number;
  until?: number;        // s, end of the acceleration window used for the regression
}

export interface FvProfile {
  f0: number;    // N/kg
  v0: number;    // m/s
  pmax: number;  // W/kg
  sfv: number;   // N·s/m/kg, = −F0/V0
  rfMax: number; // %
  drf: number;   // %·s/m
  samples: { v: number; f: number }[]; // F_H (N/kg) vs v, for plotting
}

const G = 9.81;
const CD = 0.9;
const RF_FROM = 0.3;
const STEP = 0.01;

export const FIT_LIMITS = { minR2: 0.95, minTau: 0.6, maxTau: 2.0 } as const;

export function modelVelocity(t: number, vmax: number, tau: number): number {
  return vmax * (1 - Math.exp(-t / tau));
}

export function modelPosition(t: number, vmax: number, tau: number): number {
  return vmax * (t + tau * Math.exp(-t / tau) - tau);
}

/** vmax that minimises squared position error for a fixed τ (closed form: model is linear in vmax). */
function bestVmax(points: PositionTime[], tau: number): { vmax: number; sse: number } {
  let gx = 0, gg = 0;
  for (const p of points) {
    const g = modelPosition(p.t, 1, tau);
    gx += g * p.x;
    gg += g * g;
  }
  const vmax = gg > 0 ? gx / gg : 0;
  const sse = points.reduce((s, p) => s + (modelPosition(p.t, vmax, tau) - p.x) ** 2, 0);
  return { vmax, sse };
}

/** Least-squares fit of x(t) to split positions; null with fewer than 3 points. */
export function fitAcceleration(points: PositionTime[]): AccelerationFit | null {
  const pts = points.filter(p => p.t > 0 && p.x > 0);
  if (pts.length < 3) return null;

  // Coarse grid then golden-section refinement over τ
  let lo = 0.05, hi = 5;
  let best = { tau: lo, sse: Infinity };
  for (let tau = lo; tau <= hi; tau += 0.05) {
    const { sse } = bestVmax(pts, tau);
    if (sse < best.sse) best = { tau, sse };
  }
  lo = Math.max(0.01, best.tau - 0.05);
  hi = best.tau + 0.05;
  const phi = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60; i++) {
    const a = hi - phi * (hi - lo);
    const b = lo + phi * (hi - lo);
    if (bestVmax(pts, a).sse < bestVmax(pts, b).sse) hi = b; else lo = a;
  }
  const tau = (lo + hi) / 2;
  const { vmax, sse } = bestVmax(pts, tau);
  const mean = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const sst = pts.reduce((s, p) => s + (p.x - mean) ** 2, 0);
  return { vmax, tau, amax: vmax / tau, r2: sst > 0 ? 1 - sse / sst : 0 };
}

/** Problems that make the fit unfit for an F-v profile (empty = OK). */
export function fitWarnings(fit: AccelerationFit): ('r2' | 'tau')[] {
  const w: ('r2' | 'tau')[] = [];
  if (fit.r2 < FIT_LIMITS.minR2) w.push('r2');
  if (fit.tau < FIT_LIMITS.minTau || fit.tau > FIT_LIMITS.maxTau) w.push('tau');
  return w;
}

export function airDensity(tempC = 20, pressureMmHg = 760): number {
  return 1.293 * (pressureMmHg / 760) * (273 / (273 + tempC));
}

/** Aerodynamic friction coefficient k (kg/m). */
export function dragCoefficient(massKg: number, heightM: number, tempC?: number, pressureMmHg?: number): number {
  const af = 0.2025 * heightM ** 0.725 * massKg ** 0.425 * 0.266;
  return 0.5 * airDensity(tempC, pressureMmHg) * af * CD;
}

function linreg(xs: number[], ys: number[]): { slope: number; intercept: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx };
}

export function forceVelocityProfile(input: FvInput): FvProfile {
  const { vmax, tau, massKg, heightM, windMs = 0, tempC, pressureMmHg } = input;
  const until = input.until ?? 6 * tau; // v reaches 99.75% of vmax
  const kPerKg = dragCoefficient(massKg, heightM, tempC, pressureMmHg) / massKg;

  const samples: { t: number; v: number; f: number; rf: number }[] = [];
  for (let t = 0; t <= until + 1e-9; t += STEP) {
    const v = modelVelocity(t, vmax, tau);
    const f = (vmax / tau) * Math.exp(-t / tau) + kPerKg * (v - windMs) ** 2;
    samples.push({ t, v, f, rf: (100 * f) / Math.hypot(f, G) });
  }

  const fv = linreg(samples.map(s => s.v), samples.map(s => s.f));
  const f0 = fv.intercept;
  const v0 = -f0 / fv.slope;
  const late = samples.filter(s => s.t >= RF_FROM - 1e-9);
  const rfLine = linreg(late.map(s => s.v), late.map(s => s.rf));

  return {
    f0, v0,
    pmax: (f0 * v0) / 4,
    sfv: fv.slope,
    rfMax: Math.max(...late.map(s => s.rf)),
    drf: rfLine.slope,
    samples: samples.map(({ v, f }) => ({ v, f })),
  };
}
