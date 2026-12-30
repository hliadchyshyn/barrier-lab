import { useState, useEffect, useRef } from 'react';
import { Center, Loader, Stack, Title, Select, Group, Text, Divider } from '@mantine/core';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import { computeStats, computeDelta } from '../../lib/compute';
import { loadVideoUrl } from '../../lib/videoStorage';
import { api } from '../../lib/apiClient';
import { DeltaTable } from './DeltaTable';
import { OverlayChart } from './OverlayChart';
import { SyncedVideoPlayers } from './SyncedVideoPlayers';
import { commonEvents } from '../../lib/compareSync';
import { eventKey } from '../../lib/eventSlots';
import { slotShortLabel } from '../annotate/SlotChips';
import { resolveCourse } from '../../lib/course';
import type { Run } from '../../types';

/** Sessions often share a name: the date tells them apart. */
const optionLabel = (r: Run) => `${r.name}, ${r.date}`;

async function fetchVideoSrc(runId: string): Promise<string | null> {
  const opfs = await loadVideoUrl(runId);
  if (opfs) return opfs;
  try {
    const { url } = await api.get<{ url: string }>(`/api/runs/${runId}/video-url`);
    return url;
  } catch {
    return null;
  }
}

function revokeBlobUrl(url: string | null) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}

export function ComparePage() {
  const { t } = useTranslation();
  const { runs, loaded, loadAll } = useRunsStore();
  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);
  const [params, setParams] = useSearchParams();
  const idA = params.get('a'), idB = params.get('b');
  const select = (a: string | null, b: string | null) => setParams({ ...(a ? { a } : {}), ...(b ? { b } : {}) }, { replace: true });
  const [srcA, setSrcA] = useState<string | null>(null);
  const [srcB, setSrcB] = useState<string | null>(null);
  const ownedA = useRef<string | null>(null);
  const ownedB = useRef<string | null>(null);

  const runA = runs.find(r => r.id === idA);
  const runB = runs.find(r => r.id === idB);
  const options = runs.map(r => ({ value: r.id, label: optionLabel(r) }));
  // Only sessions of the same type are comparable
  const optionsB = runs.filter(r => r.id !== idA && (!runA || r.kind === runA.kind)).map(r => ({ value: r.id, label: optionLabel(r) }));
  const syncEvents = runA && runB ? commonEvents(runA.events, runB.events) : [];
  const [syncChoice, setSyncChoice] = useState<string | null>(null);
  const syncKey = syncEvents.some(e => eventKey(e) === syncChoice) ? syncChoice : syncEvents[0] ? eventKey(syncEvents[0]) : null;

  const statsA = runA ? computeStats(runA) : null;
  const statsB = runB ? computeStats(runB) : null;
  const deltas = statsA && statsB ? computeDelta(statsA, statsB) : [];

  useEffect(() => {
    if (!idA) {
      revokeBlobUrl(ownedA.current);
      ownedA.current = null;
      setSrcA(null);
      return;
    }
    let cancelled = false;
    fetchVideoSrc(idA).then(url => {
      if (cancelled) { revokeBlobUrl(url); return; }
      revokeBlobUrl(ownedA.current);
      ownedA.current = url?.startsWith('blob:') ? url : null;
      setSrcA(url);
    });
    return () => { cancelled = true; };
  }, [idA]);

  useEffect(() => {
    if (!idB) {
      revokeBlobUrl(ownedB.current);
      ownedB.current = null;
      setSrcB(null);
      return;
    }
    let cancelled = false;
    fetchVideoSrc(idB).then(url => {
      if (cancelled) { revokeBlobUrl(url); return; }
      revokeBlobUrl(ownedB.current);
      ownedB.current = url?.startsWith('blob:') ? url : null;
      setSrcB(url);
    });
    return () => { cancelled = true; };
  }, [idB]);

  useEffect(() => () => {
    revokeBlobUrl(ownedA.current);
    revokeBlobUrl(ownedB.current);
  }, []);

  if (!loaded) return <Center p="xl"><Loader /></Center>;

  return (
    <Stack>
      <Title order={2}>{t('compare.title')}</Title>
      <Group align="flex-end" grow wrap="wrap">
        <Select label={t('compare.runA')} placeholder={t('compare.selectRun')} data={options}
          value={idA} style={{ minWidth: 140 }}
          onChange={v => select(v, v === idB || runs.find(r => r.id === v)?.kind !== runB?.kind ? null : idB)} />
        <Select label={t('compare.runB')} placeholder={t('compare.selectRun')} data={optionsB}
          value={idB} onChange={v => select(idA, v)} style={{ minWidth: 140 }} />
      </Group>

      {runA && runB ? (
        <>
          {syncEvents.length > 0 && (
            <Select label={t('compare.syncOn')} data={syncEvents.map(e => ({ value: eventKey(e), label: slotShortLabel(e, t, resolveCourse(runA)?.marks) }))}
              value={syncKey} onChange={setSyncChoice} allowDeselect={false} maw={260} />
          )}
          <SyncedVideoPlayers runA={runA} runB={runB} srcA={srcA} srcB={srcB} syncKey={syncKey} />
          <Divider />
          {deltas.length > 0 ? (
            <>
              <Text size="sm" c="dimmed">{t('compare.deltaHint')}</Text>
              <OverlayChart deltas={deltas} nameA={optionLabel(runA)} nameB={optionLabel(runB)} />
              <DeltaTable deltas={deltas} />
            </>
          ) : (
            <Text c="dimmed" size="sm">{t('compare.annotatePrompt')}</Text>
          )}
        </>
      ) : (
        <Text c="dimmed">{t('compare.selectPrompt')}</Text>
      )}
    </Stack>
  );
}
