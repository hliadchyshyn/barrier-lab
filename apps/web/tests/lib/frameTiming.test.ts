import { describe, it, expect } from 'vitest';
import { estimateFps, stepFrameTime } from '../../src/lib/frameTiming';

describe('estimateFps', () => {
  it('detects 120 fps even with dropped frames', () => {
    const f = 1 / 120;
    expect(estimateFps([0, f, 3 * f, 4 * f, 6 * f, 8 * f])).toBe(120);
  });

  it('snaps 29.97 to 30', () => {
    const f = 1 / 29.97;
    expect(estimateFps([0, f, 2 * f, 3 * f])).toBe(30);
  });

  it('returns null without enough samples', () => {
    expect(estimateFps([0, 0.01])).toBeNull();
    expect(estimateFps([0, 0, 0])).toBeNull();
  });
});

describe('stepFrameTime', () => {
  it('steps exactly one frame (1/120 s) at 120 fps', () => {
    const t0 = stepFrameTime(1, 120, 0);
    const t1 = stepFrameTime(t0, 120, 1);
    expect(t1 - t0).toBeCloseTo(1 / 120, 9);
    expect(stepFrameTime(t1, 120, -1)).toBeCloseTo(t0, 9);
  });

  it('lands mid-frame and never below zero', () => {
    expect(stepFrameTime(0, 30, 0)).toBeCloseTo(0.5 / 30, 9);
    expect(stepFrameTime(0, 30, -1)).toBe(0);
  });
});
