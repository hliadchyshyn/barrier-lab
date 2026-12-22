import { Paper, Text, Title, Stack, RingProgress, Group } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface Props { score: number }

export function RhythmGauge({ score }: Props) {
  const { t } = useTranslation();
  const color = score >= 90 ? 'green' : score >= 75 ? 'blue' : score >= 60 ? 'yellow' : 'red';
  const level = score >= 90 ? 'elite' : score >= 75 ? 'good' : score >= 60 ? 'moderate' : 'high';

  return (
    <Paper withBorder p="md" radius="md">
      <Group justify="center" gap="xl">
        <RingProgress
          size={120}
          thickness={12}
          sections={[{ value: score, color }]}
          label={<Text ta="center" fw={700} size="xl">{score.toFixed(0)}</Text>}
        />
        <Stack gap={4}>
          <Title order={4}>{t('analytics.rhythm.title')}</Title>
          <Text size="sm" c="dimmed">{t(`analytics.rhythm.${level}`)}</Text>
          <Text size="xs" c="dimmed">{t('analytics.rhythm.hint')}</Text>
        </Stack>
      </Group>
    </Paper>
  );
}
