import { useState } from 'react';
import { LineChart } from '@mantine/charts';
import { Alert, Button, Group, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Calibration, Run } from '../../types';
import { timeScale } from '../../lib/sprint';
import {
  CHAIN, MIN_CHAIN_FPS, SHOT_EVENTS, circleScale, fitRelease, handPath, kinematicChain, pelvisPhaseSpeed,
  phaseLabelKey, powerPositionAngles, releaseAngles, releaseWarnings, sensitivity, shotEventTimes, shotPhases, speedSeries,
} from '../../lib/shotput';
import { frameAtTime } from '../annotate/pose/derive';
import { useCachedPose } from '../annotate/pose/useCachedPose';
import { useVideoSource } from '../annotate/useVideoSource';
import { slotShortLabel } from '../annotate/SlotChips';
import { slotsFor } from '../../lib/eventSlots';
import { Kinogram, type KinogramFrame } from '../stats/Kinogram';
import { MetricStatus, type Need } from '../stats/HurdleAnalysis';
import { MetricList, type MetricItem } from '../stats/MetricList';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';

const f = (v: number | null | undefined, d = 2) => (v === undefined || v === null ? '—' : v.toFixed(d));
const deg = (v: number | undefined) => (v === undefined ? '—' : `${Math.round(v)}°`);
const withUnit = (v: number | null | undefined, unit: string, d = 2) => (v === undefined || v === null ? '—' : `${v.toFixed(d)}${unit}`);
const signed = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={700} size="lg">{value}</Text>
    </Stack>
  );
}

function ReleaseCard({ run }: { run: Run }) {
  const { t } = useTranslation();
  const cal: Partial<Calibration> = run.calibration ?? {};
  const release = shotEventTimes(run.events)['sp-release'];
  const fit = fitRelease(cal, timeScale(run.calibration), release);
  const needs: Need[] = [...(circleScale(cal.circle) ? [] : ['circle' as const]), ...((cal.shotTrack?.length ?? 0) >= 2 ? [] : ['shotTaps' as const])];
  const m = ` ${t('unit.m')}`;
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="xs">
        <Text fw={600}>{t('shot.releaseTitle')}</Text>
        {!fit ? <MetricStatus label={t('shot.releaseParams')} needs={needs.length ? needs : ['shotTaps']} /> : (
          <>
            <SimpleGrid cols={{ base: 2, xs: 4 }} spacing="xs">
              <Stat label={t('shot.v0')} value={`${f(fit.v0)} ${t('stats.speed')}`} />
              <Stat label={t('shot.angle')} value={`${f(fit.angleDeg, 1)}°`} />
              <Stat label={t('shot.height')} value={`${f(fit.heightM)}${m}`} />
              <Stat label={t('shot.forecast')} value={`${f(fit.distanceM)}${m}`} />
            </SimpleGrid>
            {run.shot?.resultM && (
              <Text size="sm">{t('shot.vsResult', { result: f(run.shot.resultM), diff: signed(fit.distanceM - run.shot.resultM) })}</Text>
            )}
            {releaseWarnings(fit, run.shot?.resultM).map(w => (
              <Alert key={w.kind} color="orange" p="xs">
                <Text size="sm">{w.kind === 'gravity' ? t('shot.warnGravity', { g: f(w.g, 1) }) : t('shot.warnResult', { pct: Math.abs(w.pct) })}</Text>
              </Alert>
            ))}
            {(() => {
              const s = sensitivity(fit.v0, fit.angleDeg, Math.max(0, fit.heightM));
              return <Text size="sm">{t('shot.sensitivity', { v: signed(s.speedPlus), up: signed(s.anglePlus), down: signed(s.angleMinus) })}</Text>;
            })()}
            <Text size="xs" c="dimmed">{t('shot.releaseHint', { n: cal.shotTrack?.length ?? 0 })}</Text>
          </>
        )}
      </Stack>
    </Paper>
  );
}

