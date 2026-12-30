import { DISCIPLINE_PRESETS, hurdleCourse } from '../types';
import type { CourseSpec, Run } from '../types';

export const MAX_HURDLES = 15;

export interface CourseInput {
  distance: number;
  hurdleCount: number;
  firstHurdle: number;
  spacing: number | number[];
  hurdleHeight?: number;
}

export type CourseError = 'distance' | 'hurdleCount' | 'firstHurdle' | 'spacing' | 'lastSegment';

/** Geometry of a run: its own course, else its preset's, else unknown (null). */
export function resolveCourse(run: Pick<Run, 'course' | 'discipline'>): CourseSpec | null {
  return run.course ?? DISCIPLINE_PRESETS[run.discipline]?.course ?? null;
}

/** Splits of two runs are comparable only over the same distance and hurdle positions; an unknown course matches nothing. */
export function sameCourse(a: Pick<Run, 'course' | 'discipline'>, b: Pick<Run, 'course' | 'discipline'>): boolean {
  const [ca, cb] = [resolveCourse(a), resolveCourse(b)];
  return !!ca && !!cb && ca.distance === cb.distance && ca.marks.join() === cb.marks.join();
}

/** Distance from the last hurdle to the finish (negative = invalid course). */
export function lastSegment(course: Pick<CourseSpec, 'distance' | 'marks' | 'hurdleCount'>): number {
  const last = course.hurdleCount > 0 ? course.marks[course.hurdleCount - 1] : 0;
  return Math.round((course.distance - last) * 1000) / 1000;
}

export function validateCourse(input: CourseInput): CourseError[] {
  const errors: CourseError[] = [];
  const { distance, hurdleCount, firstHurdle, spacing } = input;
  if (!(distance > 0)) errors.push('distance');
  if (!Number.isInteger(hurdleCount) || hurdleCount < 0 || hurdleCount > MAX_HURDLES) errors.push('hurdleCount');
  if (hurdleCount > 0) {
    if (!(firstHurdle > 0)) errors.push('firstHurdle');
    const gaps = Array.isArray(spacing) ? spacing : [spacing];
    const badLength = Array.isArray(spacing) && spacing.length !== hurdleCount - 1;
    if (badLength || (hurdleCount > 1 && gaps.some(g => !(g > 0)))) errors.push('spacing');
  }
  if (errors.length === 0 && lastSegment(buildCourse(input)) < 0) errors.push('lastSegment');
  return errors;
}

export function buildCourse(input: CourseInput): CourseSpec {
  if (input.hurdleCount === 0) return { distance: input.distance, hurdleCount: 0, marks: [] };
  return hurdleCourse(input.distance, input.hurdleCount, input.firstHurdle, input.spacing, input.hurdleHeight);
}

/** Gap lengths between consecutive hurdles. */
export function gaps(course: CourseSpec): number[] {
  return course.marks.slice(1).map((m, i) => Math.round((m - course.marks[i]) * 1000) / 1000);
}

export const DEFAULT_CUSTOM_COURSE: CourseInput = { distance: 40, hurdleCount: 4, firstHurdle: 12, spacing: 8 };

/** Form values for an existing course (inverse of buildCourse). */
export function courseToInput(course: CourseSpec): CourseInput {
  const g = gaps(course);
  const even = g.every(x => x === g[0]);
  return {
    distance: course.distance,
    hurdleCount: course.hurdleCount,
    firstHurdle: course.firstHurdle ?? course.marks[0] ?? 0,
    spacing: course.spacing ?? (even ? g[0] ?? 8.5 : g),
    hurdleHeight: course.hurdleHeight,
  };
}
