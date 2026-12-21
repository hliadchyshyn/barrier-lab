import type { ReactNode } from 'react';
import { Badge, Divider, Drawer, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { AnalysisEvent } from '../../types';

interface Props {
  opened: boolean;
  onClose: () => void;
  timing: ReactNode;
  events: AnalysisEvent[];
  eventLabel: (e: AnalysisEvent) => string;
  onPickEvent: (idx: number) => void;
  pose: ReactNode;
}

/** Bottom sheet with everything that is not needed on every tap: timing, the event list, pose analysis. */
export function AnnotateSheet({ opened, onClose, timing, events, eventLabel, onPickEvent, pose }: Props) {
  const { t } = useTranslation();
  const order = events.map((e, i) => ({ e, i })).sort((a, b) => a.e.videoTime - b.e.videoTime);
  return (
    <Drawer opened={opened} onClose={onClose} position="bottom" size="75%" title={t('annotate.sheet.title')}
      styles={{ content: { borderTopLeftRadius: 16, borderTopRightRadius: 16 } }}>
      <Stack gap="md" pb="env(safe-area-inset-bottom)">
        <Stack gap={6}>
          <Text fw={600} size="sm">{t('annotate.sheet.timing')}</Text>
          {timing}
        </Stack>
        <Divider />
        <Stack gap={4}>
          <Text fw={600} size="sm">{t('annotate.sheet.events', { count: events.length })}</Text>
          {order.length === 0 && <Text size="sm" c="dimmed">{t('annotate.sheet.noEvents')}</Text>}
          {order.map(({ e, i }) => (
            <UnstyledButton key={i} onClick={() => onPickEvent(i)} py={8} px={4}
              style={{ borderBottom: '1px solid var(--mantine-color-default-border)', minHeight: 44 }}>
              <Group justify="space-between" wrap="nowrap">
                <Text size="sm" fw={500}>{eventLabel(e)}</Text>
                <Group gap={6} wrap="nowrap">
                  {e.source === 'auto' && <Badge size="xs" variant="light">{t('annotate.sheet.auto')}</Badge>}
                  <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>{e.videoTime.toFixed(3)} {t('unit.s')}</Text>
                </Group>
              </Group>
            </UnstyledButton>
          ))}
        </Stack>
        <Divider />
        <Stack gap={6}>
          <Text fw={600} size="sm">{t('annotate.poseAnalysis')}</Text>
          {pose}
        </Stack>
      </Stack>
    </Drawer>
  );
}
