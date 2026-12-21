import { useCallback, useEffect, useRef, useState } from 'react';

export interface Zoom { scale: number; x: number; y: number }

export const NO_ZOOM: Zoom = { scale: 1, x: 0, y: 0 };
export const MAX_ZOOM = 5;
export const PX_PER_FRAME = 12;  // horizontal swipe distance for one frame step
const TAP_SLOP_PX = 10;
const DOUBLE_TAP_MS = 300;

/** Keeps the zoomed picture covering its box: no empty edges while panning. */
export function clampZoom(z: Zoom, width: number, height: number): Zoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, z.scale));
  if (scale < 1.02) return NO_ZOOM;
  const mx = ((scale - 1) * width) / 2;
  const my = ((scale - 1) * height) / 2;
  return { scale, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
}

/** Whole frames for a swipe of dx px (right = forward); the remainder carries to the next move. */
export function swipeFrames(dx: number, pxPerFrame = PX_PER_FRAME): number {
  return Math.trunc(dx / pxPerFrame);
}

type Pt = { x: number; y: number };
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * One finger: horizontal swipe steps frames, double tap toggles play.
 * Two fingers: pinch to zoom and drag to pan (to see the foot at contact).
 */
export function useVideoGestures(onStep: (frames: number) => void, onTogglePlay: () => void) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<Zoom>(NO_ZOOM);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const cb = useRef({ onStep, onTogglePlay });
  cb.current = { onStep, onTogglePlay };

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const pts = new Map<number, Pt>();
    let swipe: { x0: number; y0: number; used: number; moved: boolean; t0: number } | null = null;
    let pinch: { d0: number; m0: Pt; z0: Zoom } | null = null;
    let lastTap = 0;

    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest('button, [data-no-gesture]')) return; // controls and drawing tools over the video
      box.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        swipe = { x0: e.clientX, y0: e.clientY, used: 0, moved: false, t0: e.timeStamp };
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        swipe = null;
        pinch = { d0: dist(a, b) || 1, m0: mid(a, b), z0: zoomRef.current };
      }
    };

    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const m = mid(a, b);
        const { z0, d0, m0 } = pinch;
        setZoom(clampZoom({ scale: z0.scale * (dist(a, b) / d0), x: z0.x + m.x - m0.x, y: z0.y + m.y - m0.y },
          box.clientWidth, box.clientHeight));
      } else if (swipe) {
        const dx = e.clientX - swipe.x0;
        if (Math.abs(dx) > TAP_SLOP_PX || Math.abs(e.clientY - swipe.y0) > TAP_SLOP_PX) swipe.moved = true;
        const frames = swipeFrames(dx);
        if (frames !== swipe.used) {
          cb.current.onStep(frames - swipe.used);
          swipe.used = frames;
        }
      }
    };

    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (swipe && !swipe.moved && pts.size === 0) {
        if (e.timeStamp - lastTap < DOUBLE_TAP_MS) {
          cb.current.onTogglePlay();
          lastTap = 0;
        } else {
          lastTap = e.timeStamp;
        }
      }
      if (pts.size === 0) swipe = null;
    };

    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    return () => {
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
    };
  }, []);

  const resetZoom = useCallback(() => setZoom(NO_ZOOM), []);
  return { boxRef, zoom, resetZoom };
}
