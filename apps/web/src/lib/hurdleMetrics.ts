import type { AnalysisEvent, Run } from '../types';
import { resolveCourse } from './course';
import { timeScale } from './sprint';

export type Foot = 'L' | 'R';

/** Per hurdle n: the interval that ends with the touchdown after hurdle n. Times are real seconds. */
export interface HurdleRow {
  hurdle: number;
  /** Previous touchdown (or start for H1) → touchdown n. */
  intervalTime?: number;
  /** Exact only between two touchdowns (the landing offset cancels); for H1 it is the distance to the hurdle. */
  distance?: number;
  speed?: number;
  /** H1 only: distance is start → hurdle line, so the speed is approximate. */
  approximate?: boolean;
  /** Takeoff n → touchdown n. */
  clearanceTime?: number;
  /** Touchdown n−1 → takeoff n. */
  groundTime?: number;
  /** Foot touchdowns after the previous touchdown (or start) up to and including touchdown n. */
  strides?: number;
  avgStride?: number;
  leadLeg?: Foot;
  legChange?: boolean;
}

export interface HurdleMetrics {
  rows: HurdleRow[];
  hasTakeoffs: boolean;
  hasContacts: boolean;
}

/** A contact lies within this time of a hurdle touchdown = the same landing. */
const SAME_CONTACT_S = 0.05;

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

export function computeHurdleMetrics(run: Pick<Run, 'events' | 'course' | 'discipline' | 'calibration' | 'hurdleCount'>): HurdleMetrics {
  const scale = timeScale(run.calibration);
  const course = resolveCourse(run);
  const byHurdle = (type: AnalysisEvent['type'], n: number) => run.events.find(e => e.type === type && e.hurdleIndex === n);
  const start = run.events.find(e => e.type === 'start');
  const touchdowns = run.events.filter(e => e.type === 'touchdown').sort((a, b) => a.videoTime - b.videoTime);
  const hasContacts = touchdowns.length > 0;
  const covered = (from: number, to: number) => hasContacts && touchdowns[0].videoTime <= from + SAME_CONTACT_S && touchdowns[touchdowns.length - 1].videoTime >= to - SAME_CONTACT_S;

  const rows: HurdleRow[] = [];
  for (let n = 1; n <= run.hurdleCount; n++) {
    const td = byHurdle('hurdle', n);
    if (!td) { rows.push({ hurdle: n }); continue; }
    const prev = n === 1 ? start : byHurdle('hurdle', n - 1);
    const takeoff = byHurdle('takeoff', n);
    const row: HurdleRow = { hurdle: n };

    if (prev && td.videoTime > prev.videoTime) {
      row.intervalTime = round((td.videoTime - prev.videoTime) * scale);
      const a = n === 1 ? 0 : course?.marks[n - 2];
      const b = course?.marks[n - 1];
      if (a !== undefined && b !== undefined) {
        row.distance = round(b - a);
        row.speed = round(row.distance / row.intervalTime, 2);
        if (n === 1) row.approximate = true;
      }
      if (covered(prev.videoTime, td.videoTime)) {
        // the start is not a touchdown; a previous hurdle landing is already counted in its own interval
        row.strides = touchdowns.filter(c => c.videoTime > prev.videoTime + SAME_CONTACT_S && c.videoTime < td.videoTime - SAME_CONTACT_S).length + 1;
        if (row.distance !== undefined && n > 1) row.avgStride = round(row.distance / row.strides, 2);
      }
    }
    if (takeoff && takeoff.videoTime < td.videoTime) row.clearanceTime = round((td.videoTime - takeoff.videoTime) * scale);
    if (takeoff && n > 1 && prev && takeoff.videoTime > prev.videoTime) row.groundTime = round((takeoff.videoTime - prev.videoTime) * scale);

    row.leadLeg = td.foot ?? touchdowns.find(c => Math.abs(c.videoTime - td.videoTime) <= SAME_CONTACT_S)?.foot;
    const prevLead = rows[n - 2]?.leadLeg;
    if (row.leadLeg && prevLead) row.legChange = row.leadLeg !== prevLead;
    rows.push(row);
  }
  return { rows, hasTakeoffs: run.events.some(e => e.type === 'takeoff'), hasContacts };
}
