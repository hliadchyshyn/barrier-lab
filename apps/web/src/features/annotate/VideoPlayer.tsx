import { useEffect, useState, type ReactNode } from 'react';
import { ActionIcon, Alert, Group, Text, Slider, SegmentedControl, Stack } from '@mantine/core';
import { IconPlayerPlay, IconPlayerPause, IconZoomReset } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useVideoPlayer } from './useVideoPlayer';
import { useVideoGestures } from './useVideoGestures';
import { formatTime } from '../../lib/compute';

interface Props {
  src: string | null;
  onTimeChange?: (t: number) => void;
  onDurationChange?: (d: number) => void;
  videoElRef?: React.RefObject<HTMLVideoElement | null>;
  fps?: number;
  overlay?: ReactNode; // drawn over the video, zoomed together with it
}

export function VideoPlayer({ src, onTimeChange, onDurationChange, videoElRef, fps, overlay }: Props) {
  const { t } = useTranslation();
  const { videoRef, currentTime, duration, playing, playbackRate,
          togglePlay, seekTo, stepFrames, changeRate } = useVideoPlayer(src, videoElRef, fps);
  const { boxRef, zoom, resetZoom } = useVideoGestures(stepFrames, togglePlay);
  const [unplayable, setUnplayable] = useState(false);

  useEffect(() => setUnplayable(false), [src]);

  useEffect(() => {
    if (duration > 0) onDurationChange?.(duration);
  }, [duration, onDurationChange]);

  const zoomed = zoom.scale > 1;

  return (
    <Stack gap={4}>
      <div ref={boxRef} style={{ position: 'relative', overflow: 'hidden', borderRadius: 8, background: '#000', touchAction: 'none' }}>
        <div style={{
          position: 'relative',
          transform: zoomed ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined,
        }}>
          <video
            ref={videoRef}
            src={src ?? undefined}
            playsInline
            style={{ display: 'block', width: '100%', maxHeight: '45vh', objectFit: 'contain' }}
            onTimeUpdate={() => onTimeChange?.(videoRef.current?.currentTime ?? 0)}
            onSeeked={() => onTimeChange?.(videoRef.current?.currentTime ?? 0)}
            onError={() => setUnplayable(true)}
            onLoadedMetadata={e => e.currentTarget.videoWidth === 0 && setUnplayable(true)}
          />
          {overlay}
        </div>
        {zoomed && (
          <ActionIcon pos="absolute" top={6} right={6} variant="filled" color="dark" size="lg"
            onClick={resetZoom} aria-label={t('annotate.zoomReset')}>
            <IconZoomReset size={18} />
          </ActionIcon>
        )}
      </div>
      {unplayable && (
        <Alert color="red" variant="light" p="xs">
          <Text size="sm">{t('annotate.videoUnplayable')}</Text>
        </Alert>
      )}
      <Slider
        value={duration ? (currentTime / duration) * 100 : 0}
        onChange={v => seekTo((v / 100) * duration)}
        label={null}
        size="sm"
        aria-label={t('annotate.seek')}
      />
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon onClick={togglePlay} variant="filled" size="lg" aria-label={t('annotate.playPause')}>
            {playing ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />}
          </ActionIcon>
          <Text size="sm" c="dimmed" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
            {formatTime(currentTime)} / {formatTime(duration)}
          </Text>
        </Group>
        <SegmentedControl
          size="xs"
          value={String(playbackRate)}
          onChange={v => changeRate(Number(v))}
          data={['0.25', '0.5', '1', '2'].map(v => ({ label: `${v}×`, value: v }))}
        />
      </Group>
    </Stack>
  );
}
