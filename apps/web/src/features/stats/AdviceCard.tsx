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
  const { rows } = useSprintStepRows(run);
  const fmt = useMetricFormat();
  const metrics = runMetrics(run, run.kind === 'sprint' ? rows : []);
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
  return (
    <Stack gap={4} mt="xs">
      <Text fw={600} size="sm">{t('advice.elite.title')}</Text>
      {items.map(c => (
        <Stack key={c.id} gap={0}>
          <Text size="sm">
            {t(`advice.metric.${c.metric}`)}: {c.needsFps ? t('advice.elite.needsFps', { fps: c.needsFps })
              : c.value === undefined ? t('advice.elite.notMeasured') : fmt(c.metric, c.value)}
            {' · '}{t('advice.elite.ref', { ref: `${c.ref.mean} ± ${c.ref.sd} ${t(`advice.unit.${METRIC_UNIT[c.metric]}`)}` })}
          </Text>
          <Text size="xs" c="dimmed">{t('advice.source')}: {c.source}</Text>
        </Stack>
      ))}
      <Text size="xs" c="dimmed">{t('advice.elite.hint')}</Text>
    </Stack>
  );
}
