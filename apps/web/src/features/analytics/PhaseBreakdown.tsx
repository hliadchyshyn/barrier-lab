import { Box, Group, Text, Tooltip, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { PhaseRatios } from '../../lib/analytics';

interface Props { ratios: PhaseRatios }

function PhaseBar({ label, ratio, color }: { label: string; ratio: number; color: string }) {
  return (
    <Tooltip label={`${label}: ${(ratio * 100).toFixed(1)}%`}>
      <Box h="100%" style={{ flex: ratio, background: color, minWidth: 30 }} />
    </Tooltip>
  );
}

export function PhaseBreakdown({ ratios }: Props) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Text fw={600}>{t('analytics.phase.title')}</Text>
      <Box h={36} style={{ display: 'flex', borderRadius: 6, overflow: 'hidden' }}>
        <PhaseBar label={t('analytics.phase.start')}  ratio={ratios.start}  color="var(--mantine-color-green-5)" />
        <PhaseBar label={t('analytics.phase.race')}   ratio={ratios.race}   color="var(--mantine-color-blue-5)" />
        <PhaseBar label={t('analytics.phase.finish')} ratio={ratios.finish} color="var(--mantine-color-orange-5)" />
      </Box>
      <Group gap="md">
        {([['startShort', ratios.start, 'green'], ['raceShort', ratios.race, 'blue'], ['finish', ratios.finish, 'orange']] as const)
          .map(([key, ratio, color]) => (
            <Group key={key} gap={4}>
              <Box w={12} h={12} bg={`${color}.5`} style={{ borderRadius: 2 }} />
              <Text size="xs">{t(`analytics.phase.${key}`)}: {(ratio * 100).toFixed(1)}%</Text>
            </Group>
          ))}
      </Group>
    </Stack>
  );
}
