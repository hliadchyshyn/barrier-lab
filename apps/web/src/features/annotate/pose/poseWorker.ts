import { PoseLandmarker } from '@mediapipe/tasks-vision';
// The ES-module WASM loader sets globalThis.ModuleFactory, which a module worker needs (importScripts is unavailable)
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import { decodeRange, UnsupportedVideo } from './decode';
import type { ModelInit, WorkerIn, WorkerOut } from './protocol';

// shortcut: typed by hand; the WebWorker lib clashes with DOM in the app tsconfig
const scope = self as unknown as { postMessage(m: WorkerOut): void; onmessage: ((e: MessageEvent<WorkerIn>) => void) | null };
const post = (m: WorkerOut) => scope.postMessage(m);

let landmarker: PoseLandmarker | null = null;
let loadedKey = '';
let cancelled = false;
// VIDEO mode needs strictly increasing timestamps for the lifetime of the landmarker
let lastTimestamp = 0;

async function getLandmarker({ model, numPoses }: ModelInit): Promise<PoseLandmarker> {
  const key = `${model}/${numPoses}`;
  if (landmarker && loadedKey === key) return landmarker;
  landmarker?.close();
  landmarker = null;
  const create = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: `/models/pose_landmarker_${model}.task`, delegate },
    runningMode: 'VIDEO',
    numPoses,
    ...(delegate === 'GPU' ? { canvas: new OffscreenCanvas(1, 1) } : {}),
  });
  let delegate: 'GPU' | 'CPU' = 'GPU';
  try {
    landmarker = await create('GPU');
  } catch {
    delegate = 'CPU';
    landmarker = await create('CPU');
  }
  loadedKey = key;
  lastTimestamp = 0;
  post({ type: 'ready', delegate });
  return landmarker;
}

function detect(lm: PoseLandmarker, image: TexImageSource, time: number) {
  lastTimestamp = Math.max(lastTimestamp + 1, Math.round(time * 1000));
  const result = lm.detectForVideo(image, lastTimestamp);
  return result.landmarks.map(pose => pose.map(({ x, y, z, visibility }) => ({ x, y, z, visibility })));
}

async function analyseVideo(msg: Extract<WorkerIn, { type: 'video' }>) {
  try {
    await decodeRange(msg.url, msg.start, msg.end,
      async meta => { await getLandmarker(msg.init); post({ type: 'meta', ...meta }); },
      (image, time) => post({ type: 'frame', frame: { time, poses: detect(landmarker!, image, time) } }),
      () => cancelled);
  } catch (e) {
    if (e instanceof UnsupportedVideo) { post({ type: 'unsupported', reason: e.message }); return; }
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    return;
  }
  post({ type: 'done', cancelled });
}

scope.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  try {
    if (msg.type === 'cancel') { cancelled = true; return; }
    if (msg.type === 'video') { cancelled = false; await analyseVideo(msg); return; }
    const lm = await getLandmarker(msg.init);
    post({ type: 'frame', frame: { time: msg.time, poses: detect(lm, msg.bitmap, msg.time) } });
    msg.bitmap.close();
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
