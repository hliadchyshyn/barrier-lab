import { useState } from 'react';
import { Alert, Chip, Group, NumberInput, SegmentedControl, Stack, Text } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { ShotSpec, ShotTechnique } from '../../types';
import { SHOT_MASSES_KG } from '../../lib/shotput';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';

/** Shot put attempt settings; `choice` is null while the shot mass is invalid. */
export function useShotSetup(initial?: ShotSpec) {
  const [technique, setTechnique] = useState<ShotTechnique>(initial?.technique ?? 'glide');
  const [hand, setHand] = useState<'R' | 'L'>(initial?.hand ?? 'R');
  const [massKg, setMassKg] = useState<number>(initial?.massKg ?? 7.26);
  const [resultM, setResultM] = useState<number | undefined>(initial?.resultM);
  const choice: ShotSpec | null = massKg > 0 && massKg <= 10
    ? { technique, hand, massKg, ...(resultM ? { resultM } : {}) }
    : null;
  return { technique, setTechnique, hand, setHand, massKg, setMassKg, resultM, setResultM, choice };
}

type Setup = ReturnType<typeof useShotSetup>;

export function ShotSetup({ setup: s, showFilmingHint = true }: { setup: Setup; showFilmingHint?: boolean }) {
  const { t } = useTranslation();
  const preset = (SHOT_MASSES_KG as readonly number[]).includes(s.massKg) ? String(s.massKg) : 'other';
  return (
    <Stack gap="sm">
      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('shot.technique')}</Text>
        <SegmentedControl value={s.technique} onChange={v => s.setTechnique(v as ShotTechnique)} data={[
          { value: 'glide', label: t('shot.glide') },
          { value: 'rotational', label: t('shot.rotational') },
        ]} />
      </Stack>
      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('shot.hand')}</Text>
        <SegmentedControl value={s.hand} onChange={v => s.setHand(v as 'R' | 'L')} data={[
          { value: 'R', label: t('shot.handR') },
          { value: 'L', label: t('shot.handL') },
        ]} />
      </Stack>
      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('shot.mass')}</Text>
        <Chip.Group value={preset} onChange={v => v !== 'other' && s.setMassKg(Number(v))}>
          <Group gap={6}>
            {SHOT_MASSES_KG.map(m => <Chip key={m} value={String(m)} size="sm">{m} {t('unit.kg')}</Chip>)}
            <Chip value="other" size="sm" onClick={() => preset !== 'other' && s.setMassKg(2)}>{t('shot.otherMass')}</Chip>
          </Group>
        </Chip.Group>
        {preset === 'other' && (
          <NumberInput suffix={` ${t('unit.kg')}`} min={0.5} max={10} decimalScale={2} value={s.massKg}
            onChange={v => s.setMassKg(typeof v === 'number' ? v : 0)} aria-label={t('shot.mass')} />
        )}
      </Stack>
      <NumberInput size="xs" label={t('shot.result')} description={t('shot.resultHint')} suffix={` ${t('unit.m')}`}
        min={0} max={30} decimalScale={2} value={s.resultM ?? ''}
        onChange={v => s.setResultM(typeof v === 'number' && v > 0 ? v : undefined)} />
      {showFilmingHint && (
        <>
          <Alert icon={<IconInfoCircle size={16} />} color="blue" variant="light" p="xs">
            <Text size="xs">{t('shot.filmingHint')}</Text>
          </Alert>
          <FixedCameraNotice textKey="shot.fixedCamera" />
        </>
      )}
    </Stack>
  );
}
