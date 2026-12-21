import { decodeRange, UnsupportedVideo } from '../annotate/pose/decode';
import { toGray, type Gray } from '../../lib/coneTrack';
import { compose, type Homography } from '../../lib/homography';
import { chainToReference, interFrame } from '../../lib/panTrack';

export type PanIn = { type: 'track'; url: string; start: number; end: number; ref: number } | { type: 'cancel' };
export type PanOut =
  | { type: 'progress'; done: number; total: number }
  /** toRef: per decoded frame, full-size frame px → px of the frame nearest `ref`; null = chain broken */
  | { type: 'result'; refTime: number; times: number[]; toRef: (Homography | null)[] }
  | { type: 'unsupported'; reason: string }
  | { type: 'error'; message: string };

// shortcut: typed by hand; the WebWorker lib clashes with DOM in the app tsconfig
const scope = self as unknown as { postMessage(m: PanOut): void; onmessage: ((e: MessageEvent<PanIn>) => void) | null };
const post = (m: PanOut) => scope.postMessage(m);
/** Motion is measured at this size (longest side, px). */
const TRACK_SIZE = 640;
let cancelled = false;

async function track(msg: Extract<PanIn, { type: 'track' }>) {
  const times: number[] = [], links: (Homography | null)[] = [];
  let canvas: OffscreenCanvas | null = null, prev: Gray | null = null, k = 1, total = 0;
  await decodeRange(msg.url, msg.start, msg.end,
    meta => {
      total = meta.total;
      k = TRACK_SIZE / Math.max(meta.width, meta.height);
      canvas = new OffscreenCanvas(Math.round(meta.width * k), Math.round(meta.height * k));
    },
    (image, time) => {
      const ctx = canvas!.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image as CanvasImageSource, 0, 0, canvas!.width, canvas!.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas!.width, canvas!.height);
      const gray = toGray(data, width, height);
      // VideoDecoder outputs in presentation order, so each link needs only the previous frame
      if (prev) links.push(interFrame(prev, gray, links[links.length - 1] ?? null)?.H ?? null);
      prev = gray;
      times.push(time);
      if (times.length % 10 === 0) post({ type: 'progress', done: times.length, total });
    },
    () => cancelled);
  if (cancelled || !times.length) return;
  const ref = times.reduce((best, tm, i) => (Math.abs(tm - msg.ref) < Math.abs(times[best] - msg.ref) ? i : best), 0);
  // measured on the small frame: full px → small (S), chain, back (S⁻¹)
  const S = [k, 0, 0, 0, k, 0, 0, 0, 1], Sinv = [1 / k, 0, 0, 0, 1 / k, 0, 0, 0, 1];
  post({
    type: 'result', refTime: times[ref], times,
    toRef: chainToReference(links, ref).map(M => (M ? compose(Sinv, compose(M, S)) : null)),
  });
}

scope.onmessage = async (e: MessageEvent<PanIn>) => {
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
