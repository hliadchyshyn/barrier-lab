import { decodeRange, UnsupportedVideo } from '../annotate/pose/decode';
import { DEFAULT_TRACK, toGray, trackPoint, type Gray } from '../../lib/coneTrack';

export type ConeIn = { type: 'track'; url: string; start: number; end: number; at: number; point: { x: number; y: number } } | { type: 'cancel' };
export type ConeOut =
  | { type: 'progress'; done: number; total: number }
  /** points: normalized frame coordinates per decoded frame, null = lost */
  | { type: 'result'; times: number[]; points: ({ x: number; y: number; score: number; predicted?: boolean } | null)[] }
  | { type: 'unsupported'; reason: string }
  | { type: 'error'; message: string };

// shortcut: typed by hand; the WebWorker lib clashes with DOM in the app tsconfig
const scope = self as unknown as { postMessage(m: ConeOut): void; onmessage: ((e: MessageEvent<ConeIn>) => void) | null };
const post = (m: ConeOut) => scope.postMessage(m);
/** Frames are tracked at this size (longest side, px): enough for a cone, ~0.25 MB per frame. */
const TRACK_SIZE = 640;
let cancelled = false;

async function track(msg: Extract<ConeIn, { type: 'track' }>) {
  const frames: { time: number; gray: Gray }[] = [];
  let canvas: OffscreenCanvas | null = null;
  let total = 0;
  await decodeRange(msg.url, msg.start, msg.end,
    meta => {
      total = meta.total;
      const k = TRACK_SIZE / Math.max(meta.width, meta.height);
      canvas = new OffscreenCanvas(Math.round(meta.width * k), Math.round(meta.height * k));
    },
    (image, time) => {
      const ctx = canvas!.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image as CanvasImageSource, 0, 0, canvas!.width, canvas!.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas!.width, canvas!.height);
      frames.push({ time, gray: toGray(data, width, height) });
      if (frames.length % 10 === 0) post({ type: 'progress', done: frames.length, total });
    },
    () => cancelled);
  if (cancelled || !frames.length) return;
  frames.sort((a, b) => a.time - b.time);
  const start = frames.reduce((best, f, i) => (Math.abs(f.time - msg.at) < Math.abs(frames[best].time - msg.at) ? i : best), 0);
  const { width: w, height: h } = frames[0].gray;
  const pts = trackPoint(frames.map(f => f.gray), start, { x: msg.point.x * w, y: msg.point.y * h }, DEFAULT_TRACK);
  post({
    type: 'result',
    times: frames.map(f => f.time),
    points: pts.map(p => (p ? { ...p, x: p.x / w, y: p.y / h } : null)),
  });
}

scope.onmessage = async (e: MessageEvent<ConeIn>) => {
  const msg = e.data;
  if (msg.type === 'cancel') { cancelled = true; return; }
  cancelled = false;
  try {
    await track(msg);
  } catch (err) {
    if (err instanceof UnsupportedVideo) post({ type: 'unsupported', reason: err.message });
    else post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
