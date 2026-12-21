import { ActionIcon, Button, Group, Text } from '@mantine/core';
import { IconChevronLeft, IconChevronRight, IconTrash, IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

interface Props {
  label: string;
  time: number;
  onNudge: (frames: number) => void;
  onMoveHere: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Correction of the selected event: ±1 frame, move to the current frame, delete. */
export function EventEditor({ label, time, onNudge, onMoveHere, onDelete, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <Group gap={6} wrap="nowrap" p={6} style={{ borderRadius: 8, background: 'var(--mantine-color-orange-light)' }}>
      <Text size="sm" fw={600} style={{ minWidth: 0, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums' }}>
        {label} · {time.toFixed(3)} {t('unit.s')}
      </Text>
      <ActionIcon size={40} variant="default" onClick={() => onNudge(-1)} aria-label={t('annotate.edit.back')}>
        <IconChevronLeft size={18} />
      </ActionIcon>
      <ActionIcon size={40} variant="default" onClick={() => onNudge(1)} aria-label={t('annotate.edit.forward')}>
        <IconChevronRight size={18} />
      </ActionIcon>
      <Button size="compact-md" h={40} variant="default" onClick={onMoveHere}>{t('annotate.edit.moveHere')}</Button>
      <ActionIcon size={40} variant="light" color="red" onClick={onDelete} aria-label={t('annotate.edit.delete')}>
        <IconTrash size={18} />
      </ActionIcon>
      <ActionIcon size={40} variant="subtle" color="gray" onClick={onClose} aria-label={t('common.close')}>
        <IconX size={18} />
      </ActionIcon>
    </Group>
  );
}
