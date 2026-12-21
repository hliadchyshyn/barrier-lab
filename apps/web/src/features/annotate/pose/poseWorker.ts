import { createFile, DataStream, Endianness, MP4BoxBuffer, type Sample } from 'mp4box';
import { PoseLandmarker } from '@mediapipe/tasks-vision';
// The ES-module WASM loader sets globalThis.ModuleFactory, which a module worker needs (importScripts is unavailable)
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import { decodeWindow, editListShift, rotationFromMatrix } from '../../../lib/videoTrack';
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

/** Draws a frame upright when the track is stored rotated (phone portrait video). */
function upright(frame: VideoFrame, rotation: number, canvas: OffscreenCanvas | null): TexImageSource {
  if (!rotation || !canvas) return frame;
  const w = frame.displayWidth, h = frame.displayHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(frame, -w / 2, -h / 2);
  return canvas;
}

interface Demuxed {
  config: VideoDecoderConfig;
  samples: Sample[];
  timescale: number;
  shift: number;
  rotation: number;
  width: number;
  height: number;
}

async function demux(url: string): Promise<Demuxed> {
  // shortcut: the whole file is read into memory; stream it with Range requests if long videos run out of memory
  const buf = await (await fetch(url)).arrayBuffer();
  return new Promise((resolve, reject) => {
    const file = createFile();
    const samples: Sample[] = [];
    let meta = null as Omit<Demuxed, 'samples'> | null; // set in onReady, which runs inside appendBuffer
    file.onError = (_module: string, message: string) => reject(new Error(message));
    file.onReady = info => {
      const track = info.videoTracks[0];
      if (!track) { reject(new Error('no video track')); return; }
      const trak = file.getTrackById(track.id);
      const entry = trak.mdia.minf.stbl.stsd.entries[0] as unknown as Record<string, { write(s: DataStream): void } | undefined>;
      const box = entry.avcC ?? entry.hvcC ?? entry.vpcC ?? entry.av1C;
      let description: Uint8Array | undefined;
      if (box) {
        const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
        box.write(stream);
        description = new Uint8Array(stream.buffer, 8); // without the box header
      }
      const rotation = rotationFromMatrix(track.matrix);
      const [w, h] = [track.video?.width ?? track.track_width, track.video?.height ?? track.track_height];
      meta = {
        config: { codec: track.codec, codedWidth: w, codedHeight: h, description },
        timescale: track.timescale,
        shift: editListShift(track.edits, track.timescale, track.movie_timescale),
        rotation,
        width: rotation % 180 ? h : w,
        height: rotation % 180 ? w : h,
      };
      file.setExtractionOptions(track.id, null, { nbSamples: Infinity });
      file.start();
    };
    file.onSamples = (_id: number, _user: unknown, s: Sample[]) => { samples.push(...s); };
    file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(buf, 0));
    file.flush();
    if (!meta) reject(new Error('unreadable MP4'));
    else resolve({ ...meta, samples });
  });
}

async function analyseVideo(msg: Extract<WorkerIn, { type: 'video' }>) {
  let video: Demuxed;
  try {
    video = await demux(msg.url);
  } catch (e) {
    post({ type: 'unsupported', reason: e instanceof Error ? e.message : 'demux' });
    return;
  }
  if (typeof VideoDecoder === 'undefined' || !(await VideoDecoder.isConfigSupported(video.config)).supported) {
    post({ type: 'unsupported', reason: `codec ${video.config.codec}` });
    return;
  }
  const window = decodeWindow(video.samples, video.timescale, video.shift, msg.start, msg.end);
  if (!window) { post({ type: 'done', cancelled: false }); return; }
  const lm = await getLandmarker(msg.init);
  const inRange = video.samples.slice(window.first, window.last + 1)
    .filter(s => { const t = s.cts / video.timescale + video.shift; return t >= msg.start - 1e-6 && t <= msg.end + 1e-6; }).length;
  post({ type: 'meta', width: video.width, height: video.height, total: inRange });

  const canvas = video.rotation ? new OffscreenCanvas(video.width, video.height) : null;
  let failure: Error | null = null;
  const decoder = new VideoDecoder({
    output: frame => {
      const time = frame.timestamp / 1e6;
      try {
        if (!cancelled && time >= msg.start - 1e-6 && time <= msg.end + 1e-6) {
          post({ type: 'frame', frame: { time, poses: detect(lm, upright(frame, video.rotation, canvas), time) } });
        }
      } catch (e) {
        failure = e instanceof Error ? e : new Error(String(e));
      } finally {
        frame.close();
      }
    },
    error: e => { failure = e; },
  });
  decoder.configure(video.config);
  for (let i = window.first; i <= window.last && !cancelled && !failure; i++) {
    const s = video.samples[i];
    decoder.decode(new EncodedVideoChunk({
      type: s.is_sync ? 'key' : 'delta',
      timestamp: Math.round(((s.cts / video.timescale) + video.shift) * 1e6),
      duration: Math.round((s.duration / video.timescale) * 1e6),
      data: s.data!,
    }));
    // Backpressure: detection is slower than decoding, keep only a few frames in flight
    while (decoder.decodeQueueSize > 2 && !failure) await new Promise(r => decoder.addEventListener('dequeue', r, { once: true }));
  }
  if (!failure && !cancelled) await decoder.flush().catch((e: Error) => { failure = e; });
  if (decoder.state !== 'closed') decoder.close();
  if (failure) post({ type: 'error', message: (failure as Error).message });
  else post({ type: 'done', cancelled });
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
