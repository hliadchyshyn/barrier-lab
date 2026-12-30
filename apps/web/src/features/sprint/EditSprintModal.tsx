import { useState } from 'react';
import { Button, Stack } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import type { Run } from '../../types';
import { SprintSetup, useSprintSetup } from './SprintSetup';

interface Props {
  run: Run;
  onDone: () => void;
}

/** Changes distance, marks, start type and athlete data; marks beyond the new list lose their distance. */
export function EditSprintModal({ run, onDone }: Props) {
  const { t } = useTranslation();
  const updateRun = useRunsStore(s => s.updateRun);
  const setup = useSprintSetup(run.course, run.calibration);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!setup.choice) return;
    setSaving(true);
    try {
      await updateRun(run.id, { course: setup.choice.course, calibration: setup.choice.calibration });
      onDone();
    } catch (e) {
      notifications.show({ color: 'red', message: e instanceof Error ? e.message : t('settings.saveFailed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack>
      <SprintSetup setup={setup} />
      <Button disabled={!setup.choice} loading={saving} onClick={save}>{t('settings.save')}</Button>
    </Stack>
  );
}
