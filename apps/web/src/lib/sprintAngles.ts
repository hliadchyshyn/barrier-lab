import { computeKinematics, convert, nearSide, type FrameSize, type Kinematics } from './poseMath';
import type { PoseFrame } from './hurdleKeyFrames';
import { nearest, type StepRow } from './sprintSteps';

export interface PoseInput { frames: PoseFrame[]; size: FrameSize; fps: number }

/** Angles at the first contact after the blocks, in the convention of Walker et al. 2021 (segments from the forward horizontal). */
export interface FirstContactAngles {
  gc1TrunkTD?: number; gc1TrunkTO?: number; gc1ShankTD?: number; gc1ShankTO?: number; gc1AnkleTD?: number;
  gc1Contact?: number; // real s
}

/** Means over the top-speed steps; joint angles inner (180° = straight), as in Mattes et al. 2021. */
export interface MaxVelocityAngles {
  mvHipTD?: number; mvKneeTD?: number; mvAnkleTD?: number; mvHipTO?: number; mvKneeTO?: number; mvAnkleTO?: number;
}

/** The first touchdown counts as the first contact only this soon after movement onset (elite: ≈ 0.54 s). */
const FIRST_CONTACT_WITHIN = 1.0;

const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

function frameAt(pose: PoseInput, time: number) {
  return nearest(pose.frames, time, 1.5 / pose.fps);
}

/** Whole-body kinematics from the near side (trunk is the same from either side). */
function anyKin(pose: PoseInput, time: number): Kinematics | null {
  const f = frameAt(pose, time);
  return f ? computeKinematics(f.landmarks, pose.size) : null;
}

/** The stance leg's kinematics, only when that leg is the near side: the far leg is hidden and guessed by the model. */
function stanceKin(pose: PoseInput, time: number, foot: StepRow['foot']): Kinematics | null {
  const f = frameAt(pose, time);
  const side = foot === 'L' ? 'left' : 'right';
  return f && nearSide(f.landmarks) === side ? computeKinematics(f.landmarks, pose.size, side) : null;
}

export function firstContactAngles(rows: StepRow[], onset: number | null, timeScale: number, pose: PoseInput | null): FirstContactAngles {
  const first = rows[0];
  if (!first || onset === null || first.time <= onset || (first.time - onset) * timeScale > FIRST_CONTACT_WITHIN) return {};
  const out: FirstContactAngles = first.contactTime !== undefined ? { gc1Contact: first.contactTime } : {};
  if (!pose) return out;
  const td = anyKin(pose, first.time), tdLeg = stanceKin(pose, first.time, first.foot);
  const to = first.toeOff !== undefined ? anyKin(pose, first.toeOff) : null;
  const toLeg = first.toeOff !== undefined ? stanceKin(pose, first.toeOff, first.foot) : null;
  return {
    ...out,
    ...(td ? { gc1TrunkTD: convert.trunkFromHorizontal(td.segments.trunk) } : {}),
    ...(to ? { gc1TrunkTO: convert.trunkFromHorizontal(to.segments.trunk) } : {}),
    ...(tdLeg ? { gc1ShankTD: convert.shankFromHorizontal(tdLeg.segments.shank), gc1AnkleTD: tdLeg.joints.ankle } : {}),
    ...(toLeg ? { gc1ShankTO: convert.shankFromHorizontal(toLeg.segments.shank) } : {}),
  };
}

/** Steps whose touchdown falls inside the top-speed window. */
export function topSpeedSteps(rows: StepRow[], window: { from: number; to: number } | null): StepRow[] {
  return window ? rows.filter(r => r.time >= window.from && r.time <= window.to) : [];
}

export function maxVelocityAngles(steps: StepRow[], pose: PoseInput | null): MaxVelocityAngles {
  if (!pose || !steps.length) return {};
  const td = steps.map(s => stanceKin(pose, s.time, s.foot));
  const to = steps.map(s => (s.toeOff !== undefined ? stanceKin(pose, s.toeOff, s.foot) : null));
  const m = (ks: (Kinematics | null)[], j: keyof Kinematics['joints']) => mean(ks.map(k => k?.joints[j]));
  const out: MaxVelocityAngles = {
    mvHipTD: m(td, 'hip'), mvKneeTD: m(td, 'knee'), mvAnkleTD: m(td, 'ankle'),
    mvHipTO: m(to, 'hip'), mvKneeTO: m(to, 'knee'), mvAnkleTO: m(to, 'ankle'),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
