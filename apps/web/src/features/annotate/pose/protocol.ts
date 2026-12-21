import type { Landmark } from '../../../lib/poseMath';
import type { RawPoseFrame } from '../../../lib/athleteTrack';

export type PoseModel = 'lite' | 'full' | 'heavy';
export const POSE_MODELS: PoseModel[] = ['lite', 'full', 'heavy'];

export interface ModelInit {
  model: PoseModel;
  numPoses: number;
}

export type WorkerIn =
  /** Decode [start, end] of an MP4 with WebCodecs and detect poses in every frame. */
  | { type: 'video'; init: ModelInit; url: string; start: number; end: number }
  /** Fallback: one frame grabbed by the page (rVFC); the reply is a `frame` message. */
  | { type: 'bitmap'; init: ModelInit; bitmap: ImageBitmap; time: number }
  | { type: 'cancel' };

export type WorkerOut =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'meta'; width: number; height: number; total: number }
  | { type: 'frame'; frame: RawPoseFrame }
  | { type: 'done'; cancelled: boolean }
  /** The browser cannot decode this file in the worker: use the rVFC fallback. */
  | { type: 'unsupported'; reason: string }
  | { type: 'error'; message: string };

export type { Landmark, RawPoseFrame };
