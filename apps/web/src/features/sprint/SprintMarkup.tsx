import { ActionIcon, Button, Checkbox, Group, Loader, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { TrackRect } from '../../types';
import { framePoint } from '../annotate/VideoTools';
import type { ConeState } from './useConeTrack';
import type { PanState } from './usePanTrack';

export type SprintTool = 'cone' | 'rect';
type Pt = { x: number; y: number };

/** Default cone rectangle, m: 10 m along the lane, one lane (1.22 m) across. */
export const DEFAULT_RECT = { lengthM: 10, widthM: 1.22, startM: 0 };

interface LayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  tool: SprintTool | null;
  rectPts: Pt[];                 // frame px
  cone: (Pt & { predicted?: boolean }) | null; // normalized, at the current frame
  onTap: (p: Pt) => void;        // normalized
}

/** Cone taps over the video (viewBox = frame, like ToolLayer). */
export function SprintLayer({ videoRef, tool, rectPts, cone, onTap }: LayerProps) {
  const v = videoRef.current;
  const w = v?.videoWidth || 16, h = v?.videoHeight || 9;
  const r = Math.max(w, h) / 90;
  const clip = useId(); // mode D moves the rectangle partly out of the frame: keep it off the letterbox bars
  return (
    <svg
      data-no-gesture={tool ? true : undefined}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: tool ? 'auto' : 'none', cursor: tool ? 'crosshair' : undefined }}
      onPointerDown={e => {
        if (!tool) return;
        e.stopPropagation();
        const p = framePoint(e, w, h);
        if (p) onTap(p);
      }}
    >
      <clipPath id={clip}><rect width={w} height={h} /></clipPath>
      <g clipPath={`url(#${CSS.escape(clip)})`}>
      {rectPts.length > 1 && (
        <polygon points={rectPts.map(p => `${p.x},${p.y}`).join(' ')} fill={rectPts.length === 4 ? 'rgba(64,192,87,0.15)' : 'none'} stroke="#40c057" strokeWidth={r / 3} />
      )}
      {rectPts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={r} fill="#40c057" />
          <text x={p.x + r * 1.3} y={p.y - r * 1.3} fontSize={r * 2.5} fontWeight={700} fill="#40c057" stroke="#000" strokeWidth={r / 5} paintOrder="stroke">{i + 1}</text>
        </g>
      ))}
      </g>
      {cone && (
        <circle cx={cone.x * w} cy={cone.y * h} r={r * 2} fill="none" stroke="#fd7e14" strokeWidth={r / 2.5}
          strokeDasharray={cone.predicted ? `${r} ${r / 1.5}` : undefined} />
      )}
    </svg>
  );
}

interface PanelProps {
  tool: SprintTool | null;
  onTool: (t: SprintTool | null) => void;
  // mode B
  markOptions: { value: string; label: string }[];
  coneMark: string | null;
  onConeMark: (v: string | null) => void;
  coneState: ConeState;
  proposalLabel: string | null;
  onAccept: () => void;
  onSeekProposal: () => void;
  onCancelCone: () => void;
  hasPose: boolean;
  // mode C
  rect: Omit<TrackRect, 'img'>;
  rectCount: number;
  onRect: (r: Omit<TrackRect, 'img'>) => void;
  onClearRect: () => void;
  onMarksFromRect: (() => void) | null;
  // mode D
  panState: PanState;
  panReady: boolean;
  panFrames: number;
  onComputePan: (() => void) | null;
  onCancelPan: () => void;
}

