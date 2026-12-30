import { useEffect, useRef } from 'react';
import type { NormalizedLandmark } from './usePose';

export const SKELETON: [number, number][] = [
  [11, 12], [11, 13], [13, 15],
  [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27],
  [24, 26], [26, 28],
];

interface OverlayProps {
  allLandmarks: NormalizedLandmark[][] | null;
  selectedPoseIdx: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

function drawPose(
  ctx: CanvasRenderingContext2D,
  lm: NormalizedLandmark[],
  vw: number,
  vh: number,
  selected: boolean,
  label: string,
) {
  const alpha = selected ? 1 : 0.35;
  const boneColor  = selected ? `rgba(57,255,20,${alpha})`   : `rgba(180,180,180,${alpha})`;
  const dotColor   = selected ? `rgba(255,68,68,${alpha})`   : `rgba(200,200,200,${alpha})`;
  const labelBg    = selected ? 'rgba(57,255,20,0.9)'        : 'rgba(180,180,180,0.7)';
  const labelFg    = selected ? '#000'                        : '#333';

  const lw = Math.max(2, vw / 320);
  ctx.strokeStyle = boneColor;
  ctx.lineWidth = lw;
  for (const [a, b] of SKELETON) {
    if (!lm[a] || !lm[b]) continue;
    ctx.beginPath();
    ctx.moveTo(lm[a].x * vw, lm[a].y * vh);
    ctx.lineTo(lm[b].x * vw, lm[b].y * vh);
    ctx.stroke();
  }

  const r = Math.max(3, vw / 240);
  ctx.fillStyle = dotColor;
  for (const pt of lm) {
    ctx.beginPath();
    ctx.arc(pt.x * vw, pt.y * vh, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const nose = lm[0];
  if (nose) {
    const tx = nose.x * vw;
    const ty = nose.y * vh - r * 3;
    const fontSize = Math.max(11, vw / 80);
    ctx.font = `bold ${fontSize}px sans-serif`;
    const metrics = ctx.measureText(label);
    const pad = 3;
    ctx.fillStyle = labelBg;
    ctx.beginPath();
    ctx.roundRect(tx - metrics.width / 2 - pad, ty - fontSize - pad, metrics.width + pad * 2, fontSize + pad * 2, 3);
    ctx.fill();
    ctx.fillStyle = labelFg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, tx, ty);
  }
}

export function PoseCanvas({ allLandmarks, selectedPoseIdx, videoRef }: OverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const vw = video.videoWidth  || video.clientWidth  || 640;
    const vh = video.videoHeight || video.clientHeight || 360;
    canvas.width  = vw;
    canvas.height = vh;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, vw, vh);

    if (!allLandmarks) return;

    allLandmarks.forEach((lm, i) => {
      if (i !== selectedPoseIdx) drawPose(ctx, lm, vw, vh, false, `${i + 1}`);
    });
    if (allLandmarks[selectedPoseIdx]) {
      drawPose(ctx, allLandmarks[selectedPoseIdx], vw, vh, true, `${selectedPoseIdx + 1}`);
    }
  }, [allLandmarks, selectedPoseIdx, videoRef]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        objectFit: 'contain', // same letterboxing as the video under it
      }}
    />
  );
}

interface PickLayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  label: string;
  onPick: (point: { x: number; y: number }) => void; // normalized frame coordinates
}

/** Transparent tap target over the video for choosing an athlete. */
export function PickLayer({ videoRef, label, onPick }: PickLayerProps) {
  return (
    <button
      type="button"
      aria-label={label}
      style={{ position: 'absolute', inset: 0, background: 'transparent', border: 0, padding: 0, cursor: 'crosshair' }}
      onClick={e => {
        const v = videoRef.current;
        if (!v?.videoWidth) return;
        const r = v.getBoundingClientRect(); // includes the zoom transform
        // object-fit: contain letterboxes the frame inside the element
        const scale = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
        const w = v.videoWidth * scale, h = v.videoHeight * scale;
        onPick({ x: (e.clientX - r.left - (r.width - w) / 2) / w, y: (e.clientY - r.top - (r.height - h) / 2) / h });
      }}
    />
  );
}
