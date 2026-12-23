import { describe, it, expect } from 'vitest';
import {
  G, CIRCLE_DIAMETER_M, circleScale, predictDistance, sensitivity, fitRelease, releaseWarnings, shotLegs, footOffLeg,
  shotPhases, powerPositionAngles, releaseAngles, handPath, kinematicChain, pelvisPhaseSpeed, speedSeries, addShotTap, shotTrend,
} from '../../src/lib/shotput';
import type { AnalysisEvent } from '../../src/types';
import type { Landmark } from '../../src/lib/poseMath';

describe('ballistic forecast', () => {
  it('matches the formula for v0 = 13 m/s, θ = 37°, h = 2.2 m', () => {
    const v0 = 13, th = (37 * Math.PI) / 180, h = 2.2;
    // reference: time of flight from h + vy·t − g·t²/2 = 0, then range = vx·t
    const vx = v0 * Math.cos(th), vy = v0 * Math.sin(th);
    const tFlight = (vy + Math.sqrt(vy * vy + 2 * G * h)) / G;
    const reference = vx * tFlight;
    expect(predictDistance(13, 37, 2.2)).toBeCloseTo(reference, 9);
    expect(reference).toBeCloseTo(19.09, 2);
  });

  it('agrees with a step-by-step flight simulation', () => {
    let x = 0, y = 2.2, vx = 13 * Math.cos((37 * Math.PI) / 180), vy = 13 * Math.sin((37 * Math.PI) / 180);
    const dt = 1e-5;
    while (y > 0) { x += vx * dt; vy -= G * dt; y += vy * dt; }
    expect(predictDistance(13, 37, 2.2)).toBeCloseTo(x, 2);
  });

  it('reports sensitivity to speed and angle', () => {
    const s = sensitivity(13, 37, 2.2);
    expect(s.speedPlus).toBeCloseTo(predictDistance(13.5, 37, 2.2) - predictDistance(13, 37, 2.2), 9);
    expect(s.speedPlus).toBeGreaterThan(1);
    // 37° is near the optimum for h = 2.2 m: ±3° moves the forecast far less than +0.5 m/s
    expect(s.anglePlus).toBeGreaterThan(0);
    expect(s.angleMinus).toBeLessThan(0);
    expect(Math.abs(s.angleMinus)).toBeLessThan(s.speedPlus / 2);
  });
});

describe('scale and release fit', () => {
  const circle = { x1: 400, y1: 900, x2: 827, y2: 900 }; // 427 px = 2.135 m → 0.005 m/px
  it('gives metres per pixel from the circle', () => {
    expect(circleScale(circle)).toBeCloseTo(CIRCLE_DIAMETER_M / 427, 12);
    expect(circleScale(undefined)).toBeNull();
  });

  it('recovers v0, θ and h from shot taps in slow motion, throwing to the left', () => {
    const scale = 0.005, slowMo = 4, v0 = 12.5, th = (38 * Math.PI) / 180, h = 2.1, x0 = 700;
    const release = 3.0;
    const shotTrack = [1, 2, 3, 4, 5].map(k => {
      const t = (k * 0.03);                                 // real s after release
      const xm = -v0 * Math.cos(th) * t;                    // to the left on screen
      const ym = h + v0 * Math.sin(th) * t - 0.5 * G * t * t;
      return { t: release + t * slowMo, x: x0 + xm / scale, y: 900 - ym / scale };
    });
    const r = fitRelease({ circle, shotTrack }, 1 / slowMo, release)!;
    expect(r.v0).toBeCloseTo(v0, 6);
    expect(r.angleDeg).toBeCloseTo(38, 6);
    expect(r.heightM).toBeCloseTo(h, 6);
    expect(r.distanceM).toBeCloseTo(predictDistance(v0, 38, h), 6);
    // taps while the shot is still in the hand do not spoil the fit
    const inHand = [{ t: release - 0.1, x: shotTrack[0].x - 5, y: shotTrack[0].y + 40 }, { t: release - 0.05, x: shotTrack[0].x - 2, y: shotTrack[0].y + 20 }];
    expect(fitRelease({ circle, shotTrack: [...inHand, ...shotTrack] }, 1 / slowMo, release)!.v0).toBeCloseTo(v0, 6);
  });

  it('checks gravity on a long enough track and flags a wrong slow-motion factor', () => {
    const scale = 0.005, v0 = 12, th = (37 * Math.PI) / 180, h = 2.1;
    const shotTrack = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => {
      const t = k / 30; // 0.27 s at 30 fps
      return { t, x: 300 + (v0 * Math.cos(th) * t) / scale, y: 900 - (h + v0 * Math.sin(th) * t - 0.5 * G * t * t) / scale };
    });
    const ok = fitRelease({ circle, shotTrack }, 1)!;
    expect(ok.gFit).toBeCloseTo(G, 6);
    expect(releaseWarnings(ok, ok.distanceM)).toEqual([]);
    // real seconds taken 2× too long (e.g. slow motion not set): gravity comes out 4× too small
    const wrong = fitRelease({ circle, shotTrack }, 2)!;
    expect(wrong.gFit).toBeCloseTo(G / 4, 6);
    expect(releaseWarnings(wrong).map(w => w.kind)).toEqual(['gravity']);
    // too short a track to judge gravity
    expect(fitRelease({ circle, shotTrack: shotTrack.slice(0, 4) }, 1)!.gFit).toBeNull();
  });

  it('flags a forecast far from the actual result', () => {
    const fit = { v0: 3.46, angleDeg: 21.5, heightM: 2.12, distanceM: 2.57, gFit: null };
    expect(releaseWarnings(fit, 11.8)).toEqual([{ kind: 'result', pct: -78 }]);
    expect(releaseWarnings(fit, 2.8)).toEqual([]);
    expect(releaseWarnings(fit)).toEqual([]);
  });

  it('needs a circle and two taps', () => {
    expect(fitRelease({ shotTrack: [{ t: 0, x: 0, y: 0 }, { t: 1, x: 1, y: 1 }] }, 1)).toBeNull();
    expect(fitRelease({ circle, shotTrack: [{ t: 0, x: 0, y: 0 }] }, 1)).toBeNull();
  });
});

