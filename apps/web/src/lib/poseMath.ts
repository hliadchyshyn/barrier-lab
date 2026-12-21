export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface PoseAngles {
  torsoLean: number;
  rightKneeAngle: number;
  leftKneeAngle: number;
  rightElbowAngle: number;
  leftElbowAngle: number;
}

export interface FrameSize {
  width: number;
  height: number;
}

const DEG = 180 / Math.PI;

// MediaPipe landmarks are normalized separately per axis; angles must be measured in pixels
function toPx(p: Landmark, size: FrameSize) {
  return { x: p.x * size.width, y: p.y * size.height };
}

export function angle3(a: Landmark, b: Landmark, c: Landmark, size: FrameSize): number {
  const [pa, pb, pc] = [toPx(a, size), toPx(b, size), toPx(c, size)];
  const v1 = { x: pa.x - pb.x, y: pa.y - pb.y };
  const v2 = { x: pc.x - pb.x, y: pc.y - pb.y };
  const mag = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (mag === 0) return 0;
  const cos = (v1.x * v2.x + v1.y * v2.y) / mag;
  return Math.acos(Math.max(-1, Math.min(1, cos))) * DEG;
}

/** Angle of the hip→shoulder segment from vertical, degrees (0 = upright). */
export function torsoLean(lm: Landmark[], size: FrameSize): number {
  const hip = toPx({ x: (lm[23].x + lm[24].x) / 2, y: (lm[23].y + lm[24].y) / 2 }, size);
  const sh  = toPx({ x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2 }, size);
  return Math.atan2(Math.abs(sh.x - hip.x), hip.y - sh.y) * DEG;
}

export function computeAngles(pts: Landmark[], size: FrameSize): PoseAngles {
  return {
    torsoLean: torsoLean(pts, size),
    rightKneeAngle:  angle3(pts[24], pts[26], pts[28], size),
    leftKneeAngle:   angle3(pts[23], pts[25], pts[27], size),
    rightElbowAngle: angle3(pts[12], pts[14], pts[16], size),
    leftElbowAngle:  angle3(pts[11], pts[13], pts[15], size),
  };
}

export type Side = 'left' | 'right';

// MediaPipe BlazePose indices per side
const SIDE_IDX = {
  left:  { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const;

export interface Kinematics {
  side: Side; // the side facing the camera; its joints are measured
  forward: 1 | -1; // running direction on screen: +1 = to the right
  /**
   * °. Knee, ankle, elbow: inner angle (180 = straight). Hip: inner angle that goes past 180 when the thigh is behind
   * the trunk line (extension at toe-off, as in Mattes 2021). Shoulder: + arm ahead of the trunk line, − behind.
   */
  joints: { hip: number; knee: number; ankle: number; shoulder: number; elbow: number };
  /** Signed segment angles, °: positive = distal end ahead of the proximal one in the running direction. */
  segments: { trunk: number; thigh: number; shank: number; upperArm: number; foot: number }; // foot: from horizontal, positive = toe up
}

const vis = (p: Landmark | undefined) => p?.visibility ?? 1;

/** The side whose leg and shoulder are more visible: on a side view this is the near side. */
export function nearSide(lm: Landmark[]): Side {
  const score = (s: Side) => Object.values(SIDE_IDX[s]).reduce((sum, i) => sum + vis(lm[i]), 0);
  return score('left') >= score('right') ? 'left' : 'right';
}

type Ref = 'down' | 'up' | 'horizontal';

/** Signed angle of segment a→b, °: from vertical (down/up) positive = b ahead of a; from horizontal positive = b above a. */
function segmentAngle(a: Landmark, b: Landmark, ref: Ref, forward: 1 | -1, size: FrameSize): number {
  const [pa, pb] = [toPx(a, size), toPx(b, size)];
  const dx = (pb.x - pa.x) * forward, dy = pb.y - pa.y; // screen y grows downward
  if (dx === 0 && dy === 0) return 0;
  if (ref === 'down') return Math.atan2(dx, dy) * DEG;
  if (ref === 'up') return Math.atan2(dx, -dy) * DEG;
  return Math.atan2(-dy, dx) * DEG;
}

export function computeKinematics(lm: Landmark[], size: FrameSize, side: Side = nearSide(lm)): Kinematics {
  const s = SIDE_IDX[side];
  const p = (i: number) => lm[i];
  const toeDx = toPx(p(s.toe), size).x - toPx(p(s.heel), size).x;
  // The foot points forward; fall back to the knee being ahead of the hip
  const forward: 1 | -1 = (toeDx !== 0 ? toeDx : toPx(p(s.knee), size).x - toPx(p(s.hip), size).x) >= 0 ? 1 : -1;
  const segments = {
    trunk: segmentAngle(p(s.hip), p(s.shoulder), 'up', forward, size),
    thigh: segmentAngle(p(s.hip), p(s.knee), 'down', forward, size),
    shank: segmentAngle(p(s.knee), p(s.ankle), 'down', forward, size),
    upperArm: segmentAngle(p(s.shoulder), p(s.elbow), 'down', forward, size),
    foot: segmentAngle(p(s.heel), p(s.toe), 'horizontal', forward, size),
  };
  return {
    side,
    forward,
    joints: {
      // Signed from the segments: an unsigned angle folds hip extension (183°) back to 177° and cannot tell an arm
      // swung forward from one swung back. Within 0–180° the hip equals the inner shoulder–hip–knee angle.
      hip: 180 - (segments.thigh + segments.trunk),
      knee: angle3(p(s.hip), p(s.knee), p(s.ankle), size),
      ankle: angle3(p(s.knee), p(s.ankle), p(s.toe), size),
      shoulder: segments.upperArm + segments.trunk,
      elbow: angle3(p(s.shoulder), p(s.elbow), p(s.wrist), size),
    },
    segments,
  };
}

/**
 * Conversions to the conventions of published references (tests/lib/poseMath.test.ts). Ours: segments from vertical,
 * + = forward in the running direction; trunk = hip→shoulder, limbs = proximal→distal.
 */
export const convert = {
  /** Walker et al. 2021 (WI18): hip→shoulder, counter-clockwise from the forward horizontal; upright = 90°. */
  trunkFromHorizontal: (trunk: number) => 90 - trunk,
  /** WI18: ankle→knee, counter-clockwise from the forward horizontal; vertical shank = 90°, knee ahead = less. */
  shankFromHorizontal: (shank: number) => 90 + shank,
  /** Mattes et al. 2021 (GER): thigh below the horizontal at knee lift; horizontal thigh = 0°. */
  thighBelowHorizontal: (thigh: number) => 90 - thigh,
  /** Sources that use flexion: 0 = straight. */
  flexion: (inner: number) => 180 - inner,
} as const;
