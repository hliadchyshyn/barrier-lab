import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../../db';
import type { PanSeries } from '../../lib/panTrack';
import type { PanIn, PanOut } from './panWorker';

export type PanState =
  | { status: 'idle' }
  | { status: 'tracking'; done: number; total: number }
  | { status: 'error'; reason: 'unsupported' | 'failed' };

/** Mode D: the run's camera motion, saved on this device; `compute` measures it in a worker. */
export function usePanTrack(runId: string | undefined) {
  const [pan, setPan] = useState<PanSeries | null>(null);
  const [state, setState] = useState<PanState>({ status: 'idle' });
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);

  useEffect(() => {
    if (!runId) return;
    let live = true;
    db.panTracks.get(runId).then(e => { if (live && e) setPan({ refTime: e.refTime, times: e.times, toRef: e.toRef }); }).catch(() => undefined);
    return () => { live = false; };
  }, [runId]);

  const compute = useCallback((url: string, start: number, end: number, ref: number) => {
    if (!runId) return;
    workerRef.current ??= new Worker(new URL('./panWorker.ts', import.meta.url), { type: 'module' });
    const w = workerRef.current;
    setState({ status: 'tracking', done: 0, total: 0 });
    w.onmessage = (e: MessageEvent<PanOut>) => {
      const m = e.data;
      if (m.type === 'progress') setState({ status: 'tracking', done: m.done, total: m.total });
      else if (m.type === 'unsupported') setState({ status: 'error', reason: 'unsupported' });
      else if (m.type === 'error') setState({ status: 'error', reason: 'failed' });
      else {
        const series = { refTime: m.refTime, times: m.times, toRef: m.toRef };
        setPan(series);
        setState({ status: 'idle' });
        db.panTracks.put({ runId, ...series, createdAt: Date.now() }).catch(() => undefined); // cache only: recomputable
      }
    };
    w.postMessage({ type: 'track', url, start: Math.max(0, start), end, ref } satisfies PanIn);
  }, [runId]);

  const cancel = useCallback(() => {
    workerRef.current?.postMessage({ type: 'cancel' } satisfies PanIn);
    setState({ status: 'idle' });
  }, []);

  return { pan, state, compute, cancel };
}
