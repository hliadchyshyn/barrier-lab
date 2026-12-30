import { Center, Loader, Stack, Title, Select, Text } from '@mantine/core';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import { computeTrends, trendKey } from '../../lib/analytics';
import { TotalTimeTrend } from './TotalTimeTrend';
import { HurdleSplitTrend } from './HurdleSplitTrend';
import { ConsistencyTrend } from './ConsistencyTrend';
import { FatigueTrend } from './FatigueTrend';
import { DISCIPLINE_PRESETS } from '../../types';
import { shotTrend } from '../../lib/shotput';
import { timeScale } from '../../lib/sprint';
import { runLabel } from '../dashboard/runLabel';
import { ShotTrend } from './ShotTrend';

const SHOTPUT = 'shotput';

export function TrendsPage() {
  const { runs, loaded, loadAll } = useRunsStore();
  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();

  if (!loaded) return <Center p="xl"><Loader /></Center>;

  // Standard events and shot put always; sprints and custom courses by the distances that exist
  const labels = new Map([
    ...Object.keys(DISCIPLINE_PRESETS).filter(k => k !== 'custom').map(k => [k, t(`discipline.${k}`)] as const),
    ...runs.filter(r => r.kind !== SHOTPUT).map(r => [trendKey(r), runLabel(r, t)] as const),
    [SHOTPUT, t('kind.shotput')] as const,
  ]);
  const wanted = params.get('discipline');
  const discipline = wanted && labels.has(wanted) ? wanted : runs[0] ? trendKey(runs[0]) : '110m-hurdles';
  const shot = discipline === SHOTPUT;
  const filtered = runs.filter(r => trendKey(r) === discipline && r.events.some(e => e.type === 'finish'));
  const shotPoints = shot ? shotTrend(runs, timeScale) : [];
  const points = shot ? [] : computeTrends(filtered);

  return (
    <Stack>
      <Title order={2}>{t('trends.title')}</Title>
      <Select
        label={t('trends.discipline')}
        value={discipline}
        allowDeselect={false}
        onChange={v => v && setParams({ discipline: v }, { replace: true })}
        data={[...labels].map(([value, label]) => ({ value, label }))}
        style={{ maxWidth: 280 }}
      />
      {shot && (shotPoints.length < 2 ? <Text c="dimmed">{t('trends.empty')}</Text> : <ShotTrend points={shotPoints} />)}
      {!shot && filtered.length < 2 && (
        <Text c="dimmed">{t('trends.empty')}</Text>
      )}
      {!shot && filtered.length >= 2 && (
        <>
          <TotalTimeTrend points={points} />
          {points.some(p => Object.keys(p.hurdleSplits).length > 0) && <HurdleSplitTrend key={discipline} points={points} />}
          <ConsistencyTrend points={points} />
          <FatigueTrend points={points} />
        </>
      )}
    </Stack>
  );
}
