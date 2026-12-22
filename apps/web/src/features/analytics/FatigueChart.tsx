import { BarChart } from '@mantine/charts';
import { Stack, Text, Badge, Group } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface Props {
  firstHalfAvg: number;
  secondHalfAvg: number;
  fatigueIndex: number;
}

export function FatigueChart({ firstHalfAvg, secondHalfAvg, fatigueIndex }: Props) {
  const { t } = useTranslation();
  const series = t('analytics.fatigue.avgSplit');
  const data = [
    { half: t('analytics.fatigue.firstHalf'),  [series]: Number(firstHalfAvg.toFixed(3)) },
    { half: t('analytics.fatigue.secondHalf'), [series]: Number(secondHalfAvg.toFixed(3)) },
  ];
  const label = t(`analytics.fatigue.${fatigueIndex > 1.03 ? 'fading' : fatigueIndex < 0.97 ? 'strong' : 'even'}`);
  const color = fatigueIndex > 1.03 ? 'red' : fatigueIndex < 0.97 ? 'green' : 'blue';

  return (
    <Stack gap="xs">
      <Group>
        <Text fw={600}>{t('analytics.fatigue.title')}</Text>
        <Badge color={color} tt="none">{label} — {t('analytics.fatigue.index')}: {fatigueIndex.toFixed(3)}</Badge>
      </Group>
      <BarChart h={180} data={data} dataKey="half"
        series={[{ name: series, color: 'blue' }]} tickLine="x" />
    </Stack>
  );
}
