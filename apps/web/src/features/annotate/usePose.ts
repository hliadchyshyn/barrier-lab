import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db, type PoseEdits } from '../../db';
import { DEFAULT_CUTOFF_HZ } from '../../lib/poseFilter';
import { poseAt, savedPicks, type AthletePick, type RawPoseFrame } from '../../lib/athleteTrack';
import type { FrameSize } from '../../lib/poseMath';
import { derivePoseSeries, frameAtTime } from './pose/derive';
import type { PoseModel, WorkerIn, WorkerOut } from './pose/protocol';

export type { FrameAnalysis, TimedContact } from './pose/derive';
export type { HurdlePhase } from './angleConfig';
export type { PoseAngles } from '../../lib/poseMath';
export type { PoseModel } from './pose/protocol';
export { frameAtTime } from './pose/derive';
export type NormalizedLandmark = { x: number; y: number; z?: number; visibility?: number };

const NUM_POSES = 4;
const FALLBACK_RATE = 0.25;
const MODEL_KEY = 'barrier-lab.poseModel';
export const MODEL_STORAGE_KEY = MODEL_KEY;
export const cacheKey = (model: PoseModel) => `pose_landmarker_${model}/float16/1`;

type Status = 'idle' | 'loading' | 'analyzing';

/** Plays [start, end] at 0.25× and hands every presented frame to `onFrame` (rVFC); used when WebCodecs cannot decode. */
async function grabFrames(video: HTMLVideoElement, start: number, end: number, isCancelled: () => boolean,
  onFrame: (bitmap: ImageBitmap, time: number) => Promise<void>): Promise<void> {
  if (!('requestVideoFrameCallback' in video)) throw new Error('requestVideoFrameCallback unsupported');
  const saved = { time: video.currentTime, rate: video.playbackRate, muted: video.muted };
  video.pause();
  video.currentTime = start;
  await new Promise(r => video.addEventListener('seeked', r, { once: true }));
  video.playbackRate = FALLBACK_RATE;
  video.muted = true;
  let busy = false;
  await new Promise<void>((resolve, reject) => {
    const step = (_now: number, meta: VideoFrameCallbackMetadata) => {
      if (isCancelled() || meta.mediaTime > end || video.ended) { resolve(); return; }
      if (!busy) {
        busy = true; // a frame that arrives while the worker is busy is skipped
        createImageBitmap(video).then(b => onFrame(b, meta.mediaTime)).catch(reject).finally(() => { busy = false; });
      }
      video.requestVideoFrameCallback(step);
    };
    video.requestVideoFrameCallback(step);
    video.play().catch(reject);
  });
  video.pause();
  Object.assign(video, { playbackRate: saved.rate, muted: saved.muted, currentTime: saved.time });
}

