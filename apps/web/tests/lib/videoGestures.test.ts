import { describe, it, expect } from 'vitest';
import { clampZoom, MAX_ZOOM, NO_ZOOM, swipeFrames } from '../../src/features/annotate/useVideoGestures';

describe('video gestures', () => {
  it('a swipe steps whole frames in its direction', () => {
    expect(swipeFrames(11)).toBe(0);
    expect(swipeFrames(25)).toBe(2);
    expect(swipeFrames(-25)).toBe(-2);
  });

  it('zoom stays within 1..MAX and the picture keeps covering the box', () => {
    expect(clampZoom({ scale: 0.5, x: 30, y: 30 }, 400, 200)).toEqual(NO_ZOOM);
    expect(clampZoom({ scale: 10, x: 0, y: 0 }, 400, 200).scale).toBe(MAX_ZOOM);
    // 2× of 400×200: at most 200 px sideways and 100 px up/down
    expect(clampZoom({ scale: 2, x: 999, y: -999 }, 400, 200)).toEqual({ scale: 2, x: 200, y: -100 });
  });
});
