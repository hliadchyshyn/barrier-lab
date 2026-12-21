import { ActionIcon, Button, Group, SegmentedControl, Text, Tooltip } from '@mantine/core';
import { IconAngle, IconClock, IconLine, IconRuler2, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { angle3 } from '../../lib/poseMath';

export type Tool = 'vline' | 'angle' | 'ruler' | 'stopwatch';
type Pt = { x: number; y: number }; // normalized frame coordinates

export interface Drawings {
  vlines: number[];
  angle: Pt[];
  ruler: Pt[];
  stopwatchFrom: number | null; // video time
}

export const EMPTY_DRAWINGS: Drawings = { vlines: [], angle: [], ruler: [], stopwatchFrom: null };

/** Adds a tapped point to the active tool; a full protractor (3) or ruler (2) starts over. */
export function addPoint(d: Drawings, tool: Tool, p: Pt): Drawings {
  if (tool === 'vline') return { ...d, vlines: [...d.vlines, p.x] };
  if (tool === 'angle') return { ...d, angle: d.angle.length >= 3 ? [p] : [...d.angle, p] };
  if (tool === 'ruler') return { ...d, ruler: d.ruler.length >= 2 ? [p] : [...d.ruler, p] };
  return d;
}

/** Tapped point in normalized frame coordinates, or null on the letterbox bars. */
export function framePoint(e: React.PointerEvent<SVGSVGElement>, w: number, h: number): Pt | null {
  const ctm = e.currentTarget.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  if (pt.x < 0 || pt.y < 0 || pt.x > w || pt.y > h) return null;
  return { x: pt.x / w, y: pt.y / h };
}

interface LayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  tool: Tool | null;
  drawings: Drawings;
  onTap: (p: Pt) => void;
}

/** Drawn over the video; viewBox = frame size so it letterboxes exactly like the video (object-fit: contain). */
export function ToolLayer({ videoRef, tool, drawings, onTap }: LayerProps) {
  const { t } = useTranslation();
  const v = videoRef.current;
  const w = v?.videoWidth || 16, h = v?.videoHeight || 9;
  const size = { width: w, height: h };
  const stroke = Math.max(2, w / 400);
  const font = Math.max(14, w / 45);
  const interactive = tool !== null && tool !== 'stopwatch';
  const { angle: a, ruler: r } = drawings;
  const label = (x: number, y: number, text: string) => (
    <text x={x * w + font / 2} y={y * h - font / 2} fill="#ffd43b" stroke="#000" strokeWidth={stroke / 2} paintOrder="stroke" fontSize={font} fontWeight={700}>{text}</text>
  );
  return (
    <svg
      data-no-gesture={interactive || undefined}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: interactive ? 'auto' : 'none', cursor: interactive ? 'crosshair' : undefined }}
      onPointerDown={e => {
        if (!interactive) return;
        e.stopPropagation();
        const p = framePoint(e, w, h);
        if (p) onTap(p);
      }}
    >
      {drawings.vlines.map((x, i) => <line key={i} x1={x * w} x2={x * w} y1={0} y2={h} stroke="#ffd43b" strokeWidth={stroke} strokeDasharray={`${stroke * 4} ${stroke * 2}`} />)}
      {a.length > 1 && <polyline points={a.map(p => `${p.x * w},${p.y * h}`).join(' ')} fill="none" stroke="#ffd43b" strokeWidth={stroke} />}
      {a.length === 3 && label(a[1].x, a[1].y, `${angle3(a[0], a[1], a[2], size).toFixed(1)}°`)}
      {r.length === 2 && <line x1={r[0].x * w} y1={r[0].y * h} x2={r[1].x * w} y2={r[1].y * h} stroke="#ffd43b" strokeWidth={stroke} />}
      {r.length === 2 && label((r[0].x + r[1].x) / 2, (r[0].y + r[1].y) / 2,
        t('tools.rulerPx', { px: Math.round(Math.hypot((r[1].x - r[0].x) * w, (r[1].y - r[0].y) * h)) }))}
      {[...a, ...r].map((p, i) => <circle key={i} cx={p.x * w} cy={p.y * h} r={stroke * 2.5} fill="#ffd43b" />)}
    </svg>
  );
}

interface BarProps {
  tool: Tool | null;
  onTool: (t: Tool) => void;
  drawings: Drawings;
  onClear: () => void;
  onStopwatchStart: () => void;
  currentTime: number;
  fps: number;
  timeScale: number; // real seconds per video second (slow motion)
}

export function ToolBar({ tool, onTool, drawings, onClear, onStopwatchStart, currentTime, fps, timeScale }: BarProps) {
  const { t } = useTranslation();
  const icon = (key: Tool, Icon: typeof IconLine) => ({
    value: key,
    label: <Tooltip label={t(`tools.${key}`)}><Icon size={18} aria-label={t(`tools.${key}`)} /></Tooltip>,
  });
  const from = drawings.stopwatchFrom;
  const frames = from === null ? 0 : Math.round((currentTime - from) * fps);
  return (
    <Group gap="xs" wrap="wrap" mt={4}>
      <SegmentedControl size="xs" value={tool ?? ''} onChange={v => onTool(v as Tool)}
        data={[icon('vline', IconLine), icon('angle', IconAngle), icon('ruler', IconRuler2), icon('stopwatch', IconClock)]} />
      <ActionIcon variant="default" size={30} onClick={onClear} aria-label={t('tools.clear')}><IconTrash size={16} /></ActionIcon>
      {tool === 'stopwatch' && (
        <Group gap={6} wrap="nowrap">
          <Button size="compact-sm" variant="default" onClick={onStopwatchStart}>{t('tools.stopwatchStart')}</Button>
          {from !== null && (
            <Text size="sm" fw={600}>{t('tools.stopwatchValue', { s: ((currentTime - from) * timeScale).toFixed(3), frames })}</Text>
          )}
        </Group>
      )}
      {tool && tool !== 'stopwatch' && <Text size="xs" c="dimmed">{t(`tools.${tool}Hint`)}</Text>}
    </Group>
  );
}
