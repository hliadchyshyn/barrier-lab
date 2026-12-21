import { createFile, DataStream, Endianness, MP4BoxBuffer, type Sample } from 'mp4box';
import { decodeWindow, editListShift, rotationFromMatrix } from '../../../lib/videoTrack';

// Worker-side MP4 demux + WebCodecs decode of a time range, shared by the pose and cone-tracking workers.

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

export class UnsupportedVideo extends Error {}

/**
 * Decodes every frame with a timestamp in [start, end] and hands it upright to `onFrame` (closed afterwards).
 * `onMeta` gets the upright size and the frame count first. Throws UnsupportedVideo when the browser cannot do it.
 */
export async function decodeRange(
  url: string, start: number, end: number,
  onMeta: (m: { width: number; height: number; total: number }) => void | Promise<void>,
  onFrame: (image: TexImageSource, time: number) => void,
  isCancelled: () => boolean,
): Promise<void> {
  let video: Demuxed;
  try {
    video = await demux(url);
  } catch (e) {
    throw new UnsupportedVideo(e instanceof Error ? e.message : 'demux');
  }
  if (typeof VideoDecoder === 'undefined' || !(await VideoDecoder.isConfigSupported(video.config)).supported) {
    throw new UnsupportedVideo(`codec ${video.config.codec}`);
  }
  const window = decodeWindow(video.samples, video.timescale, video.shift, start, end);
  if (!window) return;
  const inRange = video.samples.slice(window.first, window.last + 1)
    .filter(s => { const t = s.cts / video.timescale + video.shift; return t >= start - 1e-6 && t <= end + 1e-6; }).length;
  await onMeta({ width: video.width, height: video.height, total: inRange });

  const canvas = video.rotation ? new OffscreenCanvas(video.width, video.height) : null;
  let failure: Error | null = null;
  const decoder = new VideoDecoder({
    output: frame => {
      const time = frame.timestamp / 1e6;
      try {
        if (!isCancelled() && time >= start - 1e-6 && time <= end + 1e-6) onFrame(upright(frame, video.rotation, canvas), time);
      } catch (e) {
        failure = e instanceof Error ? e : new Error(String(e));
      } finally {
        frame.close();
      }
    },
    error: e => { failure = e; },
  });
  decoder.configure(video.config);
  for (let i = window.first; i <= window.last && !isCancelled() && !failure; i++) {
    const s = video.samples[i];
    decoder.decode(new EncodedVideoChunk({
      type: s.is_sync ? 'key' : 'delta',
      timestamp: Math.round(((s.cts / video.timescale) + video.shift) * 1e6),
      duration: Math.round((s.duration / video.timescale) * 1e6),
      data: s.data!,
    }));
    // Backpressure: the per-frame work is slower than decoding, keep only a few frames in flight
    while (decoder.decodeQueueSize > 2 && !failure) await new Promise(r => decoder.addEventListener('dequeue', r, { once: true }));
  }
  if (!failure && !isCancelled()) await decoder.flush().catch((e: Error) => { failure = e; });
  if (decoder.state !== 'closed') decoder.close();
  if (failure) throw failure;
}
