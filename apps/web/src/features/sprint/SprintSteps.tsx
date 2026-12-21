import { LineChart } from '@mantine/charts';
import { SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { timeScale } from '../../lib/sprint';
import { trackHomography } from '../../lib/homography';
import { groundPositions, speedFromPositions, stepsFromContacts, type StepRow } from '../../lib/sprintSteps';
import { useCachedPose } from '../annotate/pose/useCachedPose';
import { MetricStatus, type Need } from '../stats/HurdleAnalysis';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';

const f = (v: number | undefined, d = 2) => (v === undefined ? '—' : v.toFixed(d));
const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

/** Steps (needs contacts; lengths need the cone rectangle and pose) and the speed from mode C positions. */
export function SprintSteps({ run }: { run: Run }) {
  const { t } = useTranslation();
  const pose = useCachedPose(run.id);
  const ts = timeScale(run.calibration);
  const H = run.calibration?.homography ? trackHomography(run.calibration.homography) : null;
  const rows = stepsFromContacts(run.events, pose?.frames ?? [], pose?.size ?? { width: 1, height: 1 }, H, ts, pose?.fps || 30);
  const hasContacts = rows.length > 1;
  const lengths = rows.some(r => r.lengthM !== undefined);
  const side = (foot: 'L' | 'R') => mean(rows.filter(r => r.foot === foot).map(r => r.lengthM));
  const [l, r] = [side('L'), side('R')];
  const asym = l !== undefined && r !== undefined ? (Math.abs(l - r) / ((l + r) / 2)) * 100 : undefined;
  const lengthNeeds: Need[] = [...(hasContacts ? [] : ['contacts' as const]), ...(H ? [] : ['calibration' as const]), ...(pose ? [] : ['pose' as const])];

  const half = Math.max(1, Math.round((pose?.fps || 30) * 0.05));
  const speed = H && pose ? speedFromPositions(groundPositions(pose.frames, pose.size, H), ts, half) : [];
  const t0 = speed[0]?.time ?? 0;
  const ms = ` ${t('stats.speed')}`;

  return (
    <Stack gap="sm">
      <Title order={4}>{t('steps.title')}</Title>
      {H && <FixedCameraNotice textKey="steps.fixedCamera" />}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
        <MetricStatus label={t('steps.m.length')} needs={lengths ? [] : lengthNeeds} value={`${f(mean(rows.map(x => x.lengthM)))} ${t('unit.m')}`} />
        <MetricStatus label={t('steps.m.frequency')} needs={hasContacts ? [] : ['contacts']} value={`${f(mean(rows.map(x => x.frequency)))} ${t('steps.perS')}`} />
        <MetricStatus label={t('steps.m.contact')} needs={rows.some(x => x.contactTime !== undefined) ? [] : ['contacts']} value={`${f(mean(rows.map(x => x.contactTime)), 3)} ${t('unit.s')}`} />
        <MetricStatus label={t('steps.m.flight')} needs={rows.some(x => x.flightTime !== undefined) ? [] : ['contacts']} value={`${f(mean(rows.map(x => x.flightTime)), 3)} ${t('unit.s')}`} />
        <MetricStatus label={t('steps.m.asymmetry')} needs={asym !== undefined ? [] : lengthNeeds.length ? lengthNeeds : ['contacts']}
          value={`${f(asym, 1)} % (${t('event.footL')} ${f(l)} · ${t('event.footR')} ${f(r)} ${t('unit.m')})`} />
        <MetricStatus label={t('steps.m.speedCurve')} needs={speed.length ? [] : [...(H ? [] : ['calibration' as const]), ...(pose ? [] : ['pose' as const])]} />
      </SimpleGrid>

      {hasContacts && <StepTable rows={rows} />}

      {speed.length > 2 && (
        <Stack gap={4}>
          <Text fw={600}>{t('steps.speedChart')}</Text>
          <LineChart h={200} data={speed.map(p => ({ t: Number(((p.time - t0) * ts).toFixed(2)), [t('stats.speed')]: Number(p.v.toFixed(2)) }))}
            dataKey="t" withDots={false} unit={ms} xAxisLabel={t('unit.s')} series={[{ name: t('stats.speed'), color: 'teal.6' }]} />
          <Text size="xs" c="dimmed">{t('steps.speedHint')}</Text>
        </Stack>
      )}
    </Stack>
  );
}

function StepTable({ rows }: { rows: StepRow[] }) {
  const { t } = useTranslation();
  return (
    <Table.ScrollContainer minWidth={480}>
      <Table striped withTableBorder fz="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
        <Table.Thead>
          <Table.Tr>
            {['n', 'foot', 'x', 'length', 'stepTime', 'frequency', 'contact', 'flight'].map(c => <Table.Th key={c}><Text size="xs">{t(`steps.col.${c}`)}</Text></Table.Th>)}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map(r => (
            <Table.Tr key={r.n}>
              <Table.Td>{r.n}</Table.Td>
              <Table.Td>{t(`event.foot${r.foot}`)}</Table.Td>
              <Table.Td>{f(r.xM)}</Table.Td>
              <Table.Td>{f(r.lengthM)}</Table.Td>
              <Table.Td>{f(r.stepTime, 3)}</Table.Td>
              <Table.Td>{f(r.frequency)}</Table.Td>
              <Table.Td>{f(r.contactTime, 3)}</Table.Td>
              <Table.Td>{f(r.flightTime, 3)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
