import { ActionIcon, Button, Group, Loader, Progress, SegmentedControl, Stack, Text } from '@mantine/core';
import { IconSearch, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';
import { PoseAnglesTable } from './PoseOverlay';
import type { usePose } from './usePose';

type Pose = ReturnType<typeof usePose>;

interface Props {
  pose: Pose;
  videoReady: boolean;
  angles: Pose['angles'];
  phase: Pose['phase'];
  canDetectHurdles: boolean;
  onAnalyzeFrame: () => void;
  onAnalyzeVideo: () => void;
  onDetectHurdles: () => void;
}

export function PosePanel({ pose, videoReady, angles, phase, canDetectHurdles, onAnalyzeFrame, onAnalyzeVideo, onDetectHurdles }: Props) {
  const { t } = useTranslation();
  const busy = pose.loading || pose.isAnalyzingVideo;
  const ready = pose.videoFrames.length > 0 && !pose.isAnalyzingVideo;
  return (
    <Stack gap="sm">
      <FixedCameraNotice />
      {pose.isAnalyzingVideo && (
        <Stack gap={4}>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">{t('annotate.analyzingVideo')} {Math.round(pose.analysisProgress * 100)}%</Text>
            <ActionIcon size="sm" variant="subtle" color="red" onClick={pose.cancelAnalysis} aria-label={t('common.cancel')}>
              <IconX size={14} />
            </ActionIcon>
          </Group>
          <Progress value={pose.analysisProgress * 100} animated size="sm" />
        </Stack>
      )}

      <Group gap="xs" wrap="wrap">
        <Button size="sm" variant="default" leftSection={pose.loading ? <Loader size="xs" /> : undefined}
          onClick={onAnalyzeFrame} disabled={!videoReady || busy}>
          {pose.loading ? t('annotate.loadingModel') : t('annotate.analyzeFrame')}
        </Button>
        <Button size="sm" leftSection={pose.isAnalyzingVideo ? <Loader size="xs" /> : undefined}
          onClick={onAnalyzeVideo} disabled={!videoReady || busy}>
          {t('annotate.analyzeVideo')}
        </Button>
        {ready && canDetectHurdles && (
          <Button size="sm" color="orange" variant="light" leftSection={<IconSearch size={14} />} onClick={onDetectHurdles}>
            {t('annotate.detectHurdles')}
          </Button>
        )}
      </Group>
      {ready && <Text size="xs" c="green">{t('annotate.analysisReady', { count: pose.videoFrames.length })}</Text>}

      {pose.videoAthletesCount > 1 && (
        <Group gap="xs" align="center">
          <Text size="xs" c="dimmed">{t('annotate.selectAthlete')}</Text>
          <SegmentedControl size="xs" defaultValue="0" onChange={v => pose.selectVideoAthlete(Number(v))}
            data={Array.from({ length: pose.videoAthletesCount }, (_, i) => ({ label: `${t('annotate.lane')} ${i + 1}`, value: String(i) }))} />
        </Group>
      )}

      {pose.allLandmarks && pose.allLandmarks.length > 1 && (
        <Group gap="xs" align="center">
          <Text size="xs" c="dimmed">{t('annotate.athlete')}</Text>
          <SegmentedControl size="xs" value={String(pose.selectedPoseIdx)} onChange={v => pose.selectPose(Number(v))}
            data={pose.allLandmarks.map((_, i) => ({ label: `${i + 1}`, value: String(i) }))} />
        </Group>
      )}

      {pose.error && <Text size="xs" c="red">{pose.error}</Text>}
      <PoseAnglesTable angles={angles} phase={phase} />
    </Stack>
  );
}
