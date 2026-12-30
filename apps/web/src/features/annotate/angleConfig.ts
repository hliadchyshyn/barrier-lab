import type { NormalizedLandmark, PoseAngles } from './usePose';

export type HurdlePhase = 'approach' | 'clearance' | 'descent' | 'running';

export function detectHurdlePhase(lm: NormalizedLandmark[], angles: PoseAngles): HurdlePhase {
  const { torsoLean, leftKneeAngle, rightKneeAngle } = angles;
  const minKnee = Math.min(leftKneeAngle, rightKneeAngle);
  const maxKnee = Math.max(leftKneeAngle, rightKneeAngle);
  const kneeDiff = maxKnee - minKnee;

  const leftAnkleY  = lm[27]?.y ?? 1;
  const rightAnkleY = lm[28]?.y ?? 1;
  const minAnkleY   = Math.min(leftAnkleY, rightAnkleY);
  const hipY        = (lm[23].y + lm[24].y) / 2;
  const footElevated = minAnkleY < hipY - 0.1;

  // CLEARANCE in flight: most reliable — one foot clearly above hip in frame
  if (footElevated && torsoLean > 30 && minKnee < 115) return 'clearance';
  // CLEARANCE without foot signal: require very extreme lean (>46°) + very tucked trail leg
  // High threshold prevents false-positives during sprint high-knee-drive
  if (torsoLean > 46 && minKnee < 85 && kneeDiff > 45) return 'clearance';

  // DESCENT: landing leg very extended (>155°) + large knee asymmetry + torso already upright
  // Catches: right knee 168°, left knee 99°, torso ~17° (true angle) → landing after hurdle
  if (maxKnee > 155 && kneeDiff > 40 && torsoLean < 33) return 'descent';
  // DESCENT with foot still elevated but lean recovered
  if (footElevated && torsoLean < 30) return 'descent';

  // APPROACH: forward lean toward hurdle, asymmetric stride
  if (torsoLean > 22 && kneeDiff > 20) return 'approach';
  if (torsoLean > 30) return 'approach';

  return 'running';
}
