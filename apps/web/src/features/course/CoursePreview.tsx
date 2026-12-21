import { useTranslation } from 'react-i18next';
import type { CourseSpec } from '../../types';

interface Props {
  course: CourseSpec;
}

const W = 1000;
const PAD = 24;

/** Schematic track: start, hurdles and finish to scale. */
export function CoursePreview({ course }: Props) {
  const { t } = useTranslation();
  const unit = t('unit.m');
  const scale = (m: number) => PAD + (Math.min(Math.max(m, 0), course.distance) / course.distance) * (W - 2 * PAD);
  const hurdles = course.marks.slice(0, course.hurdleCount);
  const labelEvery = hurdles.length > 4 ? hurdles.length - 1 : 1; // first + last only when crowded

  return (
    <svg viewBox={`0 0 ${W} 120`} width="100%" role="img" aria-label={`${course.distance} ${unit}, ${course.hurdleCount}H`}
      style={{ display: 'block', fontVariantNumeric: 'tabular-nums' }}>
      <rect x={PAD} y={52} width={W - 2 * PAD} height={10} rx={5} fill="var(--mantine-color-gray-3)" />
      <line x1={scale(0)} x2={scale(0)} y1={40} y2={74} stroke="var(--mantine-color-green-7)" strokeWidth={6} />
      <line x1={scale(course.distance)} x2={scale(course.distance)} y1={40} y2={74} stroke="var(--mantine-color-red-7)" strokeWidth={6} />
      {hurdles.map((m, i) => (
        <g key={i}>
          <rect x={scale(m) - 4} y={36} width={8} height={28} fill="var(--mantine-color-blue-6)" />
          {(i % labelEvery === 0 || i === hurdles.length - 1) && (
            <text x={scale(m)} y={110} fontSize={40} textAnchor="middle" fill="currentColor">{m}</text>
          )}
        </g>
      ))}
      <text x={scale(0)} y={30} fontSize={40} textAnchor="start" fill="currentColor">0</text>
      <text x={scale(course.distance)} y={30} fontSize={40} textAnchor="end" fill="currentColor">{course.distance} {unit}</text>
    </svg>
  );
}
