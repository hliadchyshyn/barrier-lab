import { Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import type { SprintAnalysis } from '../../lib/sprint';
import { phaseSummary, sprintPhases, type SprintPhase, type SprintPhaseId } from '../../lib/sprintPhases';
import { PhaseBar } from '../annotate/PhaseTimeline';
import { InfoTitle, Stat } from '../stats/MetricList';
import { useSprintStepRows } from './SprintSteps';

const COLOR: Record<SprintPhaseId, string> = {
  reaction: '#868e96', initial: '#fab005', transition: '#339af0', maxVelocity: '#12b886', deceleration: '#fa5252',
};
const IDS = Object.keys(COLOR) as SprintPhaseId[];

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
  const range = p.id === 'reaction' ? '' : `, ${p.fromM}–${p.toM} ${m}`;
  const stats: [string, string | false | undefined][] = [
    [t('sprint.phase.time'), `${p.time.toFixed(p.id === 'reaction' ? 3 : 2)} ${sec}`],
    [t('stats.speedSeries'), p.speed !== null && `${p.speed.toFixed(2)} ${t('stats.speed')}`],
    [t('steps.title'), !!s.steps && String(s.steps)],
    [t('sprint.phase.stepsTo10'), stepsTo10 > 0 && stepsTo10 !== s.steps && String(stepsTo10)],
    [t('steps.m.length'), s.length !== undefined && `${s.length.toFixed(2)} ${m}`],
    [t('steps.m.frequency'), s.frequency !== undefined && `${s.frequency.toFixed(2)} ${t('steps.perS')}`],
    [t('steps.m.contact'), s.contact !== undefined && `${s.contact.toFixed(3)} ${sec}`],
    [t('steps.m.flight'), s.flight !== undefined && `${s.flight.toFixed(3)} ${sec}`],
    [t('pose.s.trunk'), s.trunk !== undefined && `${Math.round(s.trunk)}°`],
  ];

  return (
    <Paper withBorder p="xs" radius="md">
      <InfoTitle order={5} info={t(`sprint.phase.desc.${p.id}`)}>{t(`sprint.phase.${p.id}`)}{range}</InfoTitle>
      <SimpleGrid cols={{ base: 2, xs: 4 }} spacing="xs" verticalSpacing={4}>
        {stats.map(([label, value]) => value && <Stat key={label} size="sm" label={label} value={value} />)}
      </SimpleGrid>
    </Paper>
  );
}
