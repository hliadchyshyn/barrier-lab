import { Stack, Title, Select, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import { computeTrends } from '../../lib/analytics';
import { TotalTimeTrend } from './TotalTimeTrend';
import { HurdleSplitTrend } from './HurdleSplitTrend';
import { ConsistencyTrend } from './ConsistencyTrend';
import { FatigueTrend } from './FatigueTrend';
import { DISCIPLINE_PRESETS } from '../../types';
import type { Discipline } from '../../types';
import { shotTrend } from '../../lib/shotput';
import { timeScale } from '../../lib/sprint';
import { ShotTrend } from './ShotTrend';

const SHOTPUT = 'shotput';

export function TrendsPage() {
  const { runs, loaded, loadAll } = useRunsStore();
  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);
  const { t } = useTranslation();
  const [discipline, setDiscipline] = useState<Discipline | typeof SHOTPUT>('110m-hurdles');
  const shot = discipline === SHOTPUT;
  const filtered = runs.filter(r => r.kind !== SHOTPUT && r.discipline === discipline && r.events.some(e => e.type === 'finish'));
  const shotPoints = shot ? shotTrend(runs, timeScale) : [];
  const points = computeTrends(filtered);

  return (
    <Stack>
      <Title order={2}>{t('trends.title')}</Title>
      <Select
        label={t('trends.discipline')}
        value={discipline}
        onChange={v => setDiscipline(v as Discipline)}
        data={[
          ...Object.keys(DISCIPLINE_PRESETS).map(k => ({ value: k, label: t(`discipline.${k}`) })),
          { value: SHOTPUT, label: t('kind.shotput') },
        ]}
        style={{ maxWidth: 280 }}
      />
      {shot && (shotPoints.length < 2 ? <Text c="dimmed">{t('trends.empty')}</Text> : <ShotTrend points={shotPoints} />)}
      {!shot && filtered.length < 2 && (
        <Text c="dimmed">{t('trends.empty')}</Text>
      )}
      {!shot && filtered.length >= 2 && (
        <>
          <TotalTimeTrend points={points} />
          <HurdleSplitTrend points={points} />
          <ConsistencyTrend points={points} />
          <FatigueTrend points={points} />
        </>
      )}
    </Stack>
  );
}
