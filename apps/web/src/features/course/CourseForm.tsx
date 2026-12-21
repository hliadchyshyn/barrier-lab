import { NumberInput, Stack, Switch, Text, SimpleGrid } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { MAX_HURDLES, buildCourse, lastSegment, validateCourse } from '../../lib/course';
import type { CourseError, CourseInput } from '../../lib/course';

interface Props {
  value: CourseInput;
  onChange: (value: CourseInput) => void;
}

function num(v: string | number, fallback = 0): number {
  return typeof v === 'number' ? v : fallback;
}

/** Keeps a per-gap list in step with the hurdle count (pads with the last gap). */
function resizeGaps(gaps: number[], hurdleCount: number): number[] {
  const n = Math.max(0, hurdleCount - 1);
  const fill = gaps[gaps.length - 1] ?? 8.5;
  return Array.from({ length: n }, (_, i) => gaps[i] ?? fill);
}

export function CourseForm({ value, onChange }: Props) {
  const { t } = useTranslation();
  const m = ` ${t('unit.m')}`;
  const errors = validateCourse(value);
  const err = (e: CourseError) => (errors.includes(e) ? t(`course.error.${e}`) : undefined);
  const uneven = Array.isArray(value.spacing);
  const evenGap = Array.isArray(value.spacing) ? value.spacing[0] ?? 8.5 : value.spacing;
  const tail = errors.some(e => e !== 'lastSegment') ? null : lastSegment(buildCourse(value));

  const setCount = (hurdleCount: number) => onChange({
    ...value,
    hurdleCount,
    spacing: Array.isArray(value.spacing) ? resizeGaps(value.spacing, hurdleCount) : value.spacing,
  });

  const setUneven = (on: boolean) => onChange({
    ...value,
    spacing: on ? resizeGaps([evenGap], value.hurdleCount) : evenGap,
  });

  const setGap = (i: number, gap: number) => onChange({
    ...value,
    spacing: (value.spacing as number[]).map((g, j) => (j === i ? gap : g)),
  });

  return (
    <Stack gap="sm">
      <SimpleGrid cols={2} spacing="sm">
        <NumberInput label={t('course.distance')} suffix={m} min={1} max={1000} decimalScale={2}
          value={value.distance} error={err('distance')}
          onChange={v => onChange({ ...value, distance: num(v) })} />
        <NumberInput label={t('course.hurdleCount')} min={0} max={MAX_HURDLES} allowDecimal={false}
          value={value.hurdleCount} error={err('hurdleCount')}
          onChange={v => setCount(num(v))} />
      </SimpleGrid>

      {value.hurdleCount > 0 && (
        <>
          <SimpleGrid cols={2} spacing="sm">
            <NumberInput label={t('course.firstHurdle')} suffix={m} min={0} decimalScale={2}
              value={value.firstHurdle} error={err('firstHurdle')}
              onChange={v => onChange({ ...value, firstHurdle: num(v) })} />
            {!uneven && value.hurdleCount > 1 && (
              <NumberInput label={t('course.spacing')} suffix={m} min={0} decimalScale={2}
                value={evenGap} error={err('spacing')}
                onChange={v => onChange({ ...value, spacing: num(v) })} />
            )}
          </SimpleGrid>

          {value.hurdleCount > 1 && (
            <Switch checked={uneven} onChange={e => setUneven(e.currentTarget.checked)}
              label={t('course.unevenSpacing')} />
          )}

          {uneven && (
            <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs">
              {(value.spacing as number[]).map((g, i) => (
                <NumberInput key={i} size="xs" label={`H${i + 1}→H${i + 2}`} suffix={m} min={0} decimalScale={2}
                  value={g} onChange={v => setGap(i, num(v))} />
              ))}
            </SimpleGrid>
          )}
          {uneven && err('spacing') && <Text size="xs" c="red">{err('spacing')}</Text>}

          <Text size="sm" c={errors.includes('lastSegment') ? 'red' : 'dimmed'}>
            {t('course.lastSegment')}: {tail !== null ? `${tail}${m}` : '—'}
          </Text>
          <SimpleGrid cols={2} spacing="sm">
            <NumberInput label={t('course.hurdleHeight')} suffix={m} min={0} max={2}
              decimalScale={3} placeholder={t('course.optional')}
              value={value.hurdleHeight ?? ''}
              onChange={v => onChange({ ...value, hurdleHeight: typeof v === 'number' && v > 0 ? v : undefined })} />
          </SimpleGrid>
          {errors.includes('lastSegment') && <Text size="xs" c="red">{t('course.error.lastSegment')}</Text>}
        </>
      )}
    </Stack>
  );
}
