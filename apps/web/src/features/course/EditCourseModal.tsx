import { useState } from 'react';
import { Button, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import type { Run } from '../../types';
import { CourseSetup, useCourseSetup } from './CourseSetup';

interface Props {
  run: Run;
  onDone: () => void;
}

/** Modal body that changes a run's course; events are kept, only distances (and speeds) change. */
export function EditCourseModal({ run, onDone }: Props) {
  const { t } = useTranslation();
  const updateRun = useRunsStore(s => s.updateRun);
  const setup = useCourseSetup(run.discipline, run.course);
  const [saving, setSaving] = useState(false);
  const { choice } = setup;
  const marked = run.events.filter(e => e.type === 'hurdle').length;

  const save = async () => {
    if (!choice) return;
    setSaving(true);
    try {
      await updateRun(run.id, {
        discipline: choice.discipline,
        course: choice.course,
        hurdleCount: choice.course.hurdleCount,
        kind: choice.course.hurdleCount > 0 ? 'hurdles' : 'sprint',
      });
      onDone();
    } catch (e) {
      notifications.show({ color: 'red', message: e instanceof Error ? e.message : t('course.saveFailed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack>
      <CourseSetup setup={setup} />
      {choice && marked > choice.course.hurdleCount && (
        <Text size="xs" c="orange">{t('course.fewerHurdlesWarning', { marked })}</Text>
      )}
      <Button disabled={!choice} loading={saving} onClick={save}>{t('course.save')}</Button>
    </Stack>
  );
}
