import { LineChart } from '@mantine/charts';
import { Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { timeScale } from '../../lib/sprint';
import { trackAt } from '../../lib/panTrack';
import { groundPositions, speedFromPositions, stepsFromContacts, type StepRow } from '../../lib/sprintSteps';
import { useCachedPose } from '../annotate/pose/useCachedPose';
import { type Need } from '../stats/HurdleAnalysis';
import { InfoTitle, MetricList, type MetricItem } from '../stats/MetricList';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';
import { usePanTrack } from './usePanTrack';

const f = (v: number | undefined, d = 2) => (v === undefined ? '—' : v.toFixed(d));
const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

/** Step rows of a sprint run from its contacts, pose and cone rectangle (shared with the advice). */
export function useSprintStepRows(run: Run) {
  const pose = useCachedPose(run.id);
  const ts = timeScale(run.calibration);
  const { pan } = usePanTrack(run.id);
  const rect = run.calibration?.homography;
  const panning = !!rect?.panning;
  const at = rect ? trackAt(rect, pan, pose?.fps || 30) : null;
  // the cones are set but mode D still needs the camera motion measured on this device
  const calNeeds: Need[] = at ? [] : [rect && panning ? 'panTrack' : 'calibration'];
  const rows = stepsFromContacts(run.events, pose?.frames ?? [], pose?.size ?? { width: 1, height: 1 }, at, ts, pose?.fps || 30);
  return { pose, ts, rect, panning, at, calNeeds, rows };
}

/** Steps (needs contacts; lengths need the cone rectangle and pose) and the speed from mode C positions. */
export function SprintSteps({ run }: { run: Run }) {
  const { t } = useTranslation();
  const { pose, ts, rect, panning, at, calNeeds, rows } = useSprintStepRows(run);
  const hasContacts = rows.length > 1;
  const lengths = rows.some(r => r.lengthM !== undefined);
  const side = (foot: 'L' | 'R') => mean(rows.filter(r => r.foot === foot).map(r => r.lengthM));
  const [l, r] = [side('L'), side('R')];
  const asym = l !== undefined && r !== undefined ? (Math.abs(l - r) / ((l + r) / 2)) * 100 : undefined;
  const lengthNeeds: Need[] = [...(hasContacts ? [] : ['contacts' as const]), ...calNeeds, ...(pose ? [] : ['pose' as const])];

  const half = Math.max(1, Math.round((pose?.fps || 30) * 0.05));
  const speed = at && pose ? speedFromPositions(groundPositions(pose.frames, pose.size, at), ts, half) : [];
  const t0 = speed[0]?.time ?? 0;
  const ms = ` ${t('stats.speed')}`;
  const item = (id: string, needs: Need[], value: string): MetricItem =>
    ({ id, label: t(`steps.m.${id}`), info: t(`steps.info.${id}`), needs, value });

  return (
    <Stack gap="sm">
      <Title order={4}>{t('steps.title')}</Title>
      {rect && <FixedCameraNotice textKey={panning ? 'steps.panExperimental' : 'steps.fixedCamera'} />}
      <MetricList title={t('steps.metricsTitle')} runId={run.id} items={[
        item('length', lengths ? [] : lengthNeeds, `${f(mean(rows.map(x => x.lengthM)))} ${t('unit.m')}`),
        item('frequency', hasContacts ? [] : ['contacts'], `${f(mean(rows.map(x => x.frequency)))} ${t('steps.perS')}`),
        item('contact', rows.some(x => x.contactTime !== undefined) ? [] : ['contacts'], `${f(mean(rows.map(x => x.contactTime)), 3)} ${t('unit.s')}`),
        item('flight', rows.some(x => x.flightTime !== undefined) ? [] : ['contacts'], `${f(mean(rows.map(x => x.flightTime)), 3)} ${t('unit.s')}`),
        item('asymmetry', asym !== undefined ? [] : lengthNeeds.length ? lengthNeeds : ['contacts'],
          `${f(asym, 1)} % (${t('event.footL')} ${f(l)} · ${t('event.footR')} ${f(r)} ${t('unit.m')})`),
        item('speedCurve', speed.length ? [] : [...calNeeds, ...(pose ? [] : ['pose' as const])], t('metrics.inChart')),
      ]} />

      {hasContacts && <StepTable rows={rows} />}

      {speed.length > 2 && (
        <Stack gap={4}>
          <InfoTitle order={5} info={t('steps.speedHint')}>{t('steps.speedChart')}</InfoTitle>
          <LineChart h={200} data={speed.map(p => ({ t: Number(((p.time - t0) * ts).toFixed(2)), [t('stats.speed')]: Number(p.v.toFixed(2)) }))}
            dataKey="t" withDots={false} unit={ms} xAxisLabel={t('unit.s')} series={[{ name: t('stats.speed'), color: 'teal.6' }]} />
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
