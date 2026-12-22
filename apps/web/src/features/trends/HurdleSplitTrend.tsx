import { LineChart } from '@mantine/charts';
import { Stack, Text, MultiSelect } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TrendPoint } from '../../lib/analytics';
import { splitLabel } from '../../lib/compute';

interface Props { points: TrendPoint[] }

const COLORS = ['blue', 'red', 'green', 'orange', 'violet', 'teal', 'pink', 'cyan', 'grape', 'lime'];

export function HurdleSplitTrend({ points }: Props) {
  const { t } = useTranslation();
  const show = (label: string) => splitLabel(label, t('event.start'), t('event.finish'));
  const allLabels = Array.from(new Set(points.flatMap(p => Object.keys(p.hurdleSplits))));
  const [selected, setSelected] = useState<string[]>(allLabels.slice(0, 3));

  const data = points.map(p => {
    const row: Record<string, string | number | null> = { date: p.date };
    selected.forEach(label => { row[label] = p.hurdleSplits[label] ?? null; });
    return row;
  });

  const series = selected.map((label, i) => ({ name: label, label: show(label), color: COLORS[i % COLORS.length] }));

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('trends.splits.title')}</Text>
      <MultiSelect
        data={allLabels.map(l => ({ value: l, label: show(l) }))}
        value={selected}
        onChange={setSelected}
        label={t('trends.splits.label')}
        placeholder={t('trends.splits.placeholder')}
        maxValues={5}
      />
      {data.length >= 2
        ? <LineChart h={220} data={data} dataKey="date" series={series} curveType="monotone" />
        : <Text c="dimmed" size="sm">{t('trends.needTwo')}</Text>}
    </Stack>
  );
}
