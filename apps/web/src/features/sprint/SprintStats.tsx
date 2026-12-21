import { Alert, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { formatTime } from '../../lib/compute';
import { analyzeSprint, type SprintAnalysis } from '../../lib/sprint';
import { fitWarnings, forceVelocityProfile } from '../../lib/sprintModel';
import { FvChart, SpeedCurveChart } from './SprintCharts';
import { SprintSteps } from './SprintSteps';

const NUM = { fontVariantNumeric: 'tabular-nums' } as const;
const kmh = (ms: number) => ms * 3.6;

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Text size="sm" c="dimmed">{label}</Text>
      <Title order={3} style={NUM}>{value}</Title>
      {hint && <Text size="xs" c="dimmed">{hint}</Text>}
    </Paper>
  );
}

function SegmentsTable({ a }: { a: SprintAnalysis }) {
  const { t } = useTranslation();
  const m = t('unit.m');
  return (
    <Table striped style={NUM} fz="sm">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('stats.segment')}</Table.Th>
          <Table.Th>{t('stats.time')}</Table.Th>
          <Table.Th>{t('sprint.cumulative')}</Table.Th>
          <Table.Th>{t('stats.speed')}</Table.Th>
          <Table.Th>{t('sprint.kmh')}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {a.segments.map((s, i) => (
          <Table.Tr key={i} fw={i === a.bestIdx ? 700 : undefined}>
            <Table.Td>{s.from}–{s.to} {m}</Table.Td>
            <Table.Td>
              {s.time.toFixed(3)}
              {a.frameMs !== null && (
                <Text span size="xs" c="dimmed"> ±{((a.frameMs / 1000 / s.time) * 100).toFixed(1)}%</Text>
              )}
            </Table.Td>
            <Table.Td>{s.cumTime.toFixed(3)}</Table.Td>
            <Table.Td>{s.speed.toFixed(2)}</Table.Td>
            <Table.Td>{kmh(s.speed).toFixed(1)}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function ModelSection({ run, a }: { run: Run; a: SprintAnalysis }) {
  const { t } = useTranslation();
  const fit = a.fit;
  if (run.course?.startType === 'flying') return <Text size="sm" c="dimmed">{t('sprint.model.flying')}</Text>;
  if (!fit) return <Text size="sm" c="dimmed">{t('sprint.model.needsMarks')}</Text>;

  const warnings = fitWarnings(fit);
  const cal = run.calibration;
  const canFv = warnings.length === 0 && !!cal?.bodyMassKg && !!cal?.heightM;
  const fv = canFv
    ? forceVelocityProfile({ vmax: fit.vmax, tau: fit.tau, massKg: cal!.bodyMassKg!, heightM: cal!.heightM!, windMs: cal?.windMs })
    : null;

  return (
    <Stack gap="sm">
      <Title order={4}>{t('sprint.model.title')}</Title>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <Tile label="vmax" value={`${fit.vmax.toFixed(2)} ${t('stats.speed')}`} hint={`${kmh(fit.vmax).toFixed(1)} ${t('sprint.kmh')}`} />
        <Tile label="τ" value={`${fit.tau.toFixed(3)} ${t('unit.s')}`} />
        <Tile label={t('sprint.model.amax')} value={`${fit.amax.toFixed(2)} m/s²`} />
        <Tile label="R²" value={fit.r2.toFixed(4)} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">{t(a.fitFrom === 'first-move' ? 'sprint.model.fromFirstMove' : 'sprint.model.fromGun')}</Text>

      {warnings.length > 0 && (
        <Alert color="orange" title={t('sprint.fv.unreliable')}>
          {warnings.map(w => <Text key={w} size="sm">{t(`sprint.fv.warning.${w}`, { r2: fit.r2.toFixed(3), tau: fit.tau.toFixed(2) })}</Text>)}
        </Alert>
      )}
      {warnings.length === 0 && !fv && <Text size="sm" c="dimmed">{t('sprint.fv.needsAthlete')}</Text>}
      {fv && (
        <>
          <Title order={4}>{t('sprint.fv.title')}</Title>
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
            <Tile label="F0" value={`${fv.f0.toFixed(2)} N/kg`} />
            <Tile label="V0" value={`${fv.v0.toFixed(2)} ${t('stats.speed')}`} />
            <Tile label="Pmax" value={`${fv.pmax.toFixed(1)} W/kg`} />
            <Tile label={t('sprint.fv.sfv')} value={fv.sfv.toFixed(3)} />
            <Tile label="RFmax" value={`${fv.rfMax.toFixed(1)} %`} />
            <Tile label="DRF" value={`${fv.drf.toFixed(2)} %`} />
          </SimpleGrid>
          <FvChart profile={fv} />
        </>
      )}
    </Stack>
  );
}

export function SprintStats({ run }: { run: Run }) {
  const { t } = useTranslation();
  const a = analyzeSprint(run);
  if (a.segments.length === 0) return <Stack><Text c="dimmed">{t('sprint.noSegments')}</Text><SprintSteps run={run} /></Stack>;
  const best = a.segments[a.bestIdx!];

  return (
    <Stack>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <Tile label={t('stats.totalTime')} value={a.totalTime !== null ? formatTime(a.totalTime) : '—'} />
        <Tile label={t('sprint.bestSegment')} value={`${best.speed.toFixed(2)} ${t('stats.speed')}`}
          hint={`${best.from}–${best.to} ${t('unit.m')} · ${kmh(best.speed).toFixed(1)} ${t('sprint.kmh')}`} />
        <Tile label={t('sprint.speedDrop')} value={a.speedDrop !== null ? `${a.speedDrop.toFixed(1)} %` : '—'} />
        <Tile label={t('sprint.precision')} value={a.frameMs !== null ? `±${a.frameMs.toFixed(1)} ${t('unit.ms')}` : '—'}
          hint={t('sprint.precisionHint')} />
      </SimpleGrid>
      <SpeedCurveChart analysis={a} />
      <SegmentsTable a={a} />
      <ModelSection run={run} a={a} />
      <SprintSteps run={run} />
    </Stack>
  );
}
