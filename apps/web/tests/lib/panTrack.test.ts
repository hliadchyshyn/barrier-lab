import { describe, it, expect } from 'vitest';
import type { Gray } from '../../src/lib/coneTrack';
import { applyHomography, homographyFromPoints } from '../../src/lib/homography';
import { chainToReference, goodFeatures, interFrame, ransacHomography, trackAt } from '../../src/lib/panTrack';

// A textured world seen by a camera shifted by `shift` px and zoomed by `zoom` about the image centre,
// with a bright blob moving on its own (the athlete).
function view(w: number, h: number, shift: number, zoom: number, blobX: number): Gray {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const wx = (x - w / 2) / zoom + w / 2 + shift, wy = (y - h / 2) / zoom + h / 2;
    const bg = 100 + 40 * Math.sin(wx * 0.23) * Math.cos(wy * 0.19) + 30 * Math.sin(wx * 0.07 + wy * 0.11) + 20 * Math.cos(wx * 0.31 - wy * 0.05);
    data[y * w + x] = bg + 120 * Math.exp(-(((x - blobX) / 12) ** 2 + ((y - h / 2) / 30) ** 2));
  }
  return { width: w, height: h, data };
}
// frame px → world px for `view`
const toWorld = (w: number, h: number, shift: number, zoom: number) => (p: { x: number; y: number }) =>
  ({ x: (p.x - w / 2) / zoom + w / 2 + shift, y: (p.y - h / 2) / zoom + h / 2 });

describe('pan tracking', () => {
  it('fits a homography by least squares from more than four points', () => {
    const H = [1.1, 0.02, 5, -0.01, 0.95, -3, 1e-4, 2e-4, 1];
    const src = [0, 1, 2, 3, 4, 5].map(i => ({ x: 50 * i, y: 30 * ((i * 7) % 5) }));
    const fit = homographyFromPoints(src, src.map(p => applyHomography(H, p)))!;
    fit.forEach((v, i) => expect(v).toBeCloseTo(H[i], 6));
  });

  it('RANSAC ignores points that move on their own', () => {
    const src = Array.from({ length: 30 }, (_, i) => ({ x: (i * 37) % 300, y: (i * 53) % 200 }));
    const dst = src.map((p, i) => (i % 5 === 0 ? { x: p.x + 40, y: p.y } : { x: p.x - 12, y: p.y + 1 }));
    const r = ransacHomography(src, dst, 1, 200)!;
    expect(r.inliers).toBe(24);
    const q = applyHomography(r.H, { x: 100, y: 100 });
    expect(q.x).toBeCloseTo(88, 6);
    expect(q.y).toBeCloseTo(101, 6);
  });

  it('finds textured points', () => {
    expect(goodFeatures(view(200, 120, 0, 1, -100), { cell: 40, half: 7, maxPoints: 80 }).length).toBe(8); // one per 40 px cell;
  });

  it('follows a pan with a little zoom and maps every frame back to the reference', () => {
    const w = 240, h = 140;
    const cams = Array.from({ length: 8 }, (_, i) => ({ shift: i * 6, zoom: 1 + i * 0.004, blob: 40 + i * 20 }));
    const frames = cams.map(c => view(w, h, c.shift, c.zoom, c.blob));
    const links = frames.slice(1).map((b, k) => interFrame(frames[k], b, null)?.H ?? null);
    expect(links.every(Boolean)).toBe(true);
    const ref = 3;
    const toRef = chainToReference(links, ref);
    const p = { x: 150, y: 90 }; // a point in frame 7 → the same world point in frame 3
    const world = toWorld(w, h, cams[7].shift, cams[7].zoom)(p);
    const back = applyHomography(toRef[7]!, p);
    const worldViaRef = toWorld(w, h, cams[ref].shift, cams[ref].zoom)(back);
    expect(Math.hypot(worldViaRef.x - world.x, worldViaRef.y - world.y)).toBeLessThan(1); // ~0.15 px per link, sub-pixel matching
    const p0 = toWorld(w, h, cams[ref].shift, cams[ref].zoom)(applyHomography(toRef[0]!, { x: 60, y: 40 }));
    const w0 = toWorld(w, h, cams[0].shift, cams[0].zoom)({ x: 60, y: 40 });
    expect(Math.hypot(p0.x - w0.x, p0.y - w0.y)).toBeLessThan(0.5);
  });

  it('breaks the chain at a missing link', () => {
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const out = chainToReference([I, null, I], 0);
    expect(out[1]).not.toBeNull();
    expect(out[2]).toBeNull();
    expect(out[3]).toBeNull();
  });

  it('maps frames to the track: fixed camera always, panning only with motion for the tap frame', () => {
    const rect = { img: [{ x: 0, y: 100 }, { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], lengthM: 10, widthM: 10, startM: 0 };
    expect(applyHomography(trackAt(rect, null, 60)!(5)!, { x: 50, y: 100 }).x).toBeCloseTo(5, 9);
    const panning = { ...rect, panning: true, time: 1 };
    expect(trackAt(panning, null, 60)).toBeNull();
    const shift = (dx: number) => [1, 0, dx, 0, 1, 0, 0, 0, 1];
    const pan = { refTime: 1, times: [1, 1 + 1 / 60, 1 + 2 / 60], toRef: [shift(0), shift(10), null] };
    expect(trackAt({ ...panning, time: 2 }, pan, 60)).toBeNull(); // cones re-tapped on another frame
    const at = trackAt(panning, pan, 60)!;
    expect(applyHomography(at(1 + 1 / 60)!, { x: 40, y: 100 }).x).toBeCloseTo(5, 9); // 40 px here = 50 px at the tap frame
    expect(at(1 + 2 / 60)).toBeNull();
    expect(at(3)).toBeNull();
  });
});
