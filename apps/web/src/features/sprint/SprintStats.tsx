import { Alert, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { formatTime } from '../../lib/compute';
import { analyzeSprint, type SprintAnalysis } from '../../lib/sprint';
import {
  athleteInRange, fitWarnings, forceVelocityProfile, FV_RANGES, modelVelocity, outOfRange, profileWarnings,
  type FvProfile,
} from '../../lib/sprintModel';
import { FvChart, SpeedCurveChart } from './SprintCharts';
import { SprintSteps } from './SprintSteps';
import { SprintPhases } from './SprintPhases';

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

  const warnings = fitWarnings(fit, a.fitPoints);
  const cal = run.calibration;
  const hasAthlete = !!cal?.bodyMassKg && !!cal?.heightM;
  const athleteOk = athleteInRange(cal?.bodyMassKg, cal?.heightM);
  const last = a.fitPoints.reduce((p, q) => (q.t > p.t ? q : p), a.fitPoints[0]);
  const fv = warnings.length === 0 && athleteOk
    ? forceVelocityProfile({
      vmax: fit.vmax, tau: fit.tau, massKg: cal!.bodyMassKg!, heightM: cal!.heightM!, windMs: cal?.windMs, until: last.t,
    })
    : null;
  const args = {
    r2: fit.r2.toFixed(3), tau: fit.tau.toFixed(2), n: a.fitPoints.length, x: last.x,
    pct: Math.round((modelVelocity(last.t, fit.vmax, fit.tau) / fit.vmax) * 100),
    excluded: a.fitExcluded.join(', '),
  };

  return (
    <Stack gap="sm">
      <Title order={4}>{t('sprint.model.title')}</Title>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <Tile label="vmax" value={`${fit.vmax.toFixed(2)} ${t('stats.speed')}`} hint={`${kmh(fit.vmax).toFixed(1)} ${t('sprint.kmh')}`} />
        <Tile label="τ" value={`${fit.tau.toFixed(3)} ${t('unit.s')}`} />
        <Tile label={t('sprint.model.amax')} value={`${fit.amax.toFixed(2)} ${t('unit.mps2')}`} />
        <Tile label="R²" value={fit.r2.toFixed(4)} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">{t(a.fitFrom === 'first-move' ? 'sprint.model.fromFirstMove' : 'sprint.model.fromGun')}</Text>
      {a.fitExcluded.length > 0 && <Text size="xs" c="dimmed">{t('sprint.model.excluded', args)}</Text>}

      {warnings.length > 0 && (
        <Alert color="orange" title={t('sprint.fv.unreliable')}>
          {warnings.map(w => <Text key={w} size="sm">{t(`sprint.fv.warning.${w}`, args)}</Text>)}
        </Alert>
      )}
      {warnings.length === 0 && !hasAthlete && <Text size="sm" c="dimmed">{t('sprint.fv.needsAthlete')}</Text>}
      {warnings.length === 0 && hasAthlete && !athleteOk && <Text size="sm" c="dimmed">{t('sprint.fv.athleteRange')}</Text>}
      {fv && <FvSection fv={fv} checks={profileWarnings(fit, a.fitPoints, fv)} args={args} />}
    </Stack>
  );
}

function FvSection({ fv, checks, args }: { fv: FvProfile; checks: string[]; args: Record<string, string | number> }) {
  const { t } = useTranslation();
  const off = new Set(outOfRange(fv));
  const range = (k: keyof typeof FV_RANGES) => (off.has(k) ? t('sprint.fv.range', { lo: FV_RANGES[k][0], hi: FV_RANGES[k][1] }) : undefined);
  return (
    <>
      <Title order={4}>{t('sprint.fv.title')}</Title>
      {checks.length > 0 && (
        <Alert color="yellow" title={t('sprint.fv.checkTitle')}>
          {checks.map(w => (
            <Text key={w} size="sm">
              {t(`sprint.fv.check.${w}`, { ...args, list: [...off].map(k => t(`sprint.fv.name.${k}`)).join(', ') })}
            </Text>
          ))}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
        <Tile label="F0" value={`${fv.f0.toFixed(2)} ${t('unit.nPerKg')}`} hint={range('f0')} />
        <Tile label="V0" value={`${fv.v0.toFixed(2)} ${t('stats.speed')}`} hint={range('v0')} />
        <Tile label="Pmax" value={`${fv.pmax.toFixed(1)} ${t('unit.wPerKg')}`} hint={range('pmax')} />
        <Tile label={t('sprint.fv.sfv')} value={fv.sfv.toFixed(3)} />
        <Tile label="RFmax" value={`${fv.rfMax.toFixed(1)} %`} hint={range('rfMax')} />
        <Tile label="DRF" value={`${fv.drf.toFixed(2)} ${t('unit.drf')}`} hint={range('drf')} />
      </SimpleGrid>
      <FvChart profile={fv} />
    </>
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
          hint={`${best.from}–${best.to} ${t('unit.m')}, ${kmh(best.speed).toFixed(1)} ${t('sprint.kmh')}`} />
        <Tile label={t('sprint.speedDrop')} value={a.speedDrop !== null ? `${a.speedDrop.toFixed(1)} %` : '—'} />
        <Tile label={t('sprint.precision')} value={a.frameMs !== null ? `±${a.frameMs.toFixed(1)} ${t('unit.ms')}` : '—'}
          hint={t('sprint.precisionHint')} />
      </SimpleGrid>
      <SpeedCurveChart analysis={a} />
      <SegmentsTable a={a} />
      <SprintPhases run={run} analysis={a} />
      <ModelSection run={run} a={a} />
      <SprintSteps run={run} />
    </Stack>
  );
}
