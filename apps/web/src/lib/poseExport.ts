import { computeKinematics, type FrameSize, type Landmark } from './poseMath';

/** MediaPipe BlazePose landmark names, index order. */
export const LANDMARK_NAMES = [
  'nose', 'left_eye_inner', 'left_eye', 'left_eye_outer', 'right_eye_inner', 'right_eye', 'right_eye_outer',
  'left_ear', 'right_ear', 'mouth_left', 'mouth_right', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow',
  'left_wrist', 'right_wrist', 'left_pinky', 'right_pinky', 'left_index', 'right_index', 'left_thumb', 'right_thumb',
  'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle', 'left_heel', 'right_heel',
  'left_foot_index', 'right_foot_index',
] as const;

interface Frame { time: number; landmarks: Landmark[] }
const r = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d) : '');

/**
 * Per-frame CSV: video time, real time, near-side joint and segment angles (°), then every landmark in frame px.
 * Time is real seconds from the first frame (slow motion divided out).
 */
export function poseToCSV(frames: Frame[], size: FrameSize, timeScale: number): string {
  const t0 = frames[0]?.time ?? 0;
  const angleCols = ['side', 'hip', 'knee', 'ankle', 'shoulder', 'elbow', 'trunk', 'thigh', 'shank', 'upper_arm', 'foot'];
  const header = ['video_time_s', 'time_s', ...angleCols, ...LANDMARK_NAMES.flatMap(n => [`${n}_x`, `${n}_y`, `${n}_vis`])];
  const rows = frames.map(f => {
    const k = computeKinematics(f.landmarks, size);
    const { joints: j, segments: s } = k;
    return [
      r(f.time, 6), r((f.time - t0) * timeScale, 6), k.side,
      ...[j.hip, j.knee, j.ankle, j.shoulder, j.elbow, s.trunk, s.thigh, s.shank, s.upperArm, s.foot].map(v => r(v, 2)),
      ...f.landmarks.flatMap(p => [r(p.x * size.width, 2), r(p.y * size.height, 2), r(p.visibility ?? 1, 3)]),
    ].join(',');
  });
  return [header.join(','), ...rows].join('\n') + '\n';
}

/**
 * OpenSim .trc with the 2D landmarks in pixels (Y up, Z = 0), as Sports2D writes its _px.trc files.
 * shortcut: pixels, not metres — one camera has no depth; scale in OpenSim or use Pose2Sim for 3D.
 */
export function poseToTRC(frames: Frame[], size: FrameSize, timeScale: number, fileName: string): string {
  const n = frames.length, m = LANDMARK_NAMES.length;
  const t0 = frames[0]?.time ?? 0;
  // median step, not span/count: frames where no person was found are missing
  const steps = frames.slice(1).map((f, i) => (f.time - frames[i].time) * timeScale).filter(d => d > 0).sort((a, b) => a - b);
  const rate = steps.length ? 1 / steps[Math.floor(steps.length / 2)] : 0;
  const lines = [
    `PathFileType\t4\t(X/Y/Z)\t${fileName}`,
    'DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\tOrigDataRate\tOrigDataStartFrame\tOrigNumFrames',
    [r(rate, 2), r(rate, 2), n, m, 'px', r(rate, 2), 1, n].join('\t'),
    ['Frame#', 'Time', ...LANDMARK_NAMES.flatMap(name => [name, '', ''])].join('\t'),
    ['', '', ...LANDMARK_NAMES.flatMap((_, i) => [`X${i + 1}`, `Y${i + 1}`, `Z${i + 1}`])].join('\t'),
    '',
    ...frames.map((f, i) => [
      i + 1, r((f.time - t0) * timeScale, 6),
      ...f.landmarks.flatMap(p => [r(p.x * size.width, 3), r((1 - p.y) * size.height, 3), '0']),
    ].join('\t')),
  ];
  return lines.join('\n') + '\n';
}
