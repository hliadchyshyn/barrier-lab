import { BarChart } from '@mantine/charts';
import { Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { splitLabel } from '../../lib/compute';

interface Props { ratios: { label: string; ratio: number }[] }

export function SegmentRatioChart({ ratios }: Props) {
  const { t } = useTranslation();
  const series = t('analytics.share.series');
  const data = ratios.map(r => ({
    segment: splitLabel(r.label, t('event.start'), t('event.finish')),
    [series]: Number((r.ratio * 100).toFixed(2)),
  }));

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('analytics.share.title')}</Text>
      <BarChart
        h={220}
        data={data}
        dataKey="segment"
        series={[{ name: series, color: 'violet' }]}
        tickLine="x"
        tooltipProps={{
          allowEscapeViewBox: { x: false, y: true },
          wrapperStyle: { zIndex: 100 },
          position: { y: -80 },
          cursor: { fill: 'rgba(255,255,255,0.05)' },
        }}
      />
    </Stack>
  );
}
