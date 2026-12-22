import { LineChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { TrendPoint } from '../../lib/analytics';

interface Props { points: TrendPoint[] }

export function ConsistencyTrend({ points }: Props) {
  const { t } = useTranslation();
  const series = t('trends.consistency.series');
  const values = points.filter(p => p.consistency !== null).map(p => ({ date: p.date, std: Number(p.consistency!.toFixed(4)) }));

  if (values.length < 2) return null;

  const trend = values[values.length - 1].std < values[0].std ? t('trends.consistency.better') : t('trends.consistency.worse');
  const data = values.map(v => ({ date: v.date, [series]: v.std }));

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('trends.consistency.title')}</Text>
      <Text size="xs" c="dimmed">{trend}</Text>
      <LineChart h={180} data={data} dataKey="date"
        series={[{ name: series, color: 'orange' }]} curveType="monotone" />
    </Stack>
  );
}
