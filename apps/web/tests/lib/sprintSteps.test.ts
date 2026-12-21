import { describe, it, expect } from 'vitest';
import { stepsFromContacts, groundPositions, speedFromPositions, markCrossings, footPoint } from '../../src/lib/sprintSteps';
import type { Landmark } from '../../src/lib/poseMath';
import type { AnalysisEvent } from '../../src/types';

const size = { width: 1000, height: 500 };
// Identity-like homography: x metres = px / 100 (camera perpendicular, flat track)
const H = [0.01, 0, 0, 0, 0.01, 0, 0, 0, 1];
const fixed = () => H;

function body(pelvisX: number, feet: { L: number; R: number }, ankleY = 0.9): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  lm[23] = lm[24] = { x: pelvisX, y: 0.5 };
  lm[27] = { x: feet.L, y: ankleY }; lm[28] = { x: feet.R, y: ankleY - 0.1 };
  lm[29] = { x: feet.L - 0.01, y: 0.95 }; lm[31] = { x: feet.L + 0.01, y: 0.95 };
  lm[30] = { x: feet.R - 0.01, y: 0.95 }; lm[32] = { x: feet.R + 0.01, y: 0.95 };
  return lm;
}

describe('mode C steps', () => {
  it('measures step length, time, frequency, contact and flight', () => {
    const frames = [
      { time: 1.0, landmarks: body(0.2, { L: 0.25, R: 0.1 }) },
      { time: 1.25, landmarks: body(0.4, { L: 0.25, R: 0.45 }) },
      { time: 1.5, landmarks: body(0.6, { L: 0.66, R: 0.45 }) },
    ];
    const ev = (type: AnalysisEvent['type'], foot: 'L' | 'R', videoTime: number): AnalysisEvent => ({ type, foot, videoTime });
    const events = [ev('touchdown', 'L', 1.0), ev('toeoff', 'L', 1.1), ev('touchdown', 'R', 1.25), ev('toeoff', 'R', 1.36), ev('touchdown', 'L', 1.5)];
    const rows = stepsFromContacts(events, frames, size, fixed, 1, 60);
    expect(rows.map(r => r.foot)).toEqual(['L', 'R', 'L']);
    expect(rows[0].xM).toBeCloseTo(2.5, 9);
    expect(rows[1].lengthM).toBeCloseTo(2.0, 9);
    expect(rows[2].lengthM).toBeCloseTo(2.1, 9);
    expect(rows[1].stepTime).toBeCloseTo(0.25, 9);
    expect(rows[1].frequency).toBeCloseTo(4, 9);
    expect(rows[0].contactTime).toBeCloseTo(0.1, 9);
    expect(rows[0].flightTime).toBeCloseTo(0.15, 9);
    expect(rows[2].flightTime).toBeUndefined();
  });

  it('keeps step times without a homography', () => {
    const rows = stepsFromContacts([{ type: 'touchdown', foot: 'L', videoTime: 1 }, { type: 'touchdown', foot: 'R', videoTime: 1.5 }], [], size, null, 0.5, 60);
    expect(rows[1].stepTime).toBeCloseTo(0.25, 9);
    expect(rows[1].lengthM).toBeUndefined();
  });

  it('holds the stance foot still on the track: its position is the median over the contact', () => {
    // pose jitter on the stance foot: 2.50, 2.53, 2.49, 2.70 (a glitch), 2.51 m
    const xs = [0.25, 0.253, 0.249, 0.27, 0.251];
    const frames = xs.map((x, i) => ({ time: 1 + i / 100, landmarks: body(0.3, { L: x, R: 0.1 }) }));
    const rows = stepsFromContacts([{ type: 'touchdown', foot: 'L', videoTime: 1 }, { type: 'toeoff', foot: 'L', videoTime: 1.04 }], frames, size, fixed, 1, 100);
    expect(rows[0].xM).toBeCloseTo(2.51, 9);
  });

  it('follows a panning camera through a per-frame mapping', () => {
    // the camera pans 1 m per 0.25 s: the same foot spot sits 100 px further left on screen each 0.25 s
    const pan = (time: number) => [0.01, 0, (time - 1) * 4, 0, 0.01, 0, 0, 0, 1];
    const frames = [
      { time: 1.0, landmarks: body(0.2, { L: 0.25, R: 0.1 }) },
      { time: 1.25, landmarks: body(0.3, { L: 0.15, R: 0.35 }) },
    ];
    const rows = stepsFromContacts([{ type: 'touchdown', foot: 'L', videoTime: 1 }, { type: 'touchdown', foot: 'R', videoTime: 1.25 }], frames, size, pan, 1, 60);
    expect(rows[0].xM).toBeCloseTo(2.5, 9);
    expect(rows[1].xM).toBeCloseTo(4.5, 9); // 350 px + 1 m of pan
    expect(groundPositions(frames, size, t => (t > 1.1 ? null : pan(t)))).toHaveLength(1); // no mapping = no position
  });

  it('uses the foot middle', () => {
    expect(footPoint(body(0.5, { L: 0.3, R: 0.7 }), 'R', size)).toEqual({ x: 700, y: 475 });
  });
});

describe('mode C positions', () => {
  // pelvis moves 10 px per frame at 100 fps → 0.1 m / 0.01 s = 10 m/s
  const frames = Array.from({ length: 30 }, (_, i) => ({ time: i / 100, landmarks: body(0.1 + i * 0.01, { L: 0.3, R: 0.3 }) }));
  const series = groundPositions(frames, size, fixed);
  it('projects the pelvis onto the ground line and gives speed', () => {
    expect(series[0].x).toBeCloseTo(1.0, 9);
    const v = speedFromPositions(series, 1, 2);
    expect(v.every(p => Math.abs(p.v - 10) < 1e-9)).toBe(true);
    expect(speedFromPositions(series, 2, 2)[0].v).toBeCloseTo(5, 9); // time scale applies
    expect(speedFromPositions(series, 0.25, 2)).toEqual([]); // 40 m/s: a wrong rectangle or a panning camera, not a sprinter
  });

  it('finds sub-frame mark crossings and flags extrapolated ones', () => {
    const c = markCrossings(series, [1.55, 3.6, 9], { startM: 1, lengthM: 2 });
    expect(c).toHaveLength(2);
    expect(c[0]).toEqual({ markIndex: 0, time: expect.closeTo(0.055, 9), extrapolated: false });
    expect(c[1].extrapolated).toBe(true);
  });
});