describe('handedness', () => {
  it('mirrors legs for a left-hander', () => {
    expect(shotLegs('R')).toEqual({ rear: 'R', front: 'L' });
    expect(shotLegs('L')).toEqual({ rear: 'L', front: 'R' });
    expect(footOffLeg({ technique: 'glide', hand: 'R' })).toBe('R');
    expect(footOffLeg({ technique: 'rotational', hand: 'R' })).toBe('L');
    expect(footOffLeg({ technique: 'glide', hand: 'L' })).toBe('L');
    expect(footOffLeg({ technique: 'rotational', hand: 'L' })).toBe('R');
  });
});

describe('phases', () => {
  const ev = (type: AnalysisEvent['type'], videoTime: number): AnalysisEvent => ({ type, videoTime });
  it('computes phase durations in real time and skips unmarked ones', () => {
    const events = [ev('sp-start', 1), ev('sp-foot-off', 1.8), ev('sp-power-position', 2.2), ev('sp-release', 2.6)];
    const p = Object.fromEntries(shotPhases(events, 0.5).map(x => [x.key, x.duration]));
    expect(p.entry).toBeCloseTo(0.4, 9);
    expect(p.transition).toBeCloseTo(0.2, 9);
    expect(p.singleSupport).toBeUndefined();
    expect(p.doubleSupport).toBeUndefined();
    expect(p.total).toBeCloseTo(0.8, 9);
  });
});

// A stick figure in a 1000×1000 frame; coordinates are normalized.
function figure(over: Record<number, [number, number]> = {}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const set: Record<number, [number, number]> = {
    11: [0.5, 0.3], 12: [0.5, 0.3], 23: [0.5, 0.6], 24: [0.5, 0.6],
    25: [0.5, 0.75], 26: [0.5, 0.75], 27: [0.5, 0.9], 28: [0.5, 0.9],
    13: [0.6, 0.3], 14: [0.6, 0.3], 15: [0.7, 0.3], 16: [0.7, 0.3], ...over,
  };
  for (const [i, [x, y]] of Object.entries(set)) lm[Number(i)] = { x, y, visibility: 1 };
  return lm;
}
const size = { width: 1000, height: 1000 };