function PhaseTable({ run }: { run: Run }) {
  const { t } = useTranslation();
  const technique = run.shot?.technique ?? 'glide';
  const phases = shotPhases(run.events, timeScale(run.calibration));
  return (
    <Stack gap={4}>
      <Text fw={600}>{t('shot.phasesTitle')}</Text>
      <Table striped withTableBorder fz="sm">
        <Table.Tbody>
          {phases.map(p => (
            <Table.Tr key={p.key}>
              <Table.Td>{t(`shot.phase.${phaseLabelKey(p.key, technique)}`)}</Table.Td>
              <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{p.duration === undefined ? '—' : `${p.duration.toFixed(3)} ${t('unit.s')}`}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

function PoseMetrics({ run, pose }: { run: Run; pose: ReturnType<typeof useCachedPose> }) {
  const { t } = useTranslation();
  const hand = run.shot?.hand ?? 'R';
  const ts = timeScale(run.calibration);
  const scale = circleScale(run.calibration?.circle);
  const ev = shotEventTimes(run.events);
  const pp = ev['sp-power-position'], ffd = ev['sp-front-foot-down'], rel = ev['sp-release'];
  const marking = (...ts: (number | undefined)[]): Need[] => (ts.every(x => x !== undefined) ? [] : ['marking']);
  const posed = (n: Need[]): Need[] => [...n, ...(pose ? [] : ['pose' as const])];
  const scaled = (n: Need[]): Need[] => [...n, ...(scale ? [] : ['circle' as const])];

  const power = pose && pp !== undefined ? powerPositionAngles(pose.frames, pose.size, pp, hand, pose.fps) : null;
  const atRelease = pose && rel !== undefined ? releaseAngles(pose.frames, pose.size, rel, hand, pose.fps, scale) : null;
  const path = pose && scale && pp !== undefined && rel !== undefined ? handPath(pose.frames, pose.size, pp, rel, hand, scale) : null;
  const realFps = pose ? pose.fps / ts : 0;
  const chain = pose && pp !== undefined && rel !== undefined ? kinematicChain(pose.frames, pose.size, pp, rel, hand, pose.fps, ts) : null;
  const pelvis = (a?: number, b?: number) => (pose && scale && a !== undefined && b !== undefined ? pelvisPhaseSpeed(pose.frames, pose.size, a, b, scale, ts, pose.fps) : null);
  const sp = ev['sp-start'], fo = ev['sp-foot-off'];
  const ms = (v?: number) => (v === undefined ? '—' : `${Math.round(v)} ${t('unit.ms')}`);
  const chainNeeds: Need[] = [...posed(marking(pp, rel)), ...(pose && realFps < MIN_CHAIN_FPS ? ['fps60' as const] : [])];
  const speedUnit = ` ${t('stats.speed')}`;
  const item = (id: string, needs: Need[], value?: string, unavailable?: MetricItem['unavailable']): MetricItem =>
    ({ id, label: t(`shot.m.${id}`), info: t(`shot.info.${id}`), needs, value, unavailable });

  return (
    <Stack gap={4}>
      <MetricList title={t('shot.poseTitle')} info={t('shot.poseHint')} runId={run.id} items={[
        item('handPath', path !== null ? [] : scaled(posed(marking(pp, rel))), withUnit(path, ` ${t('unit.m')}`)),
        item('ppRearKnee', power ? [] : posed(marking(pp)), deg(power?.rearKnee)),
        item('ppTrunk', power ? [] : posed(marking(pp)), deg(power?.trunk)),
        item('relElbow', atRelease ? [] : posed(marking(rel)), deg(atRelease?.elbow)),
        item('relElbowHeight', atRelease ? [] : posed(marking(rel)),
          atRelease ? `${signed(atRelease.elbowHeight, atRelease.elbowHeightUnit === 'm' ? 2 : 0)} ${t(atRelease.elbowHeightUnit === 'm' ? 'unit.m' : 'shot.px')}` : undefined),
        item('relTrunk', atRelease ? [] : posed(marking(rel)), deg(atRelease?.trunk)),
        item('relFrontKnee', atRelease ? [] : posed(marking(rel)), deg(atRelease?.frontKnee)),
        item('chain', chain?.length ? [] : chainNeeds, chain?.map(c => `${t(`shot.joint.${c.joint}`)} ${ms(c.msBeforeRelease)}`).join(' → ')),
        ...([['entry', sp, fo], ['transition', fo, pp], ['singleSupport', pp, ffd], ['doubleSupport', ffd, rel]] as const).map(([key, a, b]) => {
          const v = pelvis(a, b);
          return {
            id: `pelvis-${key}`, label: t('shot.m.pelvisSpeed', { phase: t(`shot.phase.${phaseLabelKey(key, run.shot?.technique ?? 'glide')}`) }),
            info: t('shot.info.pelvisSpeed'), needs: v !== null ? [] : scaled(posed(marking(a, b))), value: withUnit(v, speedUnit),
          };
        }),
        item('separation', ['rearView'], undefined, 'view'),
      ]} />
      {/* TODO: джерело — reference ranges for these angles and the chain timing; shown without a judgement */}
      {chain && chain.length > 0 && <Text size="xs" c="dimmed">{t('shot.chainHint', { joints: CHAIN.map(j => t(`shot.joint.${j}`)).join(' → ') })}</Text>}
    </Stack>
  );
}

function SpeedChart({ run, pose }: { run: Run; pose: NonNullable<ReturnType<typeof useCachedPose>> }) {
  const { t } = useTranslation();
  const scale = circleScale(run.calibration?.circle);
  const ev = shotEventTimes(run.events);
  const rel = ev['sp-release'];
  const from = ev['sp-start'] ?? (rel !== undefined ? rel - 1.5 : undefined);
  if (!scale || rel === undefined || from === undefined) return null;
  const ts = timeScale(run.calibration);
  const data = speedSeries(pose.frames, pose.size, from, rel, run.shot?.hand ?? 'R', scale, ts)
    .map(p => ({ t: Number(((p.time - rel) * ts).toFixed(2)), [t('shot.joint.wrist')]: Number(p.wrist.toFixed(2)), [t('shot.joint.pelvis')]: Number(p.pelvis.toFixed(2)) }));
  if (data.length < 3) return null;
  return (
    <Stack gap={4}>
      <Text fw={600}>{t('shot.speedChart')}</Text>
      <LineChart h={200} data={data} dataKey="t" withDots={false} unit={` ${t('stats.speed')}`}
        xAxisLabel={t('shot.timeToRelease')}
        series={[{ name: t('shot.joint.wrist'), color: 'red.6' }, { name: t('shot.joint.pelvis'), color: 'blue.6' }]} />
    </Stack>
  );
}

function ShotKinogram({ run, pose }: { run: Run; pose: ReturnType<typeof useCachedPose> }) {
  const { t } = useTranslation();
  const src = useVideoSource(run.id, undefined);
  const slots = slotsFor(run);
  const marked = slots.map(s => ({ s, e: run.events.find(e => e.type === s.event.type) })).filter(x => x.e);
  if (marked.length < 2) return <Text size="sm" c="dimmed">{t('shot.kinogramNeedsEvents')}</Text>;
  if (!src) return <Text size="sm" c="dimmed">{t('kinogram.noVideo')}</Text>;
  const frames: KinogramFrame[] = marked.map(({ s, e }) => ({
    key: s.key, time: e!.videoTime, approx: false,
    landmarks: pose ? frameAtTime(pose.frames, e!.videoTime, pose.fps)?.landmarks : undefined,
  }));
  const byKey = Object.fromEntries(slots.map(s => [s.key, s.event]));
  return <Kinogram src={src} frames={frames} fileName={`${run.name}-kinogram.png`} labelOf={fr => slotShortLabel(byKey[fr.key], t)} />;
}

export function ShotStats({ run }: { run: Run }) {
  const { t } = useTranslation();
  const pose = useCachedPose(run.id);
  const [showKinogram, setShowKinogram] = useState(false);
  const spec = run.shot;
  const marked = run.events.filter(e => SHOT_EVENTS.includes(e.type)).length;
  return (
    <Stack gap="md">
      <Group gap="xs">
        <Title order={4}>{t('kind.shotput')}</Title>
        {spec && (
          <Text size="sm" c="dimmed">
            {t(`shot.${spec.technique}`)} · {t(spec.hand === 'R' ? 'shot.handR' : 'shot.handL')} · {spec.massKg} {t('unit.kg')}
          </Text>
        )}
      </Group>
      <FixedCameraNotice textKey="shot.fixedCamera" />
      <ReleaseCard run={run} />
      <PhaseTable run={run} />
      <PoseMetrics run={run} pose={pose} />
      {pose && <SpeedChart run={run} pose={pose} />}
      <Stack gap="xs">
        <Text fw={600}>{t('shot.kinogramTitle')}</Text>
        {showKinogram
          ? <ShotKinogram run={run} pose={pose} />
          : <Button size="sm" variant="default" w="fit-content" disabled={marked < 2} onClick={() => setShowKinogram(true)}>{t('kinogram.build')}</Button>}
      </Stack>
    </Stack>
  );
}
