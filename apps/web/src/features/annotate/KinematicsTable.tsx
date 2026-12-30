import { Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Kinematics } from '../../lib/poseMath';
import { InfoTitle } from '../stats/MetricList';

const JOINTS = ['hip', 'knee', 'ankle', 'shoulder', 'elbow'] as const;
const SEGMENTS = ['trunk', 'thigh', 'shank', 'upperArm', 'foot'] as const;

// TODO: джерело — no reference ranges yet, so values are shown without a good/bad judgement
export function KinematicsTable({ kinematics }: { kinematics: Kinematics | null }) {
  const { t } = useTranslation();
  if (!kinematics) return null;
  const cell = (label: string, value: number) => (
    <Stack key={label} gap={0}>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text size="sm" fw={600}>{Math.round(value)}°</Text>
    </Stack>
  );
  return (
    <Paper withBorder p="xs" radius="md">
      <InfoTitle order={5} info={<>{t('pose.jointsHint')}<br /><br />{t('pose.segmentsHint')}</>}>{t('pose.nearSide', { side: t(`pose.side.${kinematics.side}`) })}</InfoTitle>
      <Text size="xs" c="dimmed">{t('pose.joints')}</Text>
      <SimpleGrid cols={5} spacing={4} mb={6}>
        {JOINTS.map(j => cell(t(`pose.j.${j}`), kinematics.joints[j]))}
      </SimpleGrid>
      <Text size="xs" c="dimmed">{t('pose.segments')}</Text>
      <SimpleGrid cols={5} spacing={4}>
        {SEGMENTS.map(s => cell(t(`pose.s.${s}`), kinematics.segments[s]))}
      </SimpleGrid>
    </Paper>
  );
}
