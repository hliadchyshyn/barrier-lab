import { useState } from 'react';
import { Chip, Group, NumberInput, SegmentedControl, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { Calibration, CourseSpec, StartType } from '../../types';
import { DEFAULT_FPS } from '../../lib/frameTiming';
import { SPRINT_DISTANCES, parseMarkList, sprintCourse, sprintMarks } from '../../lib/sprint';
import { CoursePreview } from '../course/CoursePreview';
import { InfoTitle } from '../stats/MetricList';

type MarkMode = '5' | '10' | 'custom';

export interface SprintChoice {
  course: CourseSpec;
  calibration: Calibration;
}

function initialMarkMode(course?: CourseSpec | null): MarkMode {
  if (!course) return '10';
  for (const step of [5, 10] as const) {
    if (sprintMarks(course.distance, step).join() === course.marks.join()) return String(step) as MarkMode;
  }
  return 'custom';
}

/** Sprint session settings; `choice` is null while the marks list is invalid. */
export function useSprintSetup(course?: CourseSpec | null, calibration?: Calibration | null) {
  const [distance, setDistance] = useState<number>(course?.distance ?? 30);
  const [markMode, setMarkMode] = useState<MarkMode>(() => initialMarkMode(course));
  const [customText, setCustomText] = useState(course ? ['0', ...course.marks].join(', ') : '0, 10, 20, 30');
  const [startType, setStartType] = useState<StartType>(course?.startType ?? 'blocks');
  const [massKg, setMassKg] = useState<number | undefined>(calibration?.bodyMassKg);
  const [heightM, setHeightM] = useState<number | undefined>(calibration?.heightM);
  const [windMs, setWindMs] = useState<number | undefined>(calibration?.windMs);
  const [startDistanceM, setStartDistanceM] = useState<number | undefined>(calibration?.startDistanceM);

  const custom = markMode === 'custom' ? parseMarkList(customText) : [];
  const marks = custom === null ? null : sprintMarks(distance, markMode === 'custom' ? null : Number(markMode), custom);
  const valid = distance > 0 && marks !== null && marks.length >= (startType === 'flying' ? 2 : 1);

  const choice: SprintChoice | null = valid ? {
    course: sprintCourse(distance, marks!, startType),
    calibration: {
      mode: calibration?.mode ?? 'marks',
      fps: calibration?.fps ?? DEFAULT_FPS,
      ...(calibration?.slowMoFactor ? { slowMoFactor: calibration.slowMoFactor } : {}),
      ...(massKg ? { bodyMassKg: massKg } : {}),
      ...(heightM ? { heightM } : {}),
      ...(windMs !== undefined ? { windMs } : {}),
      ...(startDistanceM && startType !== 'flying' ? { startDistanceM } : {}),
    },
  } : null;

  return {
    distance, setDistance, markMode, setMarkMode, customText, setCustomText, startType, setStartType,
    massKg, setMassKg, heightM, setHeightM, windMs, setWindMs, startDistanceM, setStartDistanceM, customInvalid: custom === null, choice,
  };
}

type Setup = ReturnType<typeof useSprintSetup>;

const num = (v: string | number) => (typeof v === 'number' && v > 0 ? v : undefined);

export function SprintSetup({ setup }: { setup: Setup }) {
  const { t } = useTranslation();
  const m = ` ${t('unit.m')}`;
  const s = setup;
  const presetValue = SPRINT_DISTANCES.includes(s.distance) ? String(s.distance) : 'other';

  return (
    <Stack gap="sm">
      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('sprint.distance')}</Text>
        <Chip.Group value={presetValue} onChange={v => v !== 'other' && s.setDistance(Number(v))}>
          <Group gap={6}>
            {SPRINT_DISTANCES.map(d => <Chip key={d} value={String(d)} size="sm">{d}{m}</Chip>)}
            <Chip value="other" size="sm">{t('sprint.otherDistance')}</Chip>
          </Group>
        </Chip.Group>
        {presetValue === 'other' && (
          <NumberInput suffix={m} min={1} max={1000} decimalScale={2} value={s.distance}
            onChange={v => s.setDistance(typeof v === 'number' ? v : 0)} aria-label={t('sprint.distance')} />
        )}
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('sprint.marks')}</Text>
        <SegmentedControl value={s.markMode} onChange={v => s.setMarkMode(v as MarkMode)} data={[
          { value: '5', label: t('sprint.every', { n: 5 }) },
          { value: '10', label: t('sprint.every', { n: 10 }) },
          { value: 'custom', label: t('sprint.customMarks') },
        ]} />
        {s.markMode === 'custom' && (
          <TextInput value={s.customText} onChange={e => s.setCustomText(e.target.value)}
            placeholder="0, 10, 20, 30, 60" description={t('sprint.customMarksHint')}
            error={s.customInvalid ? t('sprint.customMarksError') : undefined} aria-label={t('sprint.customMarks')} />
        )}
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>{t('sprint.start')}</Text>
        <SegmentedControl value={s.startType} onChange={v => s.setStartType(v as StartType)} data={[
          { value: 'blocks', label: t('sprint.startType.blocks') },
          { value: 'standing', label: t('sprint.startType.standing') },
          { value: 'flying', label: t('sprint.startType.flying') },
        ]} />
        {s.startType !== 'flying' && (
          <NumberInput size="xs" label={t('sprint.startDistance')} description={t('sprint.startDistanceHint')}
            suffix={m} min={0} max={1000} decimalScale={1}
            value={s.startDistanceM ?? ''} onChange={v => s.setStartDistanceM(num(v))} />
        )}
      </Stack>

      {s.choice && <CoursePreview course={{ ...s.choice.course, hurdleCount: s.choice.course.marks.length }} />}

      <InfoTitle order={5} info={t('sprint.athleteHint')}>{t('sprint.athlete')}</InfoTitle>
      <SimpleGrid cols={3} spacing="xs">
        <NumberInput size="xs" label={t('sprint.mass')} suffix={` ${t('unit.kg')}`} min={20} max={300} decimalScale={1}
          value={s.massKg ?? ''} onChange={v => s.setMassKg(num(v))} />
        <NumberInput size="xs" label={t('sprint.height')} suffix={m} min={1} max={2.5} decimalScale={2}
          value={s.heightM ?? ''} onChange={v => s.setHeightM(num(v))} />
        <NumberInput size="xs" label={t('sprint.wind')} suffix={` ${t('stats.speed')}`} min={-20} max={20} decimalScale={1}
          value={s.windMs ?? ''} onChange={v => s.setWindMs(typeof v === 'number' ? v : undefined)} />
      </SimpleGrid>
    </Stack>
  );
}
