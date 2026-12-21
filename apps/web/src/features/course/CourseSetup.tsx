import { useEffect, useState } from 'react';
import { Button, Group, Select, SegmentedControl, Stack, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useTranslation } from 'react-i18next';
import { DISCIPLINE_PRESETS } from '../../types';
import type { CourseSpec, Discipline, HeightOption } from '../../types';
import { DEFAULT_CUSTOM_COURSE, buildCourse, courseToInput, resolveCourse, validateCourse } from '../../lib/course';
import type { CourseInput } from '../../lib/course';
import { useCoursePresets } from '../../store/coursePresets';
import { CourseForm } from './CourseForm';
import { CoursePreview } from './CoursePreview';

export interface CourseChoice {
  discipline: Discipline;
  course: CourseSpec;
}

const USER_PREFIX = 'user:';
const STANDARD_KEYS = (Object.keys(DISCIPLINE_PRESETS) as Discipline[])
  .filter(k => !DISCIPLINE_PRESETS[k].legacy && k !== 'custom');

function initialState(discipline: Discipline, course?: CourseSpec | null) {
  const preset = DISCIPLINE_PRESETS[discipline];
  const isStandard = STANDARD_KEYS.includes(discipline);
  const group = preset?.heights?.find(h => h.height === course?.hurdleHeight)?.group ?? 'senior';
  const resolved = course ?? resolveCourse({ discipline });
  return {
    selection: isStandard ? discipline : 'custom',
    heightGroup: group as HeightOption['group'],
    custom: !isStandard && resolved ? courseToInput(resolved) : DEFAULT_CUSTOM_COURSE,
  };
}

/** Selection state for a run's course; `choice` is null while the custom form is invalid. */
export function useCourseSetup(discipline: Discipline = '110m-hurdles', course?: CourseSpec | null) {
  const [state] = useState(() => initialState(discipline, course));
  const [selection, setSelection] = useState<string>(state.selection);
  const [heightGroup, setHeightGroup] = useState(state.heightGroup);
  const [custom, setCustom] = useState<CourseInput>(state.custom);
  const { presets: userPresets, loaded, load } = useCoursePresets();
  useEffect(() => { if (!loaded) load(); }, [loaded, load]);

  let choice: CourseChoice | null = null;
  if (selection.startsWith(USER_PREFIX)) {
    const p = userPresets.find(u => USER_PREFIX + u.id === selection);
    if (p) choice = { discipline: 'custom', course: p.course };
  } else if (selection === 'custom') {
    if (validateCourse(custom).length === 0) choice = { discipline: 'custom', course: buildCourse(custom) };
  } else {
    const preset = DISCIPLINE_PRESETS[selection as Discipline];
    const height = preset.heights?.find(h => h.group === heightGroup)?.height ?? preset.course!.hurdleHeight;
    choice = { discipline: selection as Discipline, course: { ...preset.course!, hurdleHeight: height } };
  }

  return { selection, setSelection, heightGroup, setHeightGroup, custom, setCustom, choice };
}

type Setup = ReturnType<typeof useCourseSetup>;

export function CourseSetup({ setup }: { setup: Setup }) {
  const { t } = useTranslation();
  const { presets: userPresets, add } = useCoursePresets();
  const [presetName, setPresetName] = useState('');
  const [saving, setSaving] = useState(false);
  const { selection, setSelection, heightGroup, setHeightGroup, custom, setCustom, choice } = setup;
  const standard = DISCIPLINE_PRESETS[selection as Discipline];
  const heights = standard?.heights ?? [];

  const data = [
    { group: t('course.standard'), items: STANDARD_KEYS.map(k => ({ value: k, label: t(`discipline.${k}`) })) },
    ...(userPresets.length > 0
      ? [{ group: t('course.myPresets'), items: userPresets.map(p => ({ value: USER_PREFIX + p.id, label: p.name })) }]
      : []),
    { group: t('course.other'), items: [{ value: 'custom', label: t('discipline.custom') }] },
  ];

  const savePreset = async () => {
    if (!choice || !presetName.trim()) return;
    setSaving(true);
    try {
      await add(presetName.trim(), choice.course);
      setPresetName('');
      notifications.show({ color: 'green', message: t('course.presetSaved') });
    } catch (e) {
      notifications.show({ color: 'red', message: e instanceof Error ? e.message : t('course.presetSaveFailed') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="sm">
      <Select label={t('course.discipline')} data={data} value={selection} allowDeselect={false}
        onChange={v => v && setSelection(v)} />

      {heights.length > 1 && (
        <SegmentedControl size="xs" value={heightGroup}
          onChange={v => setHeightGroup(v as HeightOption['group'])}
          data={heights.map(h => ({ value: h.group, label: `${t(`course.group.${h.group}`)} · ${h.height} ${t('unit.m')}` }))} />
      )}

      {selection === 'custom' && <CourseForm value={custom} onChange={setCustom} />}

      {choice && <CoursePreview course={choice.course} />}

      {selection === 'custom' && choice && (
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <TextInput style={{ flex: 1 }} size="xs" label={t('course.presetName')} value={presetName}
            onChange={e => setPresetName(e.target.value)} maxLength={60} />
          <Button size="xs" variant="light" loading={saving} disabled={!presetName.trim()} onClick={savePreset}>
            {t('course.saveAsPreset')}
          </Button>
        </Group>
      )}
    </Stack>
  );
}
