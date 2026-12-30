import { useRef, useCallback } from 'react';
import { Text, Group, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { FrameAnalysis, HurdlePhase } from './usePose';

interface PhaseSegment {
  phase: HurdlePhase;
  startTime: number;
  endTime: number;
}

function buildSegments(frames: FrameAnalysis[], duration: number): PhaseSegment[] {
  if (frames.length === 0) return [];
  const segments: PhaseSegment[] = [];
  let current: PhaseSegment = {
    phase: frames[0].phase,
    startTime: 0,
    endTime: frames[0].time,
  };
  for (const frame of frames) {
    if (frame.phase !== current.phase) {
      current.endTime = frame.time;
      segments.push(current);
      current = { phase: frame.phase, startTime: frame.time, endTime: frame.time };
    } else {
      current.endTime = frame.time;
    }
  }
  current.endTime = duration;
  segments.push(current);
  return segments;
}

const PHASE_COLOR: Record<HurdlePhase, string> = {
  running:   '#6c757d',
  approach:  '#339af0',
  clearance: '#fd7e14',
  descent:   '#20c997',
};

const PHASE_BG: Record<HurdlePhase, string> = {
  running:   'rgba(108,117,125,0.15)',
  approach:  'rgba(51,154,240,0.15)',
  clearance: 'rgba(253,126,20,0.15)',
  descent:   'rgba(32,201,151,0.15)',
};

interface Props {
  frames: FrameAnalysis[];
  duration: number;
  currentTime: number;
  onSeek: (t: number) => void;
}

export function PhaseTimeline({ frames, duration, currentTime, onSeek }: Props) {
  const { t } = useTranslation();
  if (frames.length === 0) return null;
  const phases: HurdlePhase[] = ['running', 'approach', 'clearance', 'descent'];
  return (
    <PhaseBar duration={duration} currentTime={currentTime} onSeek={onSeek}
      legend={phases.map(p => ({ label: t(`pose.phase.${p}`), color: PHASE_COLOR[p] }))}
      segments={buildSegments(frames, duration).map(seg => ({
        start: seg.startTime, end: seg.endTime, color: PHASE_COLOR[seg.phase], bg: PHASE_BG[seg.phase],
        label: `${t(`pose.phase.${seg.phase}`)} ${seg.startTime.toFixed(1)}–${seg.endTime.toFixed(1)} ${t('unit.s')}`,
      }))} />
  );
}

export interface BarSegment { start: number; end: number; color: string; bg: string; label: string }

/** A tap-to-seek strip of coloured phases over the video duration, with a legend and the playhead. */
export function PhaseBar({ legend, segments, duration, currentTime, onSeek }: {
  legend: { label: string; color: string }[]; segments: BarSegment[];
  duration: number; currentTime: number; onSeek: (t: number) => void;
}) {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement>(null);
  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, ((e.clientX - rect.left) / rect.width) * duration)));
  }, [duration, onSeek]);
  if (!duration) return null;
  const pct = (x: number) => (x / duration) * 100;
  // Arrow keys seek by a tenth of a second, Shift+arrow by a second, Home/End to the ends
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 0.1;
    const to = e.key === 'ArrowLeft' ? currentTime - step : e.key === 'ArrowRight' ? currentTime + step
      : e.key === 'Home' ? 0 : e.key === 'End' ? duration : null;
    if (to === null) return;
    e.preventDefault();
    onSeek(Math.max(0, Math.min(duration, to)));
  };

  return (
    <div>
      <Group gap="xs" mb={4} align="center">
        <Text size="xs" c="dimmed">{t('pose.phase.label')}:</Text>
        {legend.map(l => (
          <Group key={l.label} gap={4} align="center" wrap="nowrap">
            <div style={{ width: 10, height: 10, borderRadius: 2, background: l.color }} />
            <Text size="xs" c="dimmed">{l.label}</Text>
          </Group>
        ))}
      </Group>
      <div ref={barRef} onClick={handleClick} onKeyDown={onKey} tabIndex={0} role="slider"
        aria-label={t('pose.phase.seek')} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={currentTime}
        aria-valuetext={`${currentTime.toFixed(1)} ${t('unit.s')}`}
        style={{ position: 'relative', height: 22, borderRadius: 4, overflow: 'hidden', cursor: 'pointer', background: 'var(--mantine-color-gray-light)' }}>
        {segments.map((seg, i) => (
          <Tooltip key={i} label={seg.label} position="top" withArrow>
            <div style={{
              position: 'absolute', left: `${pct(seg.start)}%`, width: `${pct(seg.end - seg.start)}%`, height: '100%',
              background: seg.bg, borderLeft: `2px solid ${seg.color}`, boxSizing: 'border-box',
            }} />
          </Tooltip>
        ))}
        <div style={{
          position: 'absolute', left: `${pct(currentTime)}%`, top: 0, bottom: 0, width: 2,
          background: 'var(--mantine-color-text)', opacity: 0.8, pointerEvents: 'none',
        }} />
      </div>
    </div>
  );
}
