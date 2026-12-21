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
