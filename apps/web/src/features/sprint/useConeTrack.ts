import { useCallback, useEffect, useRef, useState } from 'react';
import { crossingTime } from '../../lib/coneTrack';
import { frameAtTime } from '../annotate/pose/derive';
import type { Landmark } from '../../lib/poseMath';
import type { ConeIn, ConeOut } from './coneWorker';

/** Tracked window around the tap, video s each side: covers the athlete's approach at sprint speed. */
export const CONE_WINDOW_S = 1.5;

export type ConeResult = Extract<ConeOut, { type: 'result' }>;
export interface ConeProposal { time: number; score: number }
export type ConeState =
  | { status: 'idle' }
  | { status: 'tracking'; done: number; total: number }
  | { status: 'done'; result: ConeResult; proposal: ConeProposal | null }
  | { status: 'error'; reason: 'unsupported' | 'failed' | 'noPose' };

/**
 * Mode B: track a tapped cone through the pan in a worker, then find when the pelvis passes it on screen.
 * `poseFrames` must cover the window (pose analysis first).
 */
export function useConeTrack() {
  const [state, setState] = useState<ConeState>({ status: 'idle' });
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);

  const track = useCallback((url: string, at: number, point: { x: number; y: number }, poseFrames: { time: number; landmarks: Landmark[] }[], fps: number) => {
    const start = Math.max(0, at - CONE_WINDOW_S), end = at + CONE_WINDOW_S;
    if (!poseFrames.some(f => f.time >= start && f.time <= end)) { setState({ status: 'error', reason: 'noPose' }); return; }
    workerRef.current ??= new Worker(new URL('./coneWorker.ts', import.meta.url), { type: 'module' });
    const w = workerRef.current;
    setState({ status: 'tracking', done: 0, total: 0 });
    w.onmessage = (e: MessageEvent<ConeOut>) => {
      const m = e.data;
      if (m.type === 'progress') setState({ status: 'tracking', done: m.done, total: m.total });
      else if (m.type === 'unsupported') setState({ status: 'error', reason: 'unsupported' });
      else if (m.type === 'error') setState({ status: 'error', reason: 'failed' });
      else setState({ status: 'done', result: m, proposal: propose(m, poseFrames, at, fps) });
    };
    w.postMessage({ type: 'track', url, start, end, at, point } satisfies ConeIn);
  }, []);

  const cancel = useCallback(() => {
    workerRef.current?.postMessage({ type: 'cancel' } satisfies ConeIn);
    setState({ status: 'idle' });
  }, []);

  return { state, track, cancel };
}

function propose(r: ConeResult, pose: { time: number; landmarks: Landmark[] }[], at: number, fps: number): ConeProposal | null {
  const pelvisX = r.times.map(t => {
    const f = frameAtTime(pose, t, fps);
    return f ? (f.landmarks[23].x + f.landmarks[24].x) / 2 : null;
  });
  const time = crossingTime(r.times, pelvisX, r.points.map(p => p?.x ?? null), at);
  if (time === null) return null;
  // confidence: the worst real match in the frames around the crossing
  const near = r.points.filter((p, i) => p && !p.predicted && Math.abs(r.times[i] - time) < 0.2);
  return { time, score: near.length ? Math.min(...near.map(p => p!.score)) : 0 };
}
