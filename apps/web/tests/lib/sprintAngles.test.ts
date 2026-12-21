import { describe, it, expect } from 'vitest';
import { firstContactAngles, maxVelocityAngles, topSpeedSteps, type PoseInput } from '../../src/lib/sprintAngles';
import type { StepRow } from '../../src/lib/sprintSteps';

const rad = (d: number) => (d * Math.PI) / 180;
const SQ = { width: 1000, height: 1000 };

/**
 * A side-view frame running to the right, right side nearer the camera: trunk leaning `trunk`° forward from
 * vertical, thigh `thigh`° forward from vertical, shank `shank`° (+ = ankle ahead of the knee).
 */
function frame(time: number, trunk: number, thigh: number, shank: number, near: 'left' | 'right' = 'right') {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.2 }));
  const idx = near === 'right'
    ? { shoulder: 12, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32, elbow: 14, wrist: 16 }
    : { shoulder: 11, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31, elbow: 13, wrist: 15 };
  const put = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: 0.9 }; };
  const hip = { x: 0.5, y: 0.5 };
  const knee = { x: hip.x + 0.2 * Math.sin(rad(thigh)), y: hip.y + 0.2 * Math.cos(rad(thigh)) };
  const ankle = { x: knee.x + 0.2 * Math.sin(rad(shank)), y: knee.y + 0.2 * Math.cos(rad(shank)) };
  put(idx.hip, hip.x, hip.y);
  put(idx.shoulder, hip.x + 0.3 * Math.sin(rad(trunk)), hip.y - 0.3 * Math.cos(rad(trunk)));
  put(idx.knee, knee.x, knee.y);
  put(idx.ankle, ankle.x, ankle.y);
  put(idx.heel, ankle.x - 0.02, ankle.y + 0.02);
  put(idx.toe, ankle.x + 0.05, ankle.y + 0.02);
  put(idx.elbow, hip.x, hip.y - 0.15);
  put(idx.wrist, hip.x + 0.05, hip.y - 0.1);
  return { time, landmarks: lm };
}

const pose = (frames: ReturnType<typeof frame>[]): PoseInput => ({ frames, size: SQ, fps: 120 });
const step = (n: number, foot: 'L' | 'R', time: number, contact: number, extra: Partial<StepRow> = {}): StepRow =>
  ({ n, foot, time, toeOff: time + contact, contactTime: contact, ...extra });

describe('firstContactAngles (Walker 2021 convention)', () => {
  // Elite means: trunk 39° / 43° to horizontal = 51° / 47° from vertical; shank 35° / 26° = ankle 55° / 64° behind the knee
  const p = pose([frame(1.5, 51, 30, -55), frame(1.675, 47, -20, -64)]);

  it('converts trunk and shank to the forward horizontal at touchdown and toe-off', () => {
    const a = firstContactAngles([step(1, 'R', 1.5, 0.175)], 1.0, 1, p);
    expect(a.gc1TrunkTD).toBeCloseTo(39, 6);
    expect(a.gc1TrunkTO).toBeCloseTo(43, 6);
    expect(a.gc1ShankTD).toBeCloseTo(35, 6);
    expect(a.gc1ShankTO).toBeCloseTo(26, 6);
    expect(a.gc1Contact).toBe(0.175);
  });

  it('takes leg angles only when the stance leg is the near side; trunk from either', () => {
    const a = firstContactAngles([step(1, 'L', 1.5, 0.175)], 1.0, 1, p);
    expect(a.gc1TrunkTD).toBeCloseTo(39, 6);
    expect(a.gc1ShankTD).toBeUndefined();
    expect(a.gc1AnkleTD).toBeUndefined();
  });

  it('is empty when the first touchdown is not the first contact (more than 1 s after onset) or before onset', () => {
    expect(firstContactAngles([step(1, 'R', 2.5, 0.175)], 1.0, 1, p)).toEqual({});
    expect(firstContactAngles([step(1, 'R', 0.9, 0.175)], 1.0, 1, p)).toEqual({});
    expect(firstContactAngles([step(1, 'R', 1.5, 0.175)], null, 1, p)).toEqual({});
  });

  it('gives the contact time without pose', () => {
    expect(firstContactAngles([step(1, 'R', 1.5, 0.175)], 1.0, 1, null)).toEqual({ gc1Contact: 0.175 });
  });
});

describe('top-speed steps', () => {
  it('keeps touchdowns inside the window', () => {
    const rows = [step(1, 'R', 1, 0.1), step(2, 'L', 2, 0.1), step(3, 'R', 3, 0.1)];
    expect(topSpeedSteps(rows, { from: 1.5, to: 3 }).map(r => r.n)).toEqual([2, 3]);
    expect(topSpeedSteps(rows, null)).toEqual([]);
  });

  it('averages near-side stance joints; the hip goes past 180° at toe-off', () => {
    // touchdown: upright trunk, thigh 33° forward → hip 147°; toe-off: thigh 1° behind → hip 181°
    const p = pose([frame(2, 0, 33, 0), frame(2.1, 0, -1, -30), frame(3, 0, 33, 0, 'left'), frame(3.1, 0, -1, -30, 'left')]);
    const mv = maxVelocityAngles([step(1, 'R', 2, 0.1), step(2, 'R', 3, 0.1)], p);
    expect(mv.mvHipTD).toBeCloseTo(147, 6); // the second step's right leg is the far side: left out
    expect(mv.mvHipTO).toBeCloseTo(181, 6);
    expect(mv.mvKneeTD).toBeCloseTo(180 - 33, 6);
  });
});
