import { Group, Paper, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import type { SprintAnalysis } from '../../lib/sprint';
import { phaseSummary, sprintPhases, type SprintPhase, type SprintPhaseId } from '../../lib/sprintPhases';
import { PhaseBar } from '../annotate/PhaseTimeline';
import { InfoTitle } from '../stats/MetricList';
import { useSprintStepRows } from './SprintSteps';

const COLOR: Record<SprintPhaseId, string> = {
  reaction: '#868e96', initial: '#fab005', transition: '#339af0', maxVelocity: '#12b886', deceleration: '#fa5252',
};
const IDS = Object.keys(COLOR) as SprintPhaseId[];
const NUM = { fontVariantNumeric: 'tabular-nums' } as const;

/** Phase strip for the markup screen, from the splits marked so far. */
export function SprintPhaseBar({ run, analysis, duration, currentTime, onSeek }: {
  run: Pick<Run, 'events' | 'course' | 'calibration'>; analysis: SprintAnalysis;
  duration: number; currentTime: number; onSeek: (t: number) => void;
}) {
  const { t } = useTranslation();
  const phases = sprintPhases(run, analysis);
  if (!phases.length) return null;
  return (
    <PhaseBar duration={duration} currentTime={currentTime} onSeek={onSeek}
      legend={IDS.filter(id => phases.some(p => p.id === id)).map(id => ({ label: t(`sprint.phase.${id}`), color: COLOR[id] }))}
      segments={phases.map(p => ({
        start: p.from, end: p.to, color: COLOR[p.id], bg: `${COLOR[p.id]}33`,
        label: `${t(`sprint.phase.${p.id}`)} ${p.fromM}–${p.toM} ${t('unit.m')}`,
      }))} />
  );
}

/** Results by phase: time and speed from the splits, steps and trunk lean once contacts and pose exist. */
export function SprintPhases({ run, analysis }: { run: Run; analysis: SprintAnalysis }) {
  const { t } = useTranslation();
  const { rows, pose } = useSprintStepRows(run);
  const phases = sprintPhases(run, analysis);
  if (!phases.length) return null;
  const poseIn = pose ? { frames: pose.frames, size: pose.size, fps: pose.fps || 30 } : null;
  const initial = phases.find(p => p.id === 'initial');
  const stepsTo10 = initial && rows.length ? phaseSummary(initial, rows, null).steps : 0;

  return (
    <Stack gap="xs">
      <InfoTitle info={t('sprint.phase.info')}>{t('sprint.phase.title')}</InfoTitle>
      {phases.map(p => <PhaseCard key={p.id} phase={p} summary={phaseSummary(p, rows, poseIn)} stepsTo10={p.id === 'initial' ? stepsTo10 : 0} />)}
      {!phases.some(p => p.id === 'maxVelocity') && <Text size="xs" c="dimmed">{t('sprint.phase.noMax')}</Text>}
      {phases.some(p => p.approx) && <Text size="xs" c="dimmed">{t('sprint.phase.approx')}</Text>}
    </Stack>
  );
}

function PhaseCard({ phase: p, summary: s, stepsTo10 }: { phase: SprintPhase; summary: ReturnType<typeof phaseSummary>; stepsTo10: number }) {
  const { t } = useTranslation();
  const m = t('unit.m'), sec = t('unit.s');
  const head = [
    p.id === 'reaction' ? null : `${p.fromM}–${p.toM} ${m}`,
    `${p.time.toFixed(p.id === 'reaction' ? 3 : 2)} ${sec}`,
    p.speed !== null ? `${p.speed.toFixed(2)} ${t('stats.speed')}` : null,
  ].filter(Boolean).join(' · ');
  const detail = [
    s.steps ? t('sprint.phase.steps', { count: s.steps }) : null,
    s.length !== undefined ? `${s.length.toFixed(2)} ${m}` : null,
    s.frequency !== undefined ? `${s.frequency.toFixed(2)} ${t('steps.perS')}` : null,
    s.contact !== undefined ? `${t('sprint.phase.contact')} ${s.contact.toFixed(3)} ${sec}` : null,
    s.flight !== undefined ? `${t('sprint.phase.flight')} ${s.flight.toFixed(3)} ${sec}` : null,
    s.trunk !== undefined ? `${t('sprint.phase.trunk')} ${Math.round(s.trunk)}°` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Paper withBorder p="xs" radius="md" style={{ borderLeft: `4px solid ${COLOR[p.id]}` }}>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Text size="sm" fw={600}>{t(`sprint.phase.${p.id}`)}</Text>
        <Text size="sm" ta="right" style={NUM}>{head}</Text>
      </Group>
      <Text size="xs" c="dimmed">{t(`sprint.phase.desc.${p.id}`)}</Text>
      {detail && <Text size="xs" mt={2} style={NUM}>{detail}</Text>}
      {stepsTo10 > 0 && <Text size="xs" mt={2}>{t('sprint.phase.stepsTo10', { count: stepsTo10 })}</Text>}
    </Paper>
  );
}
