import type { TFunction } from 'i18next';
import type { Run } from '../../types';

/** Discipline of a session in words: "Sprint, 30 m", "110 m, 10H", "Shot put, 7.26 kg". */
export function runLabel(run: Run, t: TFunction): string {
  if (run.kind === 'shotput') return [t('kind.shotput'), run.shot && `${run.shot.massKg} ${t('unit.kg')}`].filter(Boolean).join(', ');
  if (run.kind === 'sprint' && run.course) {
    const flying = run.course.startType === 'flying' && t('sprint.startType.flying').toLowerCase();
    return [t('kind.sprint'), `${run.course.distance} ${t('unit.m')}`, flying].filter(Boolean).join(', ');
  }
  if (run.discipline === 'custom' && run.course) return `${run.course.distance} ${t('unit.m')}, ${run.course.hurdleCount}H`;
  return t(`discipline.${run.discipline}`, { defaultValue: run.discipline });
}
