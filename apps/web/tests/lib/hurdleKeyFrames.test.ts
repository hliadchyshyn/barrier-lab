import { describe, it, expect } from 'vitest';
import { clearanceAngles, kinogramTimes } from '../../src/lib/hurdleKeyFrames';

const SQ = { width: 1000, height: 1000 };

// Athlete running right; the pelvis rises to its highest point at t = 0.2
function frame(time: number, pelvisY: number) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.2 }));
  const set = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: 0.9 }; };
  set(23, 0.5, pelvisY); set(24, 0.5, pelvisY);
  set(11, 0.55, pelvisY - 0.2); set(12, 0.55, pelvisY - 0.2); // trunk leaning forward
  set(25, 0.6, pelvisY); set(27, 0.7, pelvisY);               // left (lead) leg straight ahead, horizontal
  set(29, 0.69, pelvisY + 0.01); set(31, 0.72, pelvisY - 0.01);
  set(26, 0.45, pelvisY + 0.15); set(28, 0.35, pelvisY + 0.2); // right (trail) leg behind
  set(30, 0.34, pelvisY + 0.2); set(32, 0.37, pelvisY + 0.21);
  return { time, landmarks: lm };
}

describe('clearanceAngles', () => {
  const frames = [0, 0.1, 0.2, 0.3, 0.4].map(t => frame(t, 0.5 + Math.abs(t - 0.2) * 0.2));

  it('measures trunk at takeoff and the lead leg at the highest pelvis', () => {
    const a = clearanceAngles(frames, SQ, 0, 0.4, 'L', 10);
    expect(a.trunkAtTakeoff).toBeCloseTo(Math.atan(0.05 / 0.2) * 180 / Math.PI, 6);
    expect(a.peakTime).toBe(0.2);
    expect(a.side).toBe('left');
    expect(a.leadThighAtPeak).toBeCloseTo(90, 6);
    expect(a.leadKneeAtPeak).toBeCloseTo(180, 6);
  });

  it('leaves angles undefined without pose frames at those times', () => {
    expect(clearanceAngles(frames, SQ, 5, 6, 'L', 10)).toEqual({});
  });
});

describe('kinogramTimes', () => {
  it('uses the midpoint as an approximate peak and adds the first step when known', () => {
    const k = kinogramTimes(1, 1.4);
    expect(k.map(f => f.key)).toEqual(['takeoff', 'peak', 'descent', 'touchdown']);
    expect(k[1]).toEqual({ key: 'peak', time: 1.2, approx: true });
    expect(kinogramTimes(1, 1.4, 1.15, 1.62).map(f => f.time)).toEqual([1, 1.15, 1.275, 1.4, 1.62]);
  });
});
