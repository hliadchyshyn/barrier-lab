import { LineChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { ShotTrendPoint } from '../../lib/shotput';

/** v0 and result (with the forecast) per shot put attempt. */
export function ShotTrend({ points }: { points: ShotTrendPoint[] }) {
  const { t } = useTranslation();
  const v0 = t('shot.v0'), result = t('shot.resultShort'), forecast = t('shot.forecast');
  const speed = points.filter(p => p.v0 !== null).map(p => ({ label: p.label, [v0]: Number(p.v0!.toFixed(2)) }));
  const dist = points.map(p => ({
    label: p.label,
    [result]: p.result === null ? null : Number(p.result.toFixed(2)),
    [forecast]: p.forecast === null ? null : Number(p.forecast.toFixed(2)),
  }));
  return (
    <Stack gap="md">
      {speed.length >= 2 && (
        <Stack gap={4}>
          <Text fw={600}>{t('shot.trendV0')}</Text>
          <LineChart h={180} data={speed} dataKey="label" curveType="linear" unit={` ${t('stats.speed')}`} series={[{ name: v0, color: 'red.6' }]} />
        </Stack>
      )}
      <Stack gap={4}>
        <Text fw={600}>{t('shot.trendResult')}</Text>
        <LineChart h={200} data={dist} dataKey="label" curveType="linear" unit={` ${t('unit.m')}`} connectNulls withLegend
          series={[{ name: result, color: 'blue.6' }, { name: forecast, color: 'gray.6' }]} />
      </Stack>
    </Stack>
  );
}
