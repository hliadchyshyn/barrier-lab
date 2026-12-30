import { useState } from 'react';
import { Button, Stack } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import type { Run } from '../../types';
import { ShotSetup, useShotSetup } from './ShotSetup';
import { slotsFor } from '../../lib/eventSlots';

/** Changes technique, hand, shot mass and result; marked events keep their times, their legs follow the new hand. */
export function EditShotModal({ run, onDone }: { run: Run; onDone: () => void }) {
  const { t } = useTranslation();
  const updateRun = useRunsStore(s => s.updateRun);
  const setup = useShotSetup(run.shot);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!setup.choice) return;
    setSaving(true);
    try {
      const slots = slotsFor({ ...run, shot: setup.choice });
      const events = run.events.map(e => {
        const s = slots.find(x => x.event.type === e.type);
        if (!s) return e;
        const { foot: _old, ...rest } = e;
        return s.event.foot ? { ...rest, foot: s.event.foot } : rest;
      });
      await updateRun(run.id, { shot: setup.choice, events });
      onDone();
    } catch (e) {
      notifications.show({ color: 'red', message: e instanceof Error ? e.message : t('settings.saveFailed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack>
      <ShotSetup setup={setup} showFilmingHint={false} />
      <Button disabled={!setup.choice} loading={saving} onClick={save}>{t('settings.save')}</Button>
    </Stack>
  );
}
