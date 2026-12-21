import { useState } from 'react';
import { Badge, Button, Group, Paper, SegmentedControl, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { computeHurdleMetrics, type HurdleRow } from '../../lib/hurdleMetrics';
import { clearanceAngles, kinogramTimes } from '../../lib/hurdleKeyFrames';
import { frameAtTime } from '../annotate/pose/derive';
import { useCachedPose } from '../annotate/pose/useCachedPose';
import { useVideoSource } from '../annotate/useVideoSource';
import { Kinogram, type KinogramFrame } from './Kinogram';

export type Need = 'marking' | 'course' | 'takeoffs' | 'contacts' | 'calibration' | 'pose' | 'circle' | 'shotTaps' | 'rearView' | 'fps60' | 'panTrack';

const num = (v: number | undefined, d = 2) => (v === undefined ? '—' : v.toFixed(d));
const deg = (v: number | undefined) => (v === undefined ? '—' : `${Math.round(v)}°`);

export function MetricStatus({ label, value, needs }: { label: string; value?: string; needs: Need[] }) {
  const { t } = useTranslation();
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm">{label}</Text>
      {needs.length === 0
        ? <Text size="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>{value ?? t('hurdles.available')}</Text>
        : <Badge variant="light" color="gray" h="auto" maw="60%" styles={{ label: { whiteSpace: 'normal', textAlign: 'right' } }}>{t('hurdles.needs', { what: needs.map(n => t(`hurdles.need.${n}`)).join(', ') })}</Badge>}
    </Group>
  );
}

const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

function KinogramCard({ run, rows, pose }: { run: Run; rows: HurdleRow[]; pose: ReturnType<typeof useCachedPose> }) {
  const { t } = useTranslation();
  const src = useVideoSource(run.id, undefined);
  const ready = rows.filter(r => r.clearanceTime !== undefined);
  const [hurdle, setHurdle] = useState<number | null>(null);
  const n = hurdle ?? ready[0]?.hurdle;
  if (!ready.length) return <Text size="sm" c="dimmed">{t('kinogram.needsTakeoff')}</Text>;
  if (!src) return <Text size="sm" c="dimmed">{t('kinogram.noVideo')}</Text>;
  const takeoff = run.events.find(e => e.type === 'takeoff' && e.hurdleIndex === n)!.videoTime;
  const td = run.events.find(e => e.type === 'hurdle' && e.hurdleIndex === n)!.videoTime;
  const row = rows[n - 1];
  const peak = pose ? clearanceAngles(pose.frames, pose.size, takeoff, td, row.leadLeg, pose.fps).peakTime : undefined;
  const firstStep = run.events.filter(e => e.type === 'touchdown' && e.videoTime > td + 0.05).sort((a, b) => a.videoTime - b.videoTime)[0]?.videoTime;
  const frames: KinogramFrame[] = kinogramTimes(takeoff, td, peak, firstStep).map(f => ({
    ...f, landmarks: pose ? frameAtTime(pose.frames, f.time, pose.fps)?.landmarks : undefined,
  }));
  return (
    <Stack gap="xs">
      {ready.length > 1 && (
        <SegmentedControl size="xs" value={String(n)} onChange={v => setHurdle(Number(v))}
          data={ready.map(r => ({ value: String(r.hurdle), label: `H${r.hurdle}` }))} />
      )}
      <Kinogram src={src} frames={frames} fileName={`${run.name}-H${n}-kinogram.png`}
        labelOf={f => `${f.approx ? '≈ ' : ''}${t(`kinogram.${f.key}`)}`} />
      {!firstStep && <Text size="xs" c="dimmed">{t('kinogram.firstStepNeedsContacts')}</Text>}
    </Stack>
  );
}

