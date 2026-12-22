import { LineChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { TrendPoint } from '../../lib/analytics';

interface Props { points: TrendPoint[] }

export function FatigueTrend({ points }: Props) {
  const { t } = useTranslation();
  const series = t('trends.fatigue.series');
  const data = points
    .filter(p => p.fatigueIndex !== null)
    .map(p => ({ date: p.date, [series]: Number(p.fatigueIndex!.toFixed(3)) }));

  if (data.length < 2) return null;

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('trends.fatigue.title')}</Text>
      <Text size="xs" c="dimmed">{t('trends.fatigue.hint')}</Text>
      <LineChart h={180} data={data} dataKey="date"
        series={[{ name: series, color: 'red' }]}
        curveType="monotone"
        referenceLines={[{ y: 1, color: 'gray', label: t('analytics.fatigue.even') }]}
      />
    </Stack>
  );
}