export function usePose(runId: string | undefined) {
  const workerRef = useRef<Worker | null>(null);
  const cancelRef = useRef(false);
  const [model, setModelState] = useState<PoseModel>(() => (localStorage.getItem(MODEL_KEY) as PoseModel) || 'lite');
  const [cutoffHz, setCutoffHz] = useState(DEFAULT_CUTOFF_HZ);
  const [raw, setRaw] = useState<RawPoseFrame[]>([]);
  const [size, setSize] = useState<FrameSize>({ width: 1, height: 1 });
  const [range, setRange] = useState<[number, number] | null>(null);
  const [picks, setPicks] = useState<AthletePick[]>([]);
  const [edits, setEdits] = useState<PoseEdits>({});
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [progress, setProgress] = useState(0);
  const [delegate, setDelegate] = useState<'GPU' | 'CPU' | null>(null);
  const [fallback, setFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setModel = useCallback((m: PoseModel) => { localStorage.setItem(MODEL_KEY, m); setModelState(m); }, []);

  // Restore a cached analysis for this run and model
  useEffect(() => {
    if (!runId) return;
    let live = true;
    db.poseCache.get([runId, cacheKey(model)]).then(entry => {
      if (!live) return;
      const frames = (entry?.frames ?? []) as RawPoseFrame[];
      setRaw(frames);
      setSize(entry?.size ?? { width: 1, height: 1 });
      setRange(entry?.range ?? null);
      setPicks(savedPicks(frames, entry?.picks, entry?.pick));
      setEdits(entry?.edits ?? {});
    }).catch(() => undefined);
    return () => { live = false; };
  }, [runId, model]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const workerModelRef = useRef<PoseModel | null>(null);
  const worker = useCallback(() => {
    // The MediaPipe wasm loader sets globalThis.ModuleFactory once per worker: a new model needs a fresh worker.
    if (workerModelRef.current !== model) {
      workerRef.current?.terminate();
      workerRef.current = null;
      workerModelRef.current = model;
    }
    workerRef.current ??= new Worker(new URL('./pose/poseWorker.ts', import.meta.url), { type: 'module' });
    return workerRef.current;
  }, [model]);

  /** Runs the worker until done; `send` starts it, frames are collected as they arrive. */
  const runWorker = useCallback((start: WorkerIn | null, onFrame: (f: RawPoseFrame) => void, onMeta: (m: Extract<WorkerOut, { type: 'meta' }>) => void) =>
    new Promise<'done' | 'unsupported'>((resolve, reject) => {
      const w = worker();
      w.onmessage = (e: MessageEvent<WorkerOut>) => {
        const m = e.data;
        if (m.type === 'ready') { setDelegate(m.delegate); setStatus('analyzing'); }
        else if (m.type === 'meta') onMeta(m);
        else if (m.type === 'frame') onFrame(m.frame);
        else if (m.type === 'done') resolve('done');
        else if (m.type === 'unsupported') resolve('unsupported');
        else reject(new Error(m.message));
      };
      if (start) w.postMessage(start);
    }), [worker]);

  const analyzeRange = useCallback(async (video: HTMLVideoElement, src: string, start: number, end: number) => {
    cancelRef.current = false;
    setStatus('loading');
    setProgress(0);
    setError(null);
    setPicking(false);
    const frames: RawPoseFrame[] = [];
    let total = 0;
    let frameSize: FrameSize = { width: video.videoWidth || 1, height: video.videoHeight || 1 };
    const init = { model, numPoses: NUM_POSES };
    const collect = (f: RawPoseFrame) => {
      frames.push(f);
      if (total) setProgress(Math.min(1, frames.length / total));
    };
    try {
      let outcome = await runWorker({ type: 'video', init, url: src, start, end }, collect, m => {
        total = m.total;
        frameSize = { width: m.width, height: m.height };
      });
      if (outcome === 'unsupported' && !cancelRef.current) {
        setFallback(true);
        setStatus('analyzing');
        const fps = 30; // only for the progress estimate
        total = Math.max(1, Math.round((end - start) * fps));
        await grabFrames(video, start, end, () => cancelRef.current, (bitmap, time) => new Promise<void>((resolve, reject) => {
          runWorker(null, f => { collect(f); resolve(); }, () => undefined).catch(reject);
          worker().postMessage({ type: 'bitmap', init, bitmap, time } satisfies WorkerIn, [bitmap]);
        }));
        outcome = 'done';
      }
      if (cancelRef.current) return;
      frames.sort((a, b) => a.time - b.time);
      setRaw(frames);
      setSize(frameSize);
      setRange([start, end]);
      setPicks(savedPicks(frames));
      setEdits({});
      if (!frames.some(f => f.poses.length)) setError('noPose');
      if (runId) await db.poseCache.put({ runId, modelVersion: cacheKey(model), frames, createdAt: Date.now(), range: [start, end], size: frameSize });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      workerRef.current?.terminate();
      workerRef.current = null;
    } finally {
      setStatus('idle');
    }
  }, [model, runId, runWorker, worker]);

  const cancelAnalysis = useCallback(() => {
    cancelRef.current = true;
    workerRef.current?.postMessage({ type: 'cancel' } satisfies WorkerIn);
  }, []);

  const series = useMemo(
    () => (picks.length && raw.length ? derivePoseSeries(raw, picks, size, cutoffHz, edits) : { frames: [], contacts: [], fps: 0 }),
    [raw, picks, size, cutoffHz, edits],
  );

  /** Picks the athlete under a tap (normalized frame coordinates) on the frame shown at `time`. */
  const pickAt = useCallback((time: number, point: { x: number; y: number }) => {
    const shown = frameAtTime(raw, time);
    if (!shown) return; // outside the analysed clip: keep waiting for a tap
    const frame = raw.indexOf(shown);
    const pose = poseAt(shown.poses, point);
    if (pose >= 0) {
      // Another anchor: the track is re-checked from this frame; a new pick on the same frame replaces the old one
      const next = [...picks.filter(p => p.frame !== frame), { frame, pose }];
      setPicks(next);
      if (runId) db.poseCache.update([runId, cacheKey(model)], { picks: next }).catch(() => undefined);
    }
    setPicking(false);
  }, [raw, runId, model, picks]);

  /** Saves a new edit map for this run's analysis on the device (re-analysis replaces the entry and drops it). */
  const saveEdits = useCallback((next: PoseEdits) => {
    setEdits(next);
    if (runId) db.poseCache.update([runId, cacheKey(model)], { edits: next }).catch(() => undefined);
  }, [runId, model]);

  const rawIndexAt = useCallback((time: number) => {
    const shown = frameAtTime(raw, time);
    return shown ? raw.indexOf(shown) : -1;
  }, [raw]);

  /** Moves one landmark of the frame shown at `time` (normalized frame coordinates). */
  const moveLandmark = useCallback((time: number, landmark: number, point: { x: number; y: number }) => {
    const i = rawIndexAt(time);
    if (i < 0) return;
    saveEdits({ ...edits, [i]: { ...edits[i], [landmark]: point } });
  }, [rawIndexAt, edits, saveEdits]);

  const resetFrameEdits = useCallback((time: number) => {
    const i = rawIndexAt(time);
    if (i < 0 || !edits[i]) return;
    const { [i]: _drop, ...rest } = edits;
    saveEdits(rest);
  }, [rawIndexAt, edits, saveEdits]);

  return {
    model, setModel, cutoffHz, setCutoffHz,
    moveLandmark, resetFrameEdits,
    frameEdited: (time: number) => !!edits[rawIndexAt(time)],
    editedFrames: Object.keys(edits).length,
    analyzeRange, cancelAnalysis,
    isLoadingModel: status === 'loading',
    isAnalyzingVideo: status !== 'idle',
    analysisProgress: progress,
    delegate, fallback, error,
    range, size,
    rawFrames: raw,
    videoFrames: series.frames,
    contacts: series.contacts,
    fps: series.fps,
    hasManyAthletes: raw.some(f => f.poses.length > 1),
    picking, setPicking, pickAt,
    anchors: picks.length,
    /** Back to one automatic pick: drops the user's anchors. */
    resetPicks: () => {
      const next = savedPicks(raw);
      setPicks(next);
      if (runId) db.poseCache.update([runId, cacheKey(model)], { picks: next, pick: undefined }).catch(() => undefined);
    },
  };
}
