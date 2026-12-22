import { ActionIcon, Alert, Button, Group, Loader, Progress, RangeSlider, SegmentedControl, Slider, Stack, Text } from '@mantine/core';
import { IconSearch, IconUserSearch, IconX, IconShoe } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';
import { MIN_CONTACT_FPS } from '../../lib/contacts';
import { KinematicsTable } from './KinematicsTable';
import { PoseAnglesTable } from './PoseOverlay';
import { POSE_MODELS, type PoseModel } from './pose/protocol';
import type { FrameAnalysis, usePose } from './usePose';

type Pose = ReturnType<typeof usePose>;

interface Props {
  pose: Pose;
  videoReady: boolean;
  duration: number;
  currentTime: number;
  range: [number, number];
  onRangeChange: (r: [number, number]) => void;
  frame: FrameAnalysis | null;
  canDetectHurdles: boolean;
  onAnalyze: () => void;
  onDetectHurdles: () => void;
  onAddContacts: () => void;
}

export function PosePanel({ pose, videoReady, duration, currentTime, range, onRangeChange, frame, canDetectHurdles, onAnalyze, onDetectHurdles, onAddContacts }: Props) {
  const { t } = useTranslation();
  const busy = pose.isAnalyzingVideo;
  const ready = pose.videoFrames.length > 0 && !busy;
  const fps = Math.round(pose.fps);
  return (
    <Stack gap="sm">
      <FixedCameraNotice />

      <Group gap="xs" wrap="nowrap">
        <Text size="xs" c="dimmed">{t('pose.model')}</Text>
        <SegmentedControl size="xs" value={pose.model} onChange={v => pose.setModel(v as PoseModel)} disabled={busy}
          data={POSE_MODELS.map(m => ({ value: m, label: m[0].toUpperCase() + m.slice(1) }))} />
      </Group>

      <Stack gap={4}>
        <Text size="xs" c="dimmed">{t('pose.range', { from: range[0].toFixed(2), to: range[1].toFixed(2) })}</Text>
        <RangeSlider min={0} max={Math.max(duration, 0.1)} step={0.01} minRange={0.1} value={range} onChange={onRangeChange}
          label={v => v.toFixed(2)} disabled={busy || !duration} />
        <Group gap="xs">
          <Button size="compact-sm" variant="default" disabled={busy} onClick={() => onRangeChange([Math.min(currentTime, range[1] - 0.1), range[1]])}>
            {t('pose.rangeStartHere')}
          </Button>
          <Button size="compact-sm" variant="default" disabled={busy} onClick={() => onRangeChange([range[0], Math.max(currentTime, range[0] + 0.1)])}>
            {t('pose.rangeEndHere')}
          </Button>
        </Group>
      </Stack>

      {busy ? (
        <Stack gap={4}>
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              {pose.isLoadingModel ? t('annotate.loadingModel') : `${t('annotate.analyzingVideo')} ${Math.round(pose.analysisProgress * 100)}%`}
            </Text>
            <ActionIcon size="sm" variant="subtle" color="red" onClick={pose.cancelAnalysis} aria-label={t('common.cancel')}>
              <IconX size={14} />
            </ActionIcon>
          </Group>
          <Progress value={pose.analysisProgress * 100} animated size="sm" />
        </Stack>
      ) : (
        <Button size="sm" leftSection={pose.isLoadingModel ? <Loader size="xs" /> : undefined} onClick={onAnalyze} disabled={!videoReady || !duration}>
          {t('pose.analyzeRange')}
        </Button>
      )}

      {ready && (
        <Text size="xs" c="green">
          {t('pose.summary', { count: pose.videoFrames.length, fps })}{pose.delegate ? ` · ${pose.delegate}` : ''}
        </Text>
      )}
      {ready && pose.fallback && <Text size="xs" c="dimmed">{t('pose.fallback')}</Text>}
      {ready && fps > 0 && fps < MIN_CONTACT_FPS && <Alert color="yellow" p="xs"><Text size="xs">{t('pose.lowFps', { fps })}</Text></Alert>}
      {pose.error && <Text size="xs" c="red">{pose.error === 'noPose' ? t('pose.noPose') : pose.error}</Text>}

      <Text size="xs" fw={500}>{t('pose.cutoff', { hz: pose.cutoffHz })}</Text>
      <Slider min={4} max={12} step={1} value={pose.cutoffHz} onChange={pose.setCutoffHz} marks={[{ value: 6 }, { value: 8 }]} />

      {ready && (
        <Group gap="xs" wrap="wrap">
          {pose.hasManyAthletes && (
            <Button size="sm" variant={pose.picking ? 'filled' : 'default'} leftSection={<IconUserSearch size={14} />}
              onClick={() => pose.setPicking(!pose.picking)}>
              {t('pose.wrongAthlete')}
            </Button>
          )}
          {pose.anchors > 1 && (
            <Button size="sm" variant="subtle" color="gray" onClick={pose.resetPicks}>{t('pose.resetPicks', { count: pose.anchors })}</Button>
          )}
          {pose.contacts.length > 0 && (
            <Button size="sm" variant="light" color="grape" leftSection={<IconShoe size={14} />} onClick={onAddContacts}>
              {t('pose.addContacts', { count: pose.contacts.length })}
            </Button>
          )}
          {canDetectHurdles && (
            <Button size="sm" color="orange" variant="light" leftSection={<IconSearch size={14} />} onClick={onDetectHurdles}>
              {t('annotate.detectHurdles')}
            </Button>
          )}
        </Group>
      )}
      {pose.picking && <Text size="xs" c="blue">{t('pose.tapAthlete')}</Text>}

      <KinematicsTable kinematics={frame?.kinematics ?? null} />
      {canDetectHurdles && <PoseAnglesTable angles={frame?.angles ?? null} phase={frame?.phase ?? null} />}
    </Stack>
  );
}
