import { useState } from 'react';
import { ActionIcon, Badge, Button, Group, Stack, Text, Tooltip } from '@mantine/core';
import { IconChevronLeft, IconChevronRight, IconVolume } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { AnalysisEvent, CourseSpec } from '../../types';
import { findGunshotInVideo } from '../../lib/gunshot';

interface Props {
  course: CourseSpec;
  events: AnalysisEvent[];
  currentTime: number;
  videoSrc: string | null;
  onMark: (event: AnalysisEvent) => void;
  onUndo: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onSeek: (time: number) => void;
}

/** Mode A: the user steps to the frame where the pelvis crosses each cone and taps the big button. */
export function SprintControls({ course, events, currentTime, videoSrc, onMark, onUndo, onStepBack, onStepForward, onSeek }: Props) {
  const { t } = useTranslation();
  const [searching, setSearching] = useState(false);
  const [audioMsg, setAudioMsg] = useState<string | null>(null);
  const flying = course.startType === 'flying';
  const hasStart = events.some(e => e.type === 'start');
  const hasFirstMove = events.some(e => e.type === 'first-move');
  const marked = new Set(events.filter(e => e.type === 'mark').map(e => e.markIndex));
  const next = course.marks.findIndex((_, i) => !marked.has(i));

  const findGun = async () => {
    if (!videoSrc) return;
    setSearching(true);
    setAudioMsg(null);
    try {
      const time = await findGunshotInVideo(videoSrc);
      if (time === null) {
        setAudioMsg(t('sprint.gunNotFound'));
      } else {
        onMark({ type: 'start', videoTime: time, source: 'auto' });
        onSeek(time);
        setAudioMsg(t('sprint.gunFound', { time: time.toFixed(3) }));
      }
    } catch {
      setAudioMsg(t('sprint.gunError'));
    } finally {
      setSearching(false);
    }
  };

  return (
    <Stack gap="sm">
      <Button size="lg" color="teal" disabled={next < 0}
        onClick={() => onMark({ type: 'mark', markIndex: next, videoTime: currentTime })}>
        {next >= 0 ? t('sprint.markAt', { m: course.marks[next] }) : t('sprint.allMarked')}
      </Button>

      <Group gap="xs" wrap="wrap">
        {!flying && (
          <Button size="sm" color="green" variant="light" disabled={hasStart}
            onClick={() => onMark({ type: 'start', videoTime: currentTime })}>
            {t('sprint.markGun')}
          </Button>
        )}
        {!flying && (
          <Button size="sm" variant="light" leftSection={<IconVolume size={16} />} disabled={hasStart || !videoSrc}
            loading={searching} onClick={findGun}>
            {t('sprint.findGun')}
          </Button>
        )}
        {!flying && (
          <Tooltip label={t('sprint.firstMoveHint')} withArrow multiline w={260}>
            <Button size="sm" variant="default" disabled={hasFirstMove}
              onClick={() => onMark({ type: 'first-move', videoTime: currentTime })}>
              {t('sprint.markFirstMove')}
            </Button>
          </Tooltip>
        )}
        <Button size="sm" variant="subtle" disabled={events.length === 0} onClick={onUndo}>
          {t('annotate.undo')}
        </Button>
      </Group>
      {audioMsg && <Text size="xs" c="dimmed">{audioMsg}</Text>}

      <Group gap="xs" align="center">
        <ActionIcon variant="default" size="lg" onClick={onStepBack} aria-label={t('annotate.stepBack')}>
          <IconChevronLeft size={18} />
        </ActionIcon>
        <ActionIcon variant="default" size="lg" onClick={onStepForward} aria-label={t('annotate.stepForward')}>
          <IconChevronRight size={18} />
        </ActionIcon>
        {course.marks.map((m, i) => (
          <Badge key={i} color={marked.has(i) ? 'teal' : 'gray'} variant="dot" size="sm" tt="none">{m}</Badge>
        ))}
      </Group>
    </Stack>
  );
}
