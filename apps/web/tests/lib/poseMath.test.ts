import { describe, it, expect } from 'vitest';
import { angle3, computeKinematics, convert, torsoLean } from '../../src/lib/poseMath';

const HD = { width: 1920, height: 1080 };

describe('angle3', () => {
  it('measures a true right angle as 90° in a 16:9 frame', () => {
    // 100 px right of b and 100 px above b, expressed in normalized coordinates
    const b = { x: 0.5, y: 0.5 };
    const a = { x: 0.5 + 100 / 1920, y: 0.5 };
    const c = { x: 0.5, y: 0.5 - 100 / 1080 };
    expect(angle3(a, b, c, HD)).toBeCloseTo(90, 6);
  });

  it('measures a 45° diagonal correctly despite aspect ratio', () => {
    const b = { x: 0.5, y: 0.5 };
    const a = { x: 0.5 + 100 / 1920, y: 0.5 };
    const c = { x: 0.5 + 100 / 1920, y: 0.5 - 100 / 1080 };
    expect(angle3(a, b, c, HD)).toBeCloseTo(45, 6);
  });

  it('returns 0 for degenerate points', () => {
    const p = { x: 0.3, y: 0.3 };
    expect(angle3(p, p, p, HD)).toBe(0);
  });
});

describe('torsoLean', () => {
  it('gives 45° when shoulders are offset equally in pixels horizontally and vertically', () => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0 }));
    lm[23] = lm[24] = { x: 0.5, y: 0.6 };
    lm[11] = lm[12] = { x: 0.5 + 108 / 1920, y: 0.6 - 108 / 1080 };
    expect(torsoLean(lm, HD)).toBeCloseTo(45, 6);
  });
});

describe('computeKinematics', () => {
  const SQ = { width: 1000, height: 1000 };
  // Right side faces the camera, athlete runs to the left (forward = -1)
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.2 }));
  const set = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: 0.9 }; };
  set(12, 0.45, 0.3);  // shoulder: 0.05 ahead (left) of hip, 0.2 above → trunk lean atan(0.05/0.2)
  set(24, 0.5, 0.5);   // hip
  set(26, 0.4, 0.6);   // knee: thigh 45° forward
  set(28, 0.4, 0.8);   // ankle: shank vertical
  set(30, 0.45, 0.8);  // heel
  set(32, 0.35, 0.8);  // toe, pointing left: foot flat
  set(14, 0.5, 0.45);  // elbow: upper arm swung back
  set(16, 0.45, 0.4);  // wrist

  it('picks the more visible side and the running direction', () => {
    const k = computeKinematics(lm, SQ);
    expect(k.side).toBe('right');
    expect(k.forward).toBe(-1);
  });

  it('measures signed segment angles relative to the running direction', () => {
    const { segments } = computeKinematics(lm, SQ);
    expect(segments.trunk).toBeCloseTo(Math.atan(0.25) * 180 / Math.PI, 6);
    expect(segments.thigh).toBeCloseTo(45, 6);
    expect(segments.shank).toBeCloseTo(0, 6);
    expect(segments.foot).toBeCloseTo(0, 6);
    expect(segments.upperArm).toBeLessThan(0);
  });

  it('measures joint angles on the near side', () => {
    const { joints } = computeKinematics(lm, SQ);
    expect(joints.knee).toBeCloseTo(135, 6);
    expect(joints.ankle).toBeCloseTo(90, 6);
  });

  it('within 0–180° the signed hip equals the inner shoulder–hip–knee angle', () => {
    const { joints } = computeKinematics(lm, SQ);
    expect(joints.hip).toBeCloseTo(angle3(lm[12], lm[24], lm[26], SQ), 6);
  });

  it('hip goes past 180° when the thigh is behind the trunk line (toe-off, Mattes 2021: 181 ± 5°)', () => {
    const toeOff = lm.map(p => ({ ...p }));
    toeOff[12] = { x: 0.5, y: 0.3, visibility: 0.9 };                                    // upright trunk
    toeOff[26] = { x: 0.5 + Math.tan((3 * Math.PI) / 180) * 0.1, y: 0.6, visibility: 0.9 }; // thigh 3° behind
    const { joints } = computeKinematics(toeOff, SQ);
    expect(joints.hip).toBeCloseTo(183, 6);
    expect(angle3(toeOff[12], toeOff[24], toeOff[26], SQ)).toBeCloseTo(177, 6); // the unsigned angle folds it back
  });

  it('shoulder: + arm ahead of the trunk line, − behind', () => {
    const { joints, segments } = computeKinematics(lm, SQ);
    expect(joints.shoulder).toBeLessThan(0); // the elbow is behind: swung back
    expect(joints.shoulder).toBeCloseTo(segments.upperArm + segments.trunk, 9);
  });
});

describe('convert to reference conventions', () => {
  it('WI18 first contact: trunk 39° to horizontal is a 51° forward lean from vertical', () => {
    expect(convert.trunkFromHorizontal(51)).toBe(39);
    expect(convert.trunkFromHorizontal(0)).toBe(90);
    expect(convert.trunkFromHorizontal(109)).toBe(-19); // set position: shoulders below the hips
  });

  it('WI18 first contact: shank 35° to horizontal is the ankle 55° behind the knee', () => {
    expect(convert.shankFromHorizontal(-55)).toBe(35);
    expect(convert.shankFromHorizontal(0)).toBe(90);
  });

  it('GER knee lift: thigh 21° below horizontal is 69° forward from vertical', () => {
    expect(convert.thighBelowHorizontal(69)).toBe(21);
  });

  it('flexion is 180° minus the inner angle', () => {
    expect(convert.flexion(155)).toBe(25);
  });
});
