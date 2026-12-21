import { ActionIcon, Button, Group, Paper } from '@mantine/core';
import { IconArrowBackUp, IconArrowForwardUp, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

export const ACTION_BAR_HEIGHT = 64;

interface Props {
  mainLabel: string;
  mainColor: string;
  onMain: () => void;
  onStep: (frames: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/** Thumb-zone bar fixed to the bottom: every marking action without scrolling, buttons ≥ 48 px. */
export function ActionBar({ mainLabel, mainColor, onMain, onStep, onUndo, onRedo, canUndo, canRedo }: Props) {
  const { t } = useTranslation();
  return (
    <Paper shadow="md" withBorder radius={0} style={{
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 200,
      paddingBottom: 'env(safe-area-inset-bottom)',
    }}>
      <Group gap={6} wrap="nowrap" h={ACTION_BAR_HEIGHT} px={8} maw={720} mx="auto">
        <ActionIcon size={48} variant="default" onClick={() => onStep(-1)} aria-label={t('annotate.stepBack')}>
          <IconChevronLeft size={22} />
        </ActionIcon>
        <Button h={48} color={mainColor} onClick={onMain} style={{ flex: 1, minWidth: 0 }}
          styles={{ label: { overflow: 'hidden', textOverflow: 'ellipsis' } }}>
          {mainLabel}
        </Button>
        <ActionIcon size={48} variant="default" onClick={() => onStep(1)} aria-label={t('annotate.stepForward')}>
          <IconChevronRight size={22} />
        </ActionIcon>
        <ActionIcon size={48} variant="subtle" disabled={!canUndo} onClick={onUndo} aria-label={t('annotate.undo')}>
          <IconArrowBackUp size={22} />
        </ActionIcon>
        <ActionIcon size={48} variant="subtle" disabled={!canRedo} onClick={onRedo} aria-label={t('annotate.redo')}>
          <IconArrowForwardUp size={22} />
        </ActionIcon>
      </Group>
    </Paper>
  );
}
