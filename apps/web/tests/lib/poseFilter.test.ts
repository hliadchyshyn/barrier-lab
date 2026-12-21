import { describe, it, expect } from 'vitest';
import { butterworthFiltFilt, fillGaps, smoothLandmarks } from '../../src/lib/poseFilter';

const sine = (fHz: number, fs: number, n: number, amp = 1) =>
  Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * fHz * i) / fs));
const rms = (x: number[]) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe('fillGaps', () => {
  it('interpolates gaps up to 3 frames, keeps longer gaps and edges empty', () => {
    expect(fillGaps([0, null, null, 3])).toEqual([0, 1, 2, 3]);
    expect(fillGaps([0, null, null, null, null, 5])).toEqual([0, null, null, null, null, 5]);
    expect(fillGaps([null, 1, null])).toEqual([null, 1, null]);
  });
});

describe('Butterworth zero-phase low-pass', () => {
  const fs = 120;
  it('keeps a slow movement (1 Hz) and removes jitter (30 Hz) at a 6 Hz cutoff', () => {
    const slow = sine(1, fs, 600);
    const noisy = slow.map((v, i) => v + 0.2 * Math.sin((2 * Math.PI * 30 * i) / fs));
    const out = butterworthFiltFilt(noisy, fs, 6);
    const mid = (a: number[]) => a.slice(60, -60);
    const err = mid(out).map((v, i) => v - mid(slow)[i]);
    expect(rms(err)).toBeLessThan(0.01); // jitter of rms 0.14 reduced > 10×
  });

  it('has no time shift: a peak stays on its frame', () => {
    const pulse = Array.from({ length: 241 }, (_, i) => Math.exp(-(((i - 120) / 12) ** 2)));
    const out = butterworthFiltFilt(pulse, fs, 6);
    expect(out.indexOf(Math.max(...out))).toBe(120);
  });

  it('a constant stays constant, including the ends', () => {
    expect(butterworthFiltFilt(Array(30).fill(5), fs, 6).every(v => Math.abs(v - 5) < 1e-9)).toBe(true);
  });

  it('passes through when the cutoff is not below Nyquist', () => {
    const x = [1, 3, 2, 5];
    expect(butterworthFiltFilt(x, 10, 6)).toEqual(x);
  });
});

describe('smoothLandmarks', () => {
  it('fills a hidden point for 2 frames and leaves other frames alone where already smooth', () => {
    const frames = Array.from({ length: 20 }, (_, i) => [{ x: i / 100, y: 0.5, visibility: i === 8 || i === 9 ? 0.1 : 0.9 }]);
    const out = smoothLandmarks(frames, 30, 6);
    expect(out[8]![0].x).toBeCloseTo(0.08, 3);
    expect(out[9]![0].visibility).toBe(0.5);
    expect(frames[8][0].visibility).toBe(0.1); // input not mutated
  });
});
