import { describe, it, expect } from 'vitest';
import { applyHomography, homographyFromPoints, trackHomography } from '../../src/lib/homography';

// A camera looking at the track at an angle: world metres → frame px
const camera = [42, -8, 300, 3, -60, 700, 0.004, -0.02, 1];

describe('homography', () => {
  it('recovers a perspective mapping from four points', () => {
    const world = [{ x: 0, y: 0 }, { x: 0, y: 1.22 }, { x: 10, y: 1.22 }, { x: 10, y: 0 }];
    const img = world.map(p => applyHomography(camera, p));
    const H = homographyFromPoints(img, world)!;
    for (const p of [{ x: 3.7, y: 0.4 }, { x: 9.9, y: 1.1 }, { x: 12, y: -0.5 }]) {
      const back = applyHomography(H, applyHomography(camera, p));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('maps the cone rectangle to distances from the start line', () => {
    const world = [{ x: 20, y: 0 }, { x: 20, y: 1.22 }, { x: 30, y: 1.22 }, { x: 30, y: 0 }];
    const img = world.map(p => applyHomography(camera, { x: p.x - 20, y: p.y }));
    const H = trackHomography({ img, lengthM: 10, widthM: 1.22, startM: 20 })!;
    expect(applyHomography(H, applyHomography(camera, { x: 5, y: 0.6 })).x).toBeCloseTo(25, 9);
  });

  it('refuses collinear points', () => {
    const line = [0, 1, 2, 3].map(i => ({ x: i, y: i }));
    expect(homographyFromPoints(line, line)).toBeNull();
  });
});
