import { useState } from 'react';
import type { Landmark } from '../../lib/poseMath';
import { SKELETON } from './PoseOverlay';

// Points the angles and contacts use: nose, arms, hips, legs and feet
const EDITABLE = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const FEET: [number, number][] = [[27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32]];
const LEFT = new Set([11, 13, 15, 23, 25, 27, 29, 31]);

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  landmarks: Landmark[];
  onMove: (landmark: number, point: { x: number; y: number }) => void;
}

/** The athlete's points as draggable handles over the paused frame; viewBox = frame size, so it letterboxes like the video. */
export function PoseEditLayer({ videoRef, landmarks, onMove }: Props) {
  const v = videoRef.current;
  const w = v?.videoWidth || 16, h = v?.videoHeight || 9;
  const [drag, setDrag] = useState<{ idx: number; x: number; y: number } | null>(null);
  const at = (i: number) => (drag?.idx === i ? drag : landmarks[i]);
  const stroke = Math.max(1.5, w / 500);
  const r = Math.max(5, w / 110);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', touchAction: 'none' }}>
      {[...SKELETON, ...FEET].map(([a, b]) => landmarks[a] && landmarks[b] && (
        <line key={`${a}-${b}`} x1={at(a).x * w} y1={at(a).y * h} x2={at(b).x * w} y2={at(b).y * h} stroke="rgba(57,255,20,0.8)" strokeWidth={stroke} />
      ))}
      {EDITABLE.filter(i => landmarks[i]).map(i => {
        const p = at(i);
        return (
          <circle key={i} data-no-gesture cx={p.x * w} cy={p.y * h} r={drag?.idx === i ? r * 1.4 : r}
            fill={LEFT.has(i) ? '#339af0' : i === 0 ? '#fab005' : '#ff6b6b'} stroke="#fff" strokeWidth={stroke}
            style={{ pointerEvents: 'auto', cursor: 'grab', touchAction: 'none' }}
            onPointerDown={e => {
              e.stopPropagation();
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              setDrag({ idx: i, x: p.x, y: p.y });
            }}
            onPointerMove={e => {
              if (drag?.idx !== i) return;
              const ctm = e.currentTarget.ownerSVGElement?.getScreenCTM(); // includes the zoom transform
              if (!ctm) return;
              const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
              setDrag({ idx: i, x: Math.min(1, Math.max(0, q.x / w)), y: Math.min(1, Math.max(0, q.y / h)) });
            }}
            onPointerUp={() => {
              if (drag?.idx === i && (drag.x !== landmarks[i].x || drag.y !== landmarks[i].y)) onMove(i, { x: drag.x, y: drag.y });
              setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
          />
        );
      })}
    </svg>
  );
}
