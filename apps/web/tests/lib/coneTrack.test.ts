import { describe, it, expect } from 'vitest';
import { crossingTime, matchTemplate, toGray, trackPoint, type Gray } from '../../src/lib/coneTrack';

// A textured background with a bright cone-like blob, panned by the camera
function frame(w: number, h: number, coneX: number, coneY: number, shift: number): Gray {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const wx = x + shift; // world x seen at screen x
    const bg = 60 + 30 * Math.sin(wx * 0.21) * Math.cos(y * 0.17) + 20 * Math.sin(wx * 0.05 + y * 0.09);
    const r2 = (x - coneX) ** 2 + ((y - coneY) * 0.6) ** 2;
    data[y * w + x] = bg + 150 * Math.exp(-r2 / 30);
  }
  return { width: w, height: h, data };
}

describe('cone tracking', () => {
  it('converts RGBA to luma', () => {
    expect(toGray([255, 255, 255, 255, 0, 0, 0, 255], 2, 1).data[0]).toBeCloseTo(255, 3);
  });

  it('follows a cone while the camera pans, with sub-pixel accuracy', () => {
    const w = 200, h = 120, worldCone = 150;
    // camera pans right 3.3 px per frame: the cone moves left on screen
    const shifts = Array.from({ length: 25 }, (_, i) => i * 3.3);
    const frames = shifts.map(s => frame(w, h, worldCone - s, 70, s));
    const track = trackPoint(frames, 0, { x: worldCone, y: 70 }, { half: 8, radius: 10, minScore: 0.5, maxGap: 0 });
    track.forEach((p, i) => {
      expect(p).not.toBeNull();
      expect(Math.abs(p!.x - (worldCone - shifts[i]))).toBeLessThan(0.6);
    });
  });

  it('tracks backwards from the tapped frame too and reports lost frames as null', () => {
    const w = 200, h = 120;
    const frames = [0, 4, 8, 12].map(s => frame(w, h, 100 - s, 60, s));
    frames.push({ width: w, height: h, data: new Float32Array(w * h) }); // a black frame: lost
    const track = trackPoint(frames, 2, { x: 92, y: 60 }, { half: 8, radius: 10, minScore: 0.5, maxGap: 0 });
    expect(track[0]!.x).toBeCloseTo(100, 0);
    expect(track[4]).toBeNull();
  });

  it('coasts through a short occlusion on the pan prediction and picks the cone up again', () => {
    const w = 200, h = 120, worldCone = 150;
    const shifts = Array.from({ length: 16 }, (_, i) => i * 3);
    const frames = shifts.map((s, i) => {
      const f = frame(w, h, worldCone - s, 70, s);
      if (i >= 6 && i <= 8) { // athlete in front of the cone: a dark block over it
        const d = f.data as Float32Array;
        for (let y = 40; y < 110; y++) for (let x = worldCone - s - 15; x < worldCone - s + 15; x++) d[y * w + x] = 20;
      }
      return f;
    });
    const track = trackPoint(frames, 0, { x: worldCone, y: 70 }, { half: 8, radius: 10, minScore: 0.6, maxGap: 5 });
    expect(track[7]!.predicted).toBe(true);
    expect(Math.abs(track[7]!.x - (worldCone - shifts[7]))).toBeLessThan(1);
    expect(track[12]!.predicted).toBeUndefined();
    expect(Math.abs(track[15]!.x - (worldCone - shifts[15]))).toBeLessThan(0.6);
  });

  it('does not jump to a look-alike next to a hidden cone (a shoe, a lane mark)', () => {
    const w = 200, h = 120, worldCone = 150;
    const shifts = Array.from({ length: 14 }, (_, i) => i * 3);
    const frames = shifts.map((s, i) => {
      const cx = worldCone - s;
      if (i < 5 || i > 7) return frame(w, h, cx, 70, s); // a leg passes a cone in 2–3 frames
      const f = frame(w, h, -100, 70, s); // cone hidden…
      const d = f.data as Float32Array;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // …and a wider blob 9 px to its right
        const r2 = ((x - cx - 9) * 0.7) ** 2 + ((y - 70) * 0.6) ** 2;
        d[y * w + x] += 150 * Math.exp(-r2 / 30);
      }
      return f;
    });
    const track = trackPoint(frames, 0, { x: worldCone, y: 70 }, { half: 8, radius: 10, minScore: 0.5, maxGap: 6, gate: 3 });
    for (const i of [5, 6, 7]) {
      expect(track[i]!.predicted).toBe(true);
      expect(Math.abs(track[i]!.x - (worldCone - shifts[i]))).toBeLessThan(1);
    }
    expect(Math.abs(track[13]!.x - (worldCone - shifts[13]))).toBeLessThan(0.6);
  });

  it('matches exactly at the original spot', () => {
    const f = frame(120, 80, 60, 40, 0);
    const tplFrames = trackPoint([f, f], 0, { x: 60, y: 40 });
    expect(tplFrames[1]!.score).toBeCloseTo(1, 5);
    expect(matchTemplate).toBeTypeOf('function');
  });
});

describe('crossing', () => {
  it('interpolates when the pelvis passes the moving cone on screen', () => {
    const times = [0, 1 / 60, 2 / 60, 3 / 60];
    // cone drifts left (pan), pelvis drifts right: difference −6, −2, +2, +6 px
    const cone = [100, 98, 96, 94];
    const pelvis = [94, 96, 98, 100];
    expect(crossingTime(times, pelvis, cone, 0.02)).toBeCloseTo(1.5 / 60, 9);
  });

  it('skips frames without pose or track and picks the crossing nearest the tap', () => {
    const times = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
    const cone = [50, 50, null, 50, 50, 50];
    const pelvis = [40, 60, 70, 60, 40, 60];
    expect(crossingTime(times, pelvis, cone, 0.45)).toBeCloseTo(0.45, 9);
    expect(crossingTime(times, pelvis, cone, 0)).toBeCloseTo(0.05, 9);
    expect(crossingTime(times, [null, null, null, null, null, null], cone, 0)).toBeNull();
  });
});
