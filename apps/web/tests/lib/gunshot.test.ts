import { describe, it, expect } from 'vitest';
import { detectGunshot } from '../../src/lib/gunshot';

const RATE = 48000;

function track(seconds: number, noise: number, seed = 1): Float32Array {
  const out = new Float32Array(seconds * RATE);
  let s = seed;
  for (let i = 0; i < out.length; i++) {
    s = (s * 16807) % 2147483647;
    out[i] = ((s / 2147483647) * 2 - 1) * noise;
  }
  return out;
}

function addShot(t: Float32Array, at: number, amp: number) {
  const i0 = Math.round(at * RATE);
  for (let i = 0; i < 0.15 * RATE && i0 + i < t.length; i++) {
    t[i0 + i] += amp * Math.exp(-i / (0.02 * RATE)) * (i % 2 ? 1 : -1);
  }
}

describe('detectGunshot', () => {
  it('finds a gun at 1.234 s within 2 ms over crowd noise', () => {
    const t = track(3, 0.05);
    addShot(t, 1.234, 0.9);
    expect(detectGunshot(t, RATE)!).toBeCloseTo(1.234, 2);
    expect(Math.abs(detectGunshot(t, RATE)! - 1.234)).toBeLessThan(0.002);
  });

  it('prefers the sharp gun over a later, slowly rising cheer', () => {
    const t = track(4, 0.03);
    addShot(t, 0.8, 0.7);
    for (let i = 2 * RATE; i < 4 * RATE; i++) t[i] += Math.sin(i / 7) * 0.9 * Math.min(1, (i - 2 * RATE) / RATE);
    expect(Math.abs(detectGunshot(t, RATE)! - 0.8)).toBeLessThan(0.002);
  });

  it('returns null for steady noise without a gun', () => {
    expect(detectGunshot(track(2, 0.2), RATE)).toBeNull();
  });
});

describe('detectGunshot rejects what is not a single gun', () => {
  it('returns null for repeated similar impulses (footsteps, hurdle hits)', () => {
    const t = track(3, 0.03);
    for (const at of [1.0, 1.35, 1.7, 2.05]) addShot(t, at, 0.6);
    expect(detectGunshot(t, RATE)).toBeNull();
  });

  it('returns null for a crowd that swells without a sharp onset', () => {
    const t = track(4, 0.02);
    for (let i = RATE; i < 4 * RATE; i++) t[i] += ((i * 7919) % 1000 / 500 - 1) * 0.6 * Math.min(1, (i - RATE) / (1.5 * RATE));
    expect(detectGunshot(t, RATE)).toBeNull();
  });

  it('still finds a gun followed by quieter footsteps', () => {
    const t = track(3, 0.03);
    addShot(t, 0.9, 0.9);
    for (const at of [1.4, 1.7, 2.0]) addShot(t, at, 0.3);
    expect(Math.abs(detectGunshot(t, RATE)! - 0.9)).toBeLessThan(0.002);
  });
});
