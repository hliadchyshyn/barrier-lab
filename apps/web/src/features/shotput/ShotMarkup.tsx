import { useState } from 'react';
import { ActionIcon, Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { Calibration } from '../../types';
import { addShotTap, circleScale, fitRelease } from '../../lib/shotput';
import { framePoint } from '../annotate/VideoTools';

export type ShotMode = 'circle' | 'shot';
export type ShotCal = Pick<Calibration, 'circle' | 'shotTrack'>;
type Pt = { x: number; y: number }; // frame px

interface LayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  mode: ShotMode | null;
  cal: ShotCal;
  pending: Pt | null; // first circle tap
  currentTime: number;
  onTap: (p: Pt) => void;
}

/** Circle edges and shot taps over the video, in frame pixels (viewBox = frame, like ToolLayer). */
export function ShotLayer({ videoRef, mode, cal, pending, currentTime, onTap }: LayerProps) {
  const v = videoRef.current;
  const w = v?.videoWidth || 16, h = v?.videoHeight || 9;
  const r = Math.max(w, h) / 90; // ~4 screen px on a phone
  const c = cal.circle;
  return (
    <svg
      data-no-gesture={mode ? true : undefined}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: mode ? 'auto' : 'none', cursor: mode ? 'crosshair' : undefined }}
      onPointerDown={e => {
        if (!mode) return;
        e.stopPropagation();
        const p = framePoint(e, w, h);
        if (p) onTap({ x: p.x * w, y: p.y * h });
      }}
    >
      {c && <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2} stroke="#40c057" strokeWidth={r / 3} />}
      {c && [[c.x1, c.y1], [c.x2, c.y2]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} fill="#40c057" />)}
      {pending && <circle cx={pending.x} cy={pending.y} r={r} fill="#40c057" />}
      {(cal.shotTrack ?? []).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={r * 1.5} fill="none" stroke={Math.abs(p.t - currentTime) < 1e-3 ? '#ffd43b' : '#fa5252'} strokeWidth={r / 3} />
      ))}
    </svg>
  );
}

interface PanelProps {
  mode: ShotMode | null;
  onMode: (m: ShotMode | null) => void;
  cal: ShotCal;
  onClear: (what: ShotMode) => void;
  timeScale: number;
  releaseTime?: number;
}

export function ShotPanel({ mode, onMode, cal, onClear, timeScale, releaseTime }: PanelProps) {
  const { t } = useTranslation();
  const scale = circleScale(cal.circle);
  const fit = fitRelease(cal, timeScale, releaseTime);
  const n = cal.shotTrack?.length ?? 0;
  return (
    <Stack gap={4} mt={4}>
      <Group gap="xs" wrap="nowrap">
        <SegmentedControl size="xs" value={mode ?? ''} onChange={v => onMode(v === mode ? null : v as ShotMode)}
          data={[{ value: 'circle', label: t('shot.tapCircle') }, { value: 'shot', label: t('shot.tapShot', { n }) }]} />
        {mode && (
          <ActionIcon variant="default" size={30} onClick={() => onClear(mode)} aria-label={t('tools.clear')}><IconTrash size={16} /></ActionIcon>
        )}
      </Group>
      {mode && <Text size="xs" c="dimmed">{t(mode === 'circle' ? 'shot.tapCircleHint' : 'shot.tapShotHint')}</Text>}
      <Text size="xs">
        {scale ? t('shot.scaleValue', { mm: (scale * 1000).toFixed(1) }) : t('shot.needCircle')}
        {fit && ` · ${t('shot.releaseLive', { v0: fit.v0.toFixed(2), a: fit.angleDeg.toFixed(1), h: fit.heightM.toFixed(2), d: fit.distanceM.toFixed(2) })}`}
      </Text>
    </Stack>
  );
}

/** Tap state for the annotate page: the circle needs two taps, a shot tap is one point at the current frame. */
export function useShotTaps(cal: ShotCal, setCal: (f: (c: ShotCal) => ShotCal) => void, fps: number) {
  const [mode, setMode] = useState<ShotMode | null>(null);
  const [pending, setPending] = useState<Pt | null>(null);
  const tap = (p: Pt, time: number) => {
    if (mode === 'circle') {
      if (!pending) return setPending(p);
      setCal(c => ({ ...c, circle: { x1: pending.x, y1: pending.y, x2: p.x, y2: p.y } }));
      setPending(null);
    } else if (mode === 'shot') {
      setCal(c => ({ ...c, shotTrack: addShotTap(c.shotTrack ?? [], { t: time, ...p }, fps) }));
    }
  };
  const clear = (what: ShotMode) => {
    setPending(null);
    setCal(c => (what === 'circle' ? { ...c, circle: undefined } : { ...c, shotTrack: undefined }));
  };
  return { mode, setMode: (m: ShotMode | null) => { setMode(m); setPending(null); }, pending, tap, clear, cal };
}
