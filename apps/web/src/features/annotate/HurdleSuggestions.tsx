import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Stack, Group, Text, Button, Badge, ActionIcon,
  Paper, Divider, NumberInput, Alert, Select,
} from '@mantine/core';
import { IconCheck, IconX, IconTarget, IconAlertTriangle } from '@tabler/icons-react';
import type { HurdleEvent } from '../../types';

interface Props {
  suggestedTimes: number[];
  hurdleCount: number;
  currentTime: number;
  fps: number;
  onAccept: (events: HurdleEvent[]) => void;
  onSeek: (time: number) => void;
  onDismiss: () => void;
}

type Status = 'pending' | 'accepted' | 'skipped';

export function HurdleSuggestions({
  suggestedTimes, hurdleCount, currentTime, fps, onAccept, onSeek, onDismiss,
}: Props) {
  const { t } = useTranslation();
  const [times, setTimes]     = useState<number[]>(suggestedTimes);
  // hurdleNumbers are 1-based, editable — default: sequential 1,2,3…
  const [hurdleNums, setNums] = useState<number[]>(suggestedTimes.map((_, i) => i + 1));
  const [statuses, setStatuses] = useState<Status[]>(suggestedTimes.map(() => 'pending'));

  const hasMissing = suggestedTimes.length < hurdleCount;

  function replaceAt<T>(arr: T[], i: number, val: T): T[] {
    return arr.map((v, j) => (j === i ? val : v));
  }

  function setTime(i: number, time: number) { setTimes(prev => replaceAt(prev, i, time)); }
  function setNum(i: number, n: number) { setNums(prev => replaceAt(prev, i, n)); }
  function setStatus(i: number, status: Status) { setStatuses(prev => replaceAt(prev, i, status)); }

  function acceptSingle(i: number) {
    setStatus(i, 'accepted');
    onAccept([{ type: 'hurdle', hurdleIndex: hurdleNums[i], videoTime: times[i] }]);
  }

  function acceptAll() {
    const events: HurdleEvent[] = times
      .map((time, i) => ({ type: 'hurdle' as const, hurdleIndex: hurdleNums[i], videoTime: time }))
      .filter((_, i) => statuses[i] === 'pending');
    if (events.length > 0) onAccept(events);
    setStatuses(prev => prev.map(s => (s === 'pending' ? 'accepted' : s)));
  }

  const pendingCount = statuses.filter(s => s === 'pending').length;

  const numCounts = useMemo(() =>
    hurdleNums.reduce<Record<number, number>>((acc, n, i) => {
      if (statuses[i] !== 'skipped') acc[n] = (acc[n] ?? 0) + 1;
      return acc;
    }, {}),
  [hurdleNums, statuses]);
  const hasDuplicates = Object.values(numCounts).some(c => c > 1);

  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs">
            <Text fw={600} size="sm">{t('annotate.suggest.title')}</Text>
            <Badge
              color={suggestedTimes.length >= hurdleCount ? 'green' : 'orange'}
              variant="light"
              size="sm"
            >
              {suggestedTimes.length}/{hurdleCount}
            </Badge>
          </Group>
          <Group gap={6}>
            <Button size="xs" onClick={acceptAll} disabled={pendingCount === 0 || hasDuplicates}>
              {t('annotate.suggest.acceptAll', { count: pendingCount })}
            </Button>
            <ActionIcon size="lg" variant="subtle" color="gray" onClick={onDismiss} aria-label={t('common.close')}>
              <IconX size={16} />
            </ActionIcon>
          </Group>
        </Group>

        {/* Warning when not all hurdles were found */}
        {hasMissing && (
          <Alert
            icon={<IconAlertTriangle size={14} />}
            color="orange"
            variant="light"
            p="xs"
          >
            <Text size="xs">
              {t('annotate.suggest.missingWarning', {
                found: suggestedTimes.length,
                total: hurdleCount,
              })}
            </Text>
          </Alert>
        )}

        {hasDuplicates && (
          <Alert icon={<IconAlertTriangle size={14} />} color="red" variant="light" p="xs">
            <Text size="xs">{t('annotate.suggest.duplicateWarning')}</Text>
          </Alert>
        )}

        <Divider />

        {times.length === 0 && (
          <Text size="xs" c="dimmed">{t('annotate.suggest.noDetected')}</Text>
        )}

        {times.map((time, i) => {
          const isDuplicate = (numCounts[hurdleNums[i]] ?? 0) > 1 && statuses[i] !== 'skipped';
          return (
            <Group key={i} gap="xs" justify="space-between" wrap="nowrap">
              {/* Hurdle number selector */}
              <Select
                value={String(hurdleNums[i])}
                onChange={v => v && setNum(i, Number(v))}
                data={Array.from({ length: hurdleCount }, (_, k) => ({
                  value: String(k + 1),
                  label: `H${k + 1}`,
                }))}
                size="xs"
                style={{ width: 64 }}
                disabled={statuses[i] !== 'pending'}
                styles={{
                  input: isDuplicate ? { borderColor: 'var(--mantine-color-red-6)' } : {},
                }}
                allowDeselect={false}
              />

              {/* Editable time */}
              <NumberInput
                value={time}
                onChange={v => typeof v === 'number' && setTime(i, v)}
                decimalScale={3}
                step={1 / fps}
                min={0}
                size="xs"
                style={{ width: 80 }}
                rightSection={<Text size="10px" c="dimmed">{t('unit.s')}</Text>}
                disabled={statuses[i] !== 'pending'}
              />

              <Group gap={4} wrap="nowrap">
                {/* Seek to suggestion */}
                <ActionIcon
                  size="md"
                  variant="subtle"
                  onClick={() => onSeek(time)}
                  title={t('annotate.suggest.seek')}
                  aria-label={t('annotate.suggest.seek')}
                >
                  <IconTarget size={16} />
                </ActionIcon>

                {statuses[i] === 'pending' && (
                  <>
                    <Button
                      size="xs"
                      variant="subtle"
                      px={6}
                      onClick={() => setTime(i, Math.round(currentTime * 1000) / 1000)}
                      title={t('annotate.suggest.useCurrent')}
                    >
                      ← {currentTime.toFixed(2)} {t('unit.s')}
                    </Button>
                    <ActionIcon
                      size="md"
                      color="green"
                      variant="light"
                      disabled={isDuplicate}
                      onClick={() => acceptSingle(i)}
                      aria-label={t('annotate.suggest.accept')}
                    >
                      <IconCheck size={16} />
                    </ActionIcon>
                    <ActionIcon size="md" color="gray" variant="subtle" onClick={() => setStatus(i, 'skipped')} aria-label={t('annotate.suggest.skip')}>
                      <IconX size={16} />
                    </ActionIcon>
                  </>
                )}

                {/* Undo skip */}
                {statuses[i] === 'skipped' && (
                  <Button size="xs" variant="subtle" color="gray" onClick={() => setStatus(i, 'pending')}>
                    {t('annotate.suggest.restore')}
                  </Button>
                )}

                {statuses[i] === 'accepted' && (
                  <Badge color="green" size="xs" variant="light">{t('annotate.suggest.accepted')}</Badge>
                )}
              </Group>
            </Group>
          );
        })}
      </Stack>
    </Paper>
  );
}
