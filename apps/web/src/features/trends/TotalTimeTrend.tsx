import { LineChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { TrendPoint } from '../../lib/analytics';
import { formatTime } from '../../lib/compute';

interface Props { points: TrendPoint[] }

export function TotalTimeTrend({ points }: Props) {
  const { t } = useTranslation();
  const series = t('trends.total.series');
  const times = points.filter(p => p.totalTime !== null).map(p => ({ date: p.date, time: Number(p.totalTime!.toFixed(3)) }));

  if (times.length < 2) return <Text c="dimmed" size="sm">{t('trends.needTwo')}</Text>;

  const best   = Math.min(...times.map(d => d.time));
  const latest = times[times.length - 1].time;
  const delta  = latest - best;
  const data = times.map(d => ({ date: d.date, [series]: d.time }));

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('trends.total.title')}</Text>
      <Text size="xs" c="dimmed">
        {t('trends.total.summary', {
          best: formatTime(best), latest: formatTime(latest),
          delta: `${delta > 0 ? '+' : ''}${delta.toFixed(3)} ${t('unit.s')}`,
        })}
      </Text>
      <LineChart h={200} data={data} dataKey="date"
        series={[{ name: series, color: 'blue' }]} curveType="monotone" />
    </Stack>
  );
}
