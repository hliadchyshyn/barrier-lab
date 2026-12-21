import { describe, it, expect } from 'vitest';
import { detectContacts, hurdlesFromContacts } from '../../src/lib/contacts';

const SIZE = { width: 1920, height: 1080 };
const FPS = 120;

/**
 * Synthetic sprint seen from the side: hips move at a constant 8 m/s (1 m = 200 px).
 * Each foot alternates 0.1 s stance (still on the ground) and 0.2 s flight (moves at 2× hip speed, lifted).
 */
function gait(nFrames: number, noisePx = 0) {
  const v = 8 * 200 / FPS; // px per frame
  const stance = 12, swing = 24, cycle = stance + swing;
  const truth: { type: string; foot: string; frame: number }[] = [];
  const footX = { L: 300, R: 300 + v * (cycle / 2) };
  const rand = (() => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noisePx; })();
  const frames = Array.from({ length: nFrames }, (_, i) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.9 }));
    const hipX = 300 + v * i;
    const put = (idx: number, x: number, y: number) => { lm[idx] = { x: (x + rand()) / SIZE.width, y: (y + rand()) / SIZE.height, visibility: 0.9 }; };
    put(23, hipX, 600); put(24, hipX, 600);
    (['L', 'R'] as const).forEach((foot, k) => {
      const phase = (i + k * cycle / 2) % cycle;
      if (phase === 0 && i > 0) truth.push({ type: 'touchdown', foot, frame: i });
      if (phase === stance - 1) truth.push({ type: 'toeoff', foot, frame: i });
      const lift = phase < stance ? 0 : 60 * Math.sin((Math.PI * (phase - stance)) / swing);
      if (phase >= stance) footX[foot] += (v * cycle) / swing;
      const [heel, toe, ankle] = foot === 'L' ? [29, 31, 27] : [30, 32, 28];
      put(heel, footX[foot] - 15, 1000 - lift); put(toe, footX[foot] + 15, 1000 - lift); put(ankle, footX[foot], 980 - lift);
    });
    return lm;
  });
  return { frames, truth };
}

describe('detectContacts', () => {
  it('finds every touchdown and toe-off within ±1 frame at 120 fps', () => {
    const { frames, truth } = gait(240);
    const found = detectContacts(frames, FPS, SIZE);
    const inside = truth.filter(t => t.frame > 1 && t.frame < 238);
    for (const t of inside) {
      const match = found.find(f => f.type === t.type && f.foot === t.foot && Math.abs(f.frame - t.frame) <= 1);
      expect(match, `${t.type} ${t.foot} @${t.frame}`).toBeDefined();
    }
    expect(inside.length).toBeGreaterThan(20);
    expect(found.length).toBeLessThanOrEqual(truth.length);
    expect(found.every(f => f.confidence > 0.5 && f.confidence <= 1)).toBe(true);
  });

  it('stays within ±2 frames with 2 px landmark jitter', () => {
    const { frames, truth } = gait(240, 2);
    const found = detectContacts(frames, FPS, SIZE);
    const inside = truth.filter(t => t.frame > 2 && t.frame < 237);
    const hits = inside.filter(t => found.some(f => f.type === t.type && f.foot === t.foot && Math.abs(f.frame - t.frame) <= 2));
    expect(hits.length / inside.length).toBeGreaterThanOrEqual(0.9);
  });

  it('returns nothing when the athlete does not move', () => {
    const frames = Array.from({ length: 50 }, () => Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 })));
    expect(detectContacts(frames, FPS, SIZE)).toEqual([]);
  });
});

describe('hurdlesFromContacts', () => {
  // Running flights of 0.12 s; flights of 0.35 s over two hurdles end at 2.0 and 3.0
  const contacts: { type: 'touchdown' | 'toeoff'; time: number }[] = [];
  let t = 1;
  for (const flight of [0.12, 0.12, 0.35, 0.12, 0.12, 0.12, 0.35, 0.12]) {
    contacts.push({ type: 'touchdown', time: t }, { type: 'toeoff', time: t + 0.1 });
    t += 0.1 + flight;
  }
  const landings = contacts.filter((c, i) => c.type === 'touchdown' && i > 0 && c.time - contacts[i - 1].time > 0.3).map(c => c.time);

  it('takes the touchdowns that end long flights', () => {
    expect(hurdlesFromContacts(contacts, 10)).toEqual(landings);
    expect(hurdlesFromContacts(contacts, 1)).toEqual(landings.slice(0, 1));
  });

  it('finds nothing without enough flights, so the caller can fall back', () => {
    expect(hurdlesFromContacts(contacts.slice(0, 3), 10)).toEqual([]);
  });
});