export function SprintPanel(p: PanelProps) {
  const { t } = useTranslation();
  const m = ` ${t('unit.m')}`;
  const s = p.coneState;
  return (
    <Stack gap={4} mt={4}>
      <SegmentedControl size="xs" value={p.tool ?? ''} onChange={v => p.onTool(v === p.tool ? null : v as SprintTool)}
        data={[{ value: 'cone', label: t('sprintCal.coneTool') }, { value: 'rect', label: t('sprintCal.rectTool', { n: p.rectCount }) }]} />

      {p.tool === 'cone' && (
        <Stack gap={4}>
          <Select size="xs" data={p.markOptions} value={p.coneMark} onChange={p.onConeMark} allowDeselect={false}
            aria-label={t('sprintCal.coneMark')} />
          {!p.hasPose && <Text size="xs" c="orange">{t('sprintCal.needsPose')}</Text>}
          {s.status === 'idle' && <Text size="xs" c="dimmed">{t('sprintCal.coneHint')}</Text>}
          {s.status === 'tracking' && (
            <Group gap="xs"><Loader size="xs" /><Text size="xs">{t('sprintCal.tracking', { done: s.done, total: s.total || '…' })}</Text>
              <Button size="compact-xs" variant="subtle" onClick={p.onCancelCone}>{t('common.cancel')}</Button></Group>
          )}
          {s.status === 'error' && <Text size="xs" c="red">{t(`sprintCal.error.${s.reason}`)}</Text>}
          {s.status === 'done' && (s.proposal && p.proposalLabel ? (
            <Group gap="xs" wrap="wrap">
              <Text size="sm" fw={600}>{p.proposalLabel}</Text>
              <Button size="compact-sm" onClick={p.onAccept}>{t('sprintCal.accept')}</Button>
              <Button size="compact-sm" variant="default" onClick={p.onSeekProposal}>{t('sprintCal.show')}</Button>
            </Group>
          ) : <Text size="xs" c="orange">{t('sprintCal.noCrossing')}</Text>)}
        </Stack>
      )}

      {p.tool === 'rect' && (
        <Stack gap={4}>
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <Text size="xs" c="dimmed" style={{ flex: 1 }}>
              {p.rectCount < 4 ? t(`sprintCal.rectTap${p.rectCount + 1}`) : t('sprintCal.rectDone')}
              {p.rect.panning && p.rectCount < 4 && ` ${t('sprintCal.panOneFrame')}`}
            </Text>
            <ActionIcon variant="default" size={30} onClick={p.onClearRect} aria-label={t('tools.clear')}><IconTrash size={16} /></ActionIcon>
          </Group>
          <SimpleGrid cols={3} spacing="xs">
            <NumberInput size="xs" label={t('sprintCal.length')} suffix={m} min={1} max={200} decimalScale={2} value={p.rect.lengthM}
              onChange={v => typeof v === 'number' && v > 0 && p.onRect({ ...p.rect, lengthM: v })} />
            <NumberInput size="xs" label={t('sprintCal.width')} suffix={m} min={0.1} max={50} decimalScale={2} value={p.rect.widthM}
              onChange={v => typeof v === 'number' && v > 0 && p.onRect({ ...p.rect, widthM: v })} />
            <NumberInput size="xs" label={t('sprintCal.startAt')} suffix={m} min={0} max={1000} decimalScale={2} value={p.rect.startM}
              onChange={v => typeof v === 'number' && v >= 0 && p.onRect({ ...p.rect, startM: v })} />
          </SimpleGrid>
          <Checkbox size="xs" checked={!!p.rect.panning} onChange={e => p.onRect({ ...p.rect, panning: e.currentTarget.checked })}
            label={t('sprintCal.panning')} />
          {p.rect.panning && <PanControls p={p} />}
          {p.onMarksFromRect && (
            <Button size="compact-sm" variant="light" w="fit-content" onClick={p.onMarksFromRect}>{t('sprintCal.marksFromRect')}</Button>
          )}
        </Stack>
      )}
    </Stack>
  );
}

/** Mode D: measure the camera motion so the rectangle follows the pan (experimental). */
function PanControls({ p }: { p: PanelProps }) {
  const { t } = useTranslation();
  const s = p.panState;
  return (
    <Stack gap={4}>
      <Text size="xs" c="orange">{t('sprintCal.panExperimental')}</Text>
      {s.status === 'tracking' ? (
        <Group gap="xs"><Loader size="xs" /><Text size="xs">{t('sprintCal.panTracking', { done: s.done, total: s.total || '…' })}</Text>
          <Button size="compact-xs" variant="subtle" onClick={p.onCancelPan}>{t('common.cancel')}</Button></Group>
      ) : p.rectCount === 4 && (
        <Group gap="xs" wrap="wrap">
          <Button size="compact-sm" variant={p.panReady ? 'default' : 'light'} disabled={!p.onComputePan} onClick={() => p.onComputePan?.()}>
            {t(p.panReady ? 'sprintCal.panRecompute' : 'sprintCal.panCompute')}
          </Button>
          {!p.onComputePan && <Text size="xs" c="dimmed">{t('sprintCal.panNeedsPose')}</Text>}
        </Group>
      )}
      {s.status === 'error' && <Text size="xs" c="red">{t(`sprintCal.panError.${s.reason}`)}</Text>}
      {p.panReady && s.status !== 'tracking' && <Text size="xs" c="dimmed">{t('sprintCal.panDone', { n: p.panFrames })}</Text>}
    </Stack>
  );
}
