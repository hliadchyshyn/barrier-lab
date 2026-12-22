import { Box, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { HurdleEvent } from '../../types';
import { slotShortLabel } from './SlotChips';

interface Props {
  events: HurdleEvent[];
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
  selectedEventIdx: number | null;
  onSelectEvent: (idx: number) => void;
  marks?: number[]; // sprint: positions (m) for mark labels
}

const contact = (e: HurdleEvent) => e.type === 'touchdown' || e.type === 'toeoff';

function eventColor(e: HurdleEvent) {
  if (e.type === 'start')  return 'green';
  if (e.type === 'finish') return 'red';
  if (e.type === 'mark')   return 'teal';
  if (e.type === 'first-move') return 'gray';
  if (e.type === 'takeoff') return 'cyan';
  if (e.type === 'touchdown') return 'grape';
  if (e.type === 'toeoff') return 'grape.3';
  return 'blue';
}

export function EventTimeline({ events, duration, currentTime, onSeek, selectedEventIdx, onSelectEvent, marks }: Props) {
  const { t } = useTranslation();
  const pct = duration > 0 ? (currentTime / duration) * 100 : 0;

  const eventLabel = (e: HurdleEvent) => slotShortLabel(e, t, marks);

  return (
    <Box pos="relative" h={32} bg="var(--mantine-color-gray-light)" style={{ borderRadius: 4, overflow: 'visible' }}>
      <Box pos="absolute" top={0} bottom={0} w={2} bg="orange"
        style={{ left: `${pct}%`, zIndex: 1 }} />

      {events.map((evt, i) => {
        const left = duration > 0 ? Math.min(100, (evt.videoTime / duration) * 100) : 0; // an event past the end stays on the bar
        const isSelected = selectedEventIdx === i;
        const hint = isSelected
          ? `${eventLabel(evt)} — ${t('annotate.timeline.undoHint')}`
          : `${eventLabel(evt)} — ${t('annotate.timeline.selectHint')}`;
        return (
          <Tooltip key={i} label={hint}>
            <Box
              // foot contacts come every ~0.25 s: thin low ticks so they do not hide the main marks
              pos="absolute" top={contact(evt) ? '18px' : '4px'} w={contact(evt) ? 4 : 16} h={contact(evt) ? 10 : 24}
              bg={eventColor(evt)}
              title={eventLabel(evt)}
              style={{
                left: `calc(${left}% - ${contact(evt) ? 2 : 8}px)`,
                borderRadius: 3,
                cursor: 'pointer',
                zIndex: 2,
                outline: isSelected ? '2px solid white' : undefined,
                boxShadow: isSelected ? '0 0 0 3px black' : undefined,
                transform: isSelected ? 'scaleY(1.25)' : undefined,
              }}
              onClick={() => {
                onSelectEvent(i);
                onSeek(evt.videoTime);
              }}
            />
          </Tooltip>
        );
      })}
    </Box>
  );
}
