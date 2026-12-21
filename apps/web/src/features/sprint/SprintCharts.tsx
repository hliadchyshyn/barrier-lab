import { useState } from 'react';
import { SegmentedControl, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { SprintAnalysis } from '../../lib/sprint';
import { modelPosition, modelVelocity, type FvProfile } from '../../lib/sprintModel';

const MODEL_COLOR = 'var(--mantine-color-teal-6)';
const POINT_COLOR = 'var(--mantine-color-dark-4)';

interface SpeedProps { analysis: SprintAnalysis }

/** Segment average speeds (points at segment mid-time / mid-distance) over the fitted v(t) model. */
export function SpeedCurveChart({ analysis }: SpeedProps) {
  const { t } = useTranslation();
  const [axis, setAxis] = useState<'t' | 'x'>('t');
  const { segments, fit } = analysis;
  if (segments.length === 0) return null;

  // Model time runs from movement onset; segment times run from the timing zero (gun)
  const offset = analysis.modelOffset;
  const span = segments[segments.length - 1].cumTime - offset;
  const model = fit
    ? Array.from({ length: 61 }, (_, i) => {
        const tm = (span * i) / 60;
        return { x: axis === 't' ? tm + offset : modelPosition(tm, fit.vmax, fit.tau), v: modelVelocity(tm, fit.vmax, fit.tau) };
      })
    : [];
  const points = segments.map(s => ({
    x: axis === 't' ? s.cumTime - s.time / 2 : (s.from + s.to) / 2,
    v: s.speed,
  }));
  const unit = axis === 't' ? t('unit.s') : t('unit.m');

  return (
    <Stack gap={4}>
      <SegmentedControl size="xs" value={axis} onChange={v => setAxis(v as 't' | 'x')} w="fit-content" data={[
        { value: 't', label: t('sprint.chart.vt') },
        { value: 'x', label: t('sprint.chart.vx') },
      ]} />
      <ResponsiveContainer width="100%" height={240}>
        <ComposedChart margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis type="number" dataKey="x" unit={` ${unit}`} domain={[0, 'dataMax']} tickFormatter={v => Number(v).toFixed(axis === 't' ? 1 : 0)} />
          <YAxis type="number" dataKey="v" unit="" domain={[0, 'auto']} />
          <Tooltip formatter={v => `${Number(v).toFixed(2)} ${t('stats.speed')}`} labelFormatter={v => `${Number(v).toFixed(2)} ${unit}`} />
          {fit && <Line data={model} dataKey="v" dot={false} stroke={MODEL_COLOR} strokeWidth={2} name={t('sprint.chart.model')} isAnimationActive={false} />}
          <Scatter data={points} dataKey="v" fill={POINT_COLOR} name={t('sprint.chart.segments')} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <Text size="xs" c="dimmed">{t(fit ? 'sprint.chart.legend' : 'sprint.chart.legendNoModel')}</Text>
    </Stack>
  );
}

/** Horizontal force (N/kg) vs velocity over the acceleration, with the F0–V0 regression line. */
export function FvChart({ profile }: { profile: FvProfile }) {
  const { t } = useTranslation();
  const curve = profile.samples.filter((_, i) => i % 5 === 0).map(s => ({ x: s.v, f: s.f }));
  const line = [{ x: 0, f: profile.f0 }, { x: profile.v0, f: 0 }];
  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis type="number" dataKey="x" unit={` ${t('stats.speed')}`} domain={[0, Math.ceil(profile.v0)]} />
        <YAxis type="number" dataKey="f" domain={[0, Math.ceil(profile.f0)]} />
        <Tooltip formatter={v => `${Number(v).toFixed(2)} N/kg`} labelFormatter={v => `${Number(v).toFixed(2)} ${t('stats.speed')}`} />
        <Line data={line} dataKey="f" dot={false} stroke="var(--mantine-color-dark-3)" strokeDasharray="6 4" isAnimationActive={false} />
        <Line data={curve} dataKey="f" dot={false} stroke={MODEL_COLOR} strokeWidth={2} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