export function HurdleAnalysis({ run }: { run: Run }) {
  const { t } = useTranslation();
  const pose = useCachedPose(run.id);
  const [showKinogram, setShowKinogram] = useState(false);
  const m = computeHurdleMetrics(run);
  const rows = m.rows;
  const between = rows.slice(1);
  const marked = rows.some(r => r.intervalTime !== undefined);

  // Key angles per hurdle: need a takeoff, a touchdown and pose frames around them
  const angles = rows.map(r => {
    const takeoff = run.events.find(e => e.type === 'takeoff' && e.hurdleIndex === r.hurdle);
    const td = run.events.find(e => e.type === 'hurdle' && e.hurdleIndex === r.hurdle);
    return pose && takeoff && td ? clearanceAngles(pose.frames, pose.size, takeoff.videoTime, td.videoTime, r.leadLeg, pose.fps) : null;
  });
  const hasAngles = angles.some(a => a && a.trunkAtTakeoff !== undefined);
  const strides = between.map(r => r.strides).filter((s): s is number => s !== undefined);

  return (
    <Stack gap="md">
      <Title order={4}>{t('hurdles.title')}</Title>

      <Table.ScrollContainer minWidth={560}>
        <Table striped withTableBorder fz="sm">
          <Table.Thead>
            <Table.Tr>
              {['hurdle', 'interval', 'speed', 'clearance', 'ground', 'strides', 'avgStride', 'leadLeg'].map(c => (
                <Table.Th key={c}><Text size="xs">{t(`hurdles.col.${c}`)}</Text></Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map(r => (
              <Table.Tr key={r.hurdle}>
                <Table.Td>H{r.hurdle}</Table.Td>
                <Table.Td>{num(r.intervalTime)}</Table.Td>
                <Table.Td>{r.approximate && r.speed !== undefined ? '≈ ' : ''}{num(r.speed)}</Table.Td>
                <Table.Td>{num(r.clearanceTime)}</Table.Td>
                <Table.Td>{num(r.groundTime)}</Table.Td>
                <Table.Td>{r.strides ?? '—'}</Table.Td>
                <Table.Td>{num(r.avgStride)}</Table.Td>
                <Table.Td>{r.leadLeg ? t(`event.foot${r.leadLeg}`) : '—'}{r.legChange ? ' ⇄' : ''}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">{t('hurdles.tableHint')}</Text>

      <Paper withBorder p="sm" radius="md">
        <Stack gap={6}>
          <Text size="sm" fw={600}>{t('hurdles.metricsTitle')}</Text>
          <MetricStatus label={t('hurdles.m.tdtd')} needs={marked ? [] : ['marking']} value={num(mean(between.map(r => r.intervalTime)))} />
          <MetricStatus label={t('hurdles.m.speed')} needs={between.some(r => r.speed !== undefined) ? [] : marked ? ['course'] : ['marking']}
            value={`${num(mean(between.map(r => r.speed)))} ${t('stats.speed')}`} />
          <MetricStatus label={t('hurdles.m.toFirst')} needs={rows[0]?.intervalTime !== undefined ? [] : ['marking']}
            value={`${num(rows[0]?.intervalTime)} ${t('unit.s')} · ≈ ${num(rows[0]?.speed)} ${t('stats.speed')}`} />
          <MetricStatus label={t('hurdles.m.clearance')} needs={m.hasTakeoffs ? [] : ['takeoffs']} value={`${num(mean(rows.map(r => r.clearanceTime)))} ${t('unit.s')}`} />
          <MetricStatus label={t('hurdles.m.ground')} needs={m.hasTakeoffs ? [] : ['takeoffs']} value={`${num(mean(rows.map(r => r.groundTime)))} ${t('unit.s')}`} />
          <MetricStatus label={t('hurdles.m.strides')} needs={strides.length ? [] : ['contacts']}
            value={rows[0]?.strides !== undefined ? `${rows[0].strides} · ${strides.join('/')}` : strides.join('/')} />
          <MetricStatus label={t('hurdles.m.strideLength')} needs={['calibration']} />
          <MetricStatus label={t('hurdles.m.attack')} needs={['calibration']} />
          <MetricStatus label={t('hurdles.m.leadLeg')} needs={rows.some(r => r.leadLeg) ? [] : ['contacts']}
            value={t('hurdles.legChanges', { count: rows.filter(r => r.legChange).length })} />
          <MetricStatus label={t('hurdles.m.rhythm')} needs={between.filter(r => r.intervalTime !== undefined).length >= 2 ? [] : ['marking']} />
          <MetricStatus label={t('hurdles.m.angles')} needs={hasAngles ? [] : [...(m.hasTakeoffs ? [] : ['takeoffs' as const]), ...(pose ? [] : ['pose' as const])]} />
          <MetricStatus label={t('hurdles.m.comDrop')} needs={['calibration']} />
        </Stack>
      </Paper>

      {hasAngles && (
        <Stack gap={4}>
          <Text size="sm" fw={600}>{t('hurdles.anglesTitle')}</Text>
          <Table striped withTableBorder fz="sm">
            <Table.Thead>
              <Table.Tr>
                {['hurdle', 'trunk', 'leadKnee', 'leadThigh'].map(c => <Table.Th key={c}><Text size="xs">{t(`hurdles.angle.${c}`)}</Text></Table.Th>)}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {angles.map((a, i) => a && (
                <Table.Tr key={i}>
                  <Table.Td>H{i + 1}{a.side && !rows[i].leadLeg ? '*' : ''}</Table.Td>
                  <Table.Td>{deg(a.trunkAtTakeoff)}</Table.Td>
                  <Table.Td>{deg(a.leadKneeAtPeak)}</Table.Td>
                  <Table.Td>{deg(a.leadThighAtPeak)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {/* TODO: джерело — reference ranges for these angles; shown without a judgement for now */}
          <Text size="xs" c="dimmed">{t('hurdles.anglesHint')}</Text>
        </Stack>
      )}

      <Stack gap="xs">
        <Text size="sm" fw={600}>{t('kinogram.title')}</Text>
        {showKinogram
          ? <KinogramCard run={run} rows={rows} pose={pose} />
          : <Button size="sm" variant="default" w="fit-content" onClick={() => setShowKinogram(true)}>{t('kinogram.build')}</Button>}
      </Stack>
    </Stack>
  );
}
