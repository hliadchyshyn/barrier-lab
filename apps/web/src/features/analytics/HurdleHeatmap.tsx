import { Box, Text, Tooltip, Group, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { EQUAL_TIME_S } from '../../lib/compute';
import type { SplitStat } from '../../types';

interface Props { splits: SplitStat[] }

// Dark enough at both ends for white text (≥ 4.5:1): green rgb(0,130,55) to red rgb(200,0,55)
function interpolateColor(ratio: number): string {
  const r = Math.round(ratio * 200);
  const g = Math.round((1 - ratio) * 130);
  return `rgb(${r},${g},55)`;
}

export function HurdleHeatmap({ splits }: Props) {
  const { t } = useTranslation();
  const interSplits = splits.filter(s => s.isInterHurdle);
  if (interSplits.length === 0) return null;
  const min = Math.min(...interSplits.map(s => s.duration));
  const max = Math.max(...interSplits.map(s => s.duration));
  const range = max - min;

  return (
    <Stack gap="xs">
      <Text fw={600}>{t('analytics.heatmap.title')}</Text>
      <Group gap={6}>
        {interSplits.map(s => {
          const ratio = range < EQUAL_TIME_S ? 0 : (s.duration - min) / range;
          return (
            <Tooltip key={s.label} label={`${s.label}: ${s.duration.toFixed(3)} ${t('unit.s')}`}>
              <Box w={44} h={44} style={{ background: interpolateColor(ratio), borderRadius: 6, cursor: 'default' }}>
                <Text ta="center" size="xs" c="white" fw={700} pt={4}>{s.label.split('→')[0]}</Text>
                <Text ta="center" size="xs" c="white">{s.duration.toFixed(2)}</Text>
              </Box>
            </Tooltip>
          );
        })}
      </Group>
      <Group gap="xs">
        <Box w={12} h={12} style={{ background: interpolateColor(0), borderRadius: 2 }} />
        <Text size="xs">{t('analytics.heatmap.fast')}</Text>
        <Box w={12} h={12} style={{ background: interpolateColor(1), borderRadius: 2 }} />
        <Text size="xs">{t('analytics.heatmap.slow')}</Text>
      </Group>
    </Stack>
  );
}