describe('pose metrics', () => {
  it('measures the rear knee at the power position on the throwing-hand side', () => {
    // right knee bent 90°, left leg straight
    const lm = figure({ 26: [0.5, 0.75], 28: [0.65, 0.75] });
    const right = powerPositionAngles([{ time: 1, landmarks: lm }], size, 1, 'R', 60)!;
    const left = powerPositionAngles([{ time: 1, landmarks: lm }], size, 1, 'L', 60)!;
    expect(right.rearKnee).toBeCloseTo(90, 6);
    expect(left.rearKnee).toBeCloseTo(180, 6);
    expect(right.trunk).toBeCloseTo(0, 6);
  });

  it('measures release angles and elbow height', () => {
    const lm = figure({ 14: [0.6, 0.25], 16: [0.7, 0.2], 25: [0.6, 0.75], 27: [0.7, 0.75] });
    const r = releaseAngles([{ time: 2, landmarks: lm }], size, 2, 'R', 60, 0.01)!;
    expect(r.elbowHeight).toBeCloseTo(0.5, 6); // 50 px above the shoulder × 0.01 m/px
    expect(r.elbowHeightUnit).toBe('m');
    expect(r.elbow).toBeCloseTo(180, 4); // shoulder, elbow, wrist on one line
    // front (left) leg: hip (500,600), knee (600,750), ankle (700,750)
    expect(r.frontKnee).toBeCloseTo((Math.acos(-100 / Math.hypot(100, 150)) * 180) / Math.PI, 6);
    expect(releaseAngles([], size, 2, 'R', 60, null)).toBeNull();
  });

  it('measures the wrist path, peak order and pelvis speed', () => {
    // 120 fps; per-frame speed rises to a peak and falls: pelvis peaks at frame 4, wrist at frame 10
    const profile = (peak: number, k: number) => Array.from({ length: 13 }, (_, i) => k * Math.max(1, 10 - Math.abs(i - peak)));
    const cum = (v: number[]) => v.map((_, i) => v.slice(0, i).reduce((a, b) => a + b, 0));
    const wx = cum(profile(10, 1)), px = cum(profile(4, 0.5));
    const frames = wx.map((w, i) => ({
      time: i / 120,
      landmarks: figure({ 16: [0.7 + w / 1000, 0.3], 23: [0.5 + px[i] / 1000, 0.6], 24: [0.5 + px[i] / 1000, 0.6] }),
    }));
    const path = handPath(frames, size, 0, 0.1, 'R', 0.01)!;
    expect(path).toBeGreaterThan(0);
    const chain = kinematicChain(frames, size, 0, 11 / 120, 'R', 120, 1)!;
    const byJoint = Object.fromEntries(chain.map(c => [c.joint, c.msBeforeRelease]));
    expect(byJoint.pelvis).toBeCloseTo((7 / 120) * 1000, 6);
    expect(byJoint.wrist).toBeCloseTo((1 / 120) * 1000, 6);
    expect(kinematicChain(frames, size, 0, 0.1, 'R', 30, 1)).toBeNull();
    const v = pelvisPhaseSpeed(frames, size, 0, 4 / 120, 0.01, 1, 120)!;
    expect(v).toBeCloseTo(((px[4] - px[0]) * 0.01) / (4 / 120), 6);
    const series = speedSeries(frames, size, 0, 0.1, 'R', 0.01, 1);
    expect(series.length).toBeGreaterThan(5);
  });
});

describe('shot taps', () => {
  it('snaps to the shown frame, replaces a tap on the same frame and keeps time order', () => {
    let track = addShotTap([], { t: 2.001, x: 1, y: 1 }, 30);     // frame 60
    track = addShotTap(track, { t: 1.9, x: 2, y: 2 }, 30);         // frame 57
    track = addShotTap(track, { t: 2.03, x: 3, y: 3 }, 30);        // frame 60 again
    expect(track).toEqual([{ t: 57.5 / 30, x: 2, y: 2 }, { t: 60.5 / 30, x: 3, y: 3 }].map(p => ({ ...p, t: Math.round(p.t * 1e6) / 1e6 })));
  });
});

describe('trend', () => {
  it('lists shot put attempts in time order with v0 and result', () => {
    const circle = { x1: 0, y1: 1000, x2: 427, y2: 1000 };
    const shotTrack = [{ t: 1, x: 0, y: 500 }, { t: 1.1, x: 200, y: 400 }];
    const base = { date: '2026-12-01', events: [], calibration: { mode: 'none' as const, fps: 30, circle, shotTrack } };
    const pts = shotTrend([
      { ...base, kind: 'shotput', name: 'b', createdAt: 2, shot: { technique: 'glide', hand: 'R', massKg: 7.26, resultM: 15 } },
      { ...base, kind: 'shotput', name: 'a', createdAt: 1 },
      { ...base, kind: 'sprint', name: 'x', createdAt: 0 },
      { ...base, kind: 'shotput', name: 'empty', createdAt: 3, calibration: undefined },
    ], () => 1);
    expect(pts.map(p => p.label)).toEqual(['2026-12-01 a', '2026-12-01 b']);
    expect(pts[1].result).toBe(15);
    expect(pts[0].v0).toBeGreaterThan(0);
    expect(pts[0].result).toBeNull();
  });
});
