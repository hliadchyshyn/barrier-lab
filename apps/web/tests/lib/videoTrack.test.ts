import { describe, it, expect } from 'vitest';
import { decodeWindow, editListShift, rotationFromMatrix } from '../../src/lib/videoTrack';

const ONE = 65536;

describe('rotationFromMatrix', () => {
  it('reads identity and phone portrait matrices', () => {
    expect(rotationFromMatrix([ONE, 0, 0, 0, ONE, 0, 0, 0, 0x40000000])).toBe(0);
    expect(rotationFromMatrix([0, ONE, 0, -ONE, 0, 0, 0, 0, 0x40000000])).toBe(90);
    expect(rotationFromMatrix([-ONE, 0, 0, 0, -ONE, 0, 0, 0, 0x40000000])).toBe(180);
    expect(rotationFromMatrix([0, -ONE, 0, ONE, 0, 0, 0, 0, 0x40000000])).toBe(270);
  });
});

describe('editListShift', () => {
  it('is 0 without edits, skips media_time, adds an empty edit delay', () => {
    expect(editListShift(undefined, 600, 1000)).toBe(0);
    expect(editListShift([{ segment_duration: 5000, media_time: 1200 }], 600, 1000)).toBe(-2);
    expect(editListShift([{ segment_duration: 500, media_time: -1 }, { segment_duration: 5000, media_time: 0 }], 600, 1000)).toBe(0.5);
  });
});

describe('decodeWindow', () => {
  // 30 fps, keyframe every 10 frames, timescale 30 → cts = frame number
  const samples = Array.from({ length: 60 }, (_, i) => ({ cts: i, is_sync: i % 10 === 0 }));

  it('starts at the keyframe before the range and stops at its last frame', () => {
    expect(decodeWindow(samples, 30, 0, 25 / 30, 40 / 30)).toEqual({ first: 20, last: 40 });
    expect(decodeWindow(samples, 30, 0, 0, 5 / 30)).toEqual({ first: 0, last: 5 });
  });

  it('handles B-frame order: the last shown frame may be decoded before a later-shown one', () => {
    const bframes = [0, 2, 1, 4, 3].map((cts, i) => ({ cts, is_sync: i === 0 }));
    expect(decodeWindow(bframes, 30, 0, 0, 2 / 30)).toEqual({ first: 0, last: 2 });
  });

  it('returns null for a range outside the video', () => {
    expect(decodeWindow(samples, 30, 0, 5, 6)).toBeNull();
  });
});
