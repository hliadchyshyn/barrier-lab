import type { Landmark, FrameSize } from './poseMath';
import { MIN_VISIBILITY } from './poseFilter';

export type Foot = 'L' | 'R';

export interface ContactEvent {
  type: 'touchdown' | 'toeoff';
  foot: Foot;
  frame: number; // index into the analysed frame sequence
  confidence: number; // 0..1
}

/** A foot is in contact while it moves slower than this share of the hips' running speed. */
export const STANCE_SPEED_RATIO = 0.25;
/** …and stays within this share of leg length above the lowest foot position nearby. */
export const GROUND_TOLERANCE = 0.15;
/** Below this fps a sprint contact (~80–120 ms) spans too few frames for ±1 frame accuracy. */
export const MIN_CONTACT_FPS = 60;

const FEET: Record<Foot, { heel: number; toe: number; hip: number; ankle: number }> = {
  L: { heel: 29, toe: 31, hip: 23, ankle: 27 },
  R: { heel: 30, toe: 32, hip: 24, ankle: 28 },
};

type Pt = { x: number; y: number };
const visible = (p: Landmark | undefined): p is Landmark => !!p && (p.visibility ?? 1) >= MIN_VISIBILITY;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

/** Horizontal speed (px/s) by central difference; null where a neighbour is missing. */
function speedX(pts: (Pt | null)[], fps: number): (number | null)[] {
  return pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const span = Math.min(pts.length - 1, i + 1) - Math.max(0, i - 1);
    return a && b && span > 0 ? (Math.abs(b.x - a.x) * fps) / span : null;
  });
}

/**
 * Touchdowns and toe-offs from heel/toe landmarks (29–32), for a FIXED camera and smoothed landmarks.
 * Stance = the foot nearly stops horizontally while near the ground; touchdown is the first stance frame,
 * toe-off the last. A contact cut by the start/end of the clip yields only the event that is inside it.
 */
export function detectContacts(frames: (Landmark[] | null)[], fps: number, size: FrameSize): ContactEvent[] {
  const px = (p: Landmark): Pt => ({ x: p.x * size.width, y: p.y * size.height });
  const hip = frames.map(f => (f && visible(f[23]) && visible(f[24]) ? px({ x: (f[23].x + f[24].x) / 2, y: (f[23].y + f[24].y) / 2 }) : null));
  const runSpeed = median(speedX(hip, fps).filter((v): v is number => v !== null));
  if (runSpeed <= 0) return [];
  const minFrames = Math.max(2, Math.round(0.03 * fps)); // a sprint contact lasts ≥ ~80 ms
  const window = Math.round(0.5 * fps);
  const footPts = (foot: Foot) => frames.map(f => {
    const { heel, toe } = FEET[foot];
    return f && visible(f[heel]) && visible(f[toe]) ? px({ x: (f[heel].x + f[toe].x) / 2, y: Math.max(f[heel].y, f[toe].y) }) : null;
  });
  const both = { L: footPts('L'), R: footPts('R') };
  const legPx = median(frames.flatMap(f => (f ? (['L', 'R'] as Foot[]).filter(k => visible(f[FEET[k].hip]) && visible(f[FEET[k].ankle]))
    .map(k => Math.hypot((f[FEET[k].hip].x - f[FEET[k].ankle].x) * size.width, (f[FEET[k].hip].y - f[FEET[k].ankle].y) * size.height)) : [])));
  // Ground = the lowest foot point within ±0.5 s; it follows perspective as the athlete crosses the frame
  const groundY = frames.map((_, i) => Math.max(...[both.L, both.R].flatMap(s => s.slice(Math.max(0, i - window), i + window + 1)).map(p => p?.y ?? -Infinity)));

  return (['L', 'R'] as Foot[]).flatMap(foot => {
    const pts = both[foot];
    const speed = speedX(pts, fps);
    const stance = pts.map((p, i) => p !== null && speed[i] !== null
      && speed[i]! < STANCE_SPEED_RATIO * runSpeed && groundY[i] - p.y <= GROUND_TOLERANCE * legPx);
    const events: ContactEvent[] = [];
    for (let i = 0; i < stance.length; i++) {
      if (!stance[i] || (i > 0 && stance[i - 1])) continue;
      let j = i;
      while (j + 1 < stance.length && stance[j + 1]) j++;
      if (j - i + 1 >= minFrames) {
        const { heel, toe } = FEET[foot];
        const vis = frames.slice(i, j + 1).map(f => Math.min(f![heel].visibility ?? 1, f![toe].visibility ?? 1));
        const stillness = 1 - median(speed.slice(i, j + 1) as number[]) / (STANCE_SPEED_RATIO * runSpeed);
        const confidence = Math.round(Math.min(1, median(vis) * (0.5 + 0.5 * stillness)) * 100) / 100;
        if (i > 0 && pts[i - 1]) events.push({ type: 'touchdown', foot, frame: i, confidence });
        if (j < stance.length - 1 && pts[j + 1]) events.push({ type: 'toeoff', foot, frame: j, confidence });
      }
      i = j;
    }
    return events;
  }).sort((a, b) => a.frame - b.frame);
}

/** Flight over a hurdle lasts ≥ 1.6× an ordinary running flight and at least 0.2 s. */
const CLEARANCE_FLIGHT_RATIO = 1.6;
const MIN_CLEARANCE_FLIGHT_S = 0.2;

/**
 * Hurdle landings from foot contacts: the touchdown that ends a flight much longer than the
 * athlete's ordinary running flights (toe-off → next touchdown). Returns up to `hurdleCount` times, sorted.
 */
export function hurdlesFromContacts(contacts: { type: ContactEvent['type']; time: number }[], hurdleCount: number): number[] {
  const sorted = [...contacts].sort((a, b) => a.time - b.time);
  const flights = sorted.flatMap((c, i) => {
    const next = sorted[i + 1];
    return c.type === 'toeoff' && next?.type === 'touchdown' ? [{ duration: next.time - c.time, landing: next.time }] : [];
  });
  if (flights.length < 3) return [];
  const typical = median(flights.map(f => f.duration));
  const limit = Math.max(CLEARANCE_FLIGHT_RATIO * typical, MIN_CLEARANCE_FLIGHT_S);
  return flights.filter(f => f.duration >= limit).map(f => f.landing).slice(0, hurdleCount);
}
