import { describe, it, expect } from 'vitest';
import { angle3, torsoLean } from '../../src/lib/poseMath';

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
