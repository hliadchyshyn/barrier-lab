import { Group, UnstyledButton } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { eventKey, type Slot } from '../../lib/eventSlots';
import type { AnalysisEvent } from '../../types';

/** Short label for a chip or a timeline marker. */
export function slotShortLabel(s: Slot['event'], t: TFunction, marks?: number[]): string {
  if (s.type === 'start') return t('event.start');
  if (s.type === 'finish') return t('event.finish');
  if (s.type === 'first-move') return t('event.firstMove');
  if (s.type === 'mark') return `${marks?.[s.markIndex ?? -1] ?? '?'} ${t('unit.m')}`;
  if (s.type === 'takeoff') return t('event.takeoffShort', { n: s.hurdleIndex });
  if (s.type.startsWith('sp-')) {
    const foot = 'foot' in s && s.foot ? t(`event.foot${s.foot}`) : '';
    return t(`event.${s.type}`, { foot });
  }
  if (s.type === 'touchdown' || s.type === 'toeoff') {
    const foot = 'foot' in s && s.foot ? t(`event.foot${s.foot}`) : '';
    return t(`event.${s.type}Short`, { foot });
  }
  return `H${s.hurdleIndex}`;
}

/** Label of the main action button. */
export function slotActionLabel(s: Slot['event'], t: TFunction, sprint: boolean, marks?: number[]): string {
  if (s.type === 'start') return sprint ? t('sprint.markGun') : t('annotate.markStart');
  if (s.type === 'finish') return t('annotate.markFinish');
  if (s.type === 'hurdle') return t('annotate.markHurdle', { n: s.hurdleIndex });
  if (s.type === 'takeoff') return t('annotate.markTakeoff', { n: s.hurdleIndex });
  if (s.type === 'mark') return t('sprint.markAt', { m: marks?.[s.markIndex ?? -1] });
  if (s.type.startsWith('sp-')) return t('shot.markEvent', { label: slotShortLabel(s, t) });
  return slotShortLabel(s, t, marks);
}

interface Props {
  slots: Slot[];
  events: AnalysisEvent[];
  marks?: number[];
  selectedKey: string | null;
  onTap: (slot: Slot) => void;
}

/** Every event of the session as a chip: tap an empty one to mark it at this frame, a done one to select it. */
export function SlotChips({ slots, events, marks, selectedKey, onTap }: Props) {
  const { t } = useTranslation();
  const done = new Set(events.map(eventKey));
  return (
    <Group gap={6} wrap="nowrap" style={{ overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 2 }}>
      {slots.map(s => {
        const isDone = done.has(s.key);
        const selected = s.key === selectedKey;
        return (
          <UnstyledButton key={s.key} onClick={() => onTap(s)}
            aria-pressed={selected}
            style={{
              flexShrink: 0, minWidth: 48, minHeight: 40, padding: '0 10px', borderRadius: 20,
              fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', textAlign: 'center',
              border: `2px solid ${selected ? 'var(--mantine-color-orange-6)' : isDone ? 'var(--mantine-color-teal-9)' : 'var(--mantine-color-gray-4)'}`,
              background: isDone ? 'var(--mantine-color-teal-9)' : 'transparent',
              color: isDone ? 'white' : 'var(--mantine-color-text)',
              opacity: s.optional && !isDone ? 0.75 : 1,
            }}>
            {slotShortLabel(s.event, t, marks)}
          </UnstyledButton>
        );
      })}
    </Group>
  );
}
