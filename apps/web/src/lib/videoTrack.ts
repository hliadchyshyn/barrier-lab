/** Pure helpers for decoding an MP4 video track frame by frame (WebCodecs + mp4box). */

/** Clockwise display rotation (0/90/180/270) from an MP4 track matrix (16.16 fixed point). */
export function rotationFromMatrix(matrix: ArrayLike<number>): 0 | 90 | 180 | 270 {
  const a = matrix[0], b = matrix[1];
  const deg = ((Math.round(Math.atan2(b, a) * 180 / Math.PI / 90) * 90) % 360 + 360) % 360;
  return deg as 0 | 90 | 180 | 270;
}

export interface EditEntry { segment_duration: number; media_time: number }

/**
 * Seconds to add to cts/timescale to get the time a <video> element shows (it honours edit lists):
 * an empty edit delays the start, the first real edit skips media_time of the media.
 */
export function editListShift(edits: EditEntry[] | undefined, timescale: number, movieTimescale: number): number {
  if (!edits?.length) return 0;
  let shift = 0;
  for (const e of edits) {
    if (e.media_time === -1) { shift += e.segment_duration / movieTimescale; continue; }
    return shift - e.media_time / timescale;
  }
  return shift;
}

export interface SampleTiming { cts: number; is_sync: boolean }

/**
 * Samples (in decode order) to feed the decoder so every frame shown in [start, end] comes out:
 * from the last keyframe at or before `start` to the last sample shown at or before `end`.
 * Returns null when no frame falls in the range.
 */
export function decodeWindow(samples: SampleTiming[], timescale: number, shift: number, start: number, end: number): { first: number; last: number } | null {
  const t = (s: SampleTiming) => s.cts / timescale + shift;
  let last = -1;
  samples.forEach((s, i) => { if (t(s) <= end + 1e-6) last = i; });
  if (last < 0 || !samples.some(s => t(s) >= start - 1e-6 && t(s) <= end + 1e-6)) return null;
  let first = 0;
  samples.forEach((s, i) => { if (s.is_sync && t(s) <= start + 1e-6 && i <= last) first = i; });
  return { first, last };
}
