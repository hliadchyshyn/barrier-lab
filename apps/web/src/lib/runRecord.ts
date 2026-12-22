import { normalizeDiscipline, type Run } from '../types';

/** Normalizes a server or legacy record into a Run; old records get kind = 'hurdles'. */
export function toRun(row: Record<string, unknown>): Run {
  return {
    id:          row.id as string,
    name:        row.name as string,
    date:        row.date as string,
    kind:        (row.kind ?? 'hurdles') as Run['kind'],
    discipline:  normalizeDiscipline(row.discipline as string) as Run['discipline'],
    hurdleCount: row.hurdleCount as number,
    course:      (row.course ?? undefined) as Run['course'],
    calibration: (row.calibration ?? undefined) as Run['calibration'],
    shot:        (row.shot ?? undefined) as Run['shot'],
    events:      (row.events ?? []) as Run['events'],
    notes:       (row.notes ?? '') as string,
    createdAt:   typeof row.createdAt === 'string'
                   ? new Date(row.createdAt).getTime()
                   : row.createdAt as number,
  };
}
