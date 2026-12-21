import { BarChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { SplitStat } from '../../types';

interface Props { splits: SplitStat[] }

/** Speed per interval in m/s; only intervals with an exactly known distance are shown. */
export function VelocityChart({ splits }: Props) {
  const { t } = useTranslation();
  const series = t('stats.speedSeries');
  const data = splits
    .filter(s => s.speed !== undefined)
    .map(s => ({ segment: s.label, [series]: Number(s.speed!.toFixed(2)) }));

  if (data.length === 0) {
    return <Text size="sm" c="dimmed">{t('stats.speedNeedsCourse')}</Text>;
  }
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>{t('stats.speedTitle')}</Text>
      <BarChart h={220} data={data} dataKey="segment" unit={` ${t('stats.speed')}`}
        series={[{ name: series, color: 'blue' }]} tickLine="x" />
    </Stack>
  );
}
