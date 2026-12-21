import { useEffect } from 'react';
import { Anchor, Paper, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { eliteComparisons, evaluateAdvice, METRIC_UNIT, runMetrics, type EliteComparison, type MetricKey } from '../../lib/advice';
import { useAdviceRules } from '../../store/adviceRules';
import { useSprintStepRows } from '../sprint/SprintSteps';

const DIGITS: Record<(typeof METRIC_UNIT)[MetricKey], number> = { s: 3, m: 2, mps: 2, pct: 1, deg: 0, perS: 2 };

/** "metric value unit", e.g. "Час над бар'єром 0.400 с". */
export function useMetricFormat() {
  const { t } = useTranslation();
  return (metric: MetricKey, v: number) => `${v.toFixed(DIGITS[METRIC_UNIT[metric]])} ${t(`advice.unit.${METRIC_UNIT[metric]}`)}`;
}

/** The coach's advice for the run, and published elite numbers for reference only (no verdict). */
export function AdviceCard({ run }: { run: Run }) {
  const { t } = useTranslation();
  const { rules, loaded, load } = useAdviceRules();
  useEffect(() => { if (!loaded) void load(); }, [loaded, load]);
  const { rows, pose } = useSprintStepRows(run);
  const fmt = useMetricFormat();
  const metrics = run.kind === 'sprint' ? runMetrics(run, rows, pose ? { frames: pose.frames, size: pose.size, fps: pose.fps || 30 } : null) : runMetrics(run);
  const advice = evaluateAdvice(run, metrics, rules);
  const elite = eliteComparisons(run, metrics);

  return (
    <Stack gap="xs">
      <Title order={4}>{t('advice.title')}</Title>
      {advice.length === 0 && <Text size="sm" c="dimmed">{t('advice.none')}</Text>}
      {advice.map(a => (
        <Paper key={a.id} withBorder p="sm" radius="md">
          <Text size="sm">{a.text}</Text>
          <Text size="xs" c="dimmed">{t(`advice.metric.${a.metric}`)}: {fmt(a.metric, a.value)} {a.op} {fmt(a.metric, a.threshold)}</Text>
        </Paper>
      ))}
      <Text size="xs" c="dimmed">{t('advice.hint')} <Anchor component={Link} to="/profile" size="xs">{t('advice.editRules')}</Anchor></Text>
      {elite.length > 0 && <EliteBlock items={elite} fmt={fmt} />}
    </Stack>
  );
}

function EliteBlock({ items, fmt }: { items: EliteComparison[]; fmt: (m: MetricKey, v: number) => string }) {
  const { t } = useTranslation();
  const groups = [...new Set(items.map(c => c.population))].map(p => items.filter(c => c.population === p));
  return (
    <Stack gap="sm" mt="xs">
      <Text fw={600} size="sm">{t('advice.elite.title')}</Text>
      {groups.map(g => (
        <Stack key={g[0].population} gap={6}>
          <Text size="sm" fw={500}>{t(`advice.elite.pop.${g[0].population}`)}</Text>
          {g.filter(c => c.value !== undefined || c.needsFps).map(c => (
            <Stack key={c.id} gap={2}>
              <Text size="sm">
                {t(`advice.metric.${c.metric}`)}: {c.needsFps ? t('advice.elite.needsFps', { fps: c.needsFps }) : fmt(c.metric, c.value!)}
                {' · '}{t('advice.elite.ref', { ref: `${c.ref.mean} ± ${c.ref.sd} ${t(`advice.unit.${METRIC_UNIT[c.metric]}`)}` })}
              </Text>
              {c.value !== undefined && <EliteScale value={c.value} {...c.ref} />}
            </Stack>
          ))}
          <NotMeasured items={g.filter(c => c.value === undefined && !c.needsFps)} />
          {g[0].note && <Text size="xs" c="dimmed">{t(`advice.elite.note.${g[0].note}`)}</Text>}
          <Text size="xs" c="dimmed">{t('advice.source')}: {g[0].source}</Text>
        </Stack>
      ))}
      {items.some(c => c.needsFps) && <Text size="xs" c="dimmed">{t('advice.elite.fpsHint')}</Text>}
      <Text size="xs" c="dimmed">{t('advice.elite.hint')}</Text>
    </Stack>
  );
}

/** Unmeasured references of a group in one line, not a row each. */
function NotMeasured({ items }: { items: EliteComparison[] }) {
  const { t } = useTranslation();
  if (!items.length) return null;
  const names = items.map(c => t(`advice.metric.${c.metric}`)).join('; ');
  return <Text size="xs" c="dimmed">{t('advice.elite.notMeasured')}: {names}</Text>;
}

/** Neutral scale mean ± 3 SD: grey band = ±1 SD, line = mean, dot = athlete (clamped to the edge when beyond). */
function EliteScale({ value, mean, sd }: { value: number; mean: number; sd: number }) {
  const { t } = useTranslation();
  const lo = mean - 3 * sd, span = 6 * sd;
  const x = (v: number) => Math.min(100, Math.max(0, ((v - lo) / span) * 100));
  const beyond = value < lo || value > lo + span;
  return (
    <svg width="100%" height="14" role="img" aria-label={t('advice.elite.scaleLabel', { sd: ((value - mean) / sd).toFixed(1) })}
      style={{ maxWidth: 320, display: 'block' }}>
      <rect x="0" y="6" width="100%" height="2" fill="var(--mantine-color-gray-3)" />
      <rect x={`${x(mean - sd)}%`} y="3" width={`${x(mean + sd) - x(mean - sd)}%`} height="8" rx="2" fill="var(--mantine-color-gray-4)" />
      <rect x={`${x(mean)}%`} y="1" width="1.5" height="12" fill="var(--mantine-color-dark-3)" />
      <circle cx={`${Math.min(97, Math.max(3, x(value)))}%`} cy="7" r="5" fill={beyond ? 'none' : 'var(--mantine-color-dark-6)'}
        stroke="var(--mantine-color-dark-6)" strokeWidth="2" />
    </svg>
  );
}
