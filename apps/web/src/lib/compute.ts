import type { Run, HurdleEvent, RunStats, SplitStat, SplitDelta } from '../types';
import { resolveCourse } from './course';
import { timeScale } from './sprint';

/** Split labels are data keys ("Start→H1", "H5→Finish"): show their start and finish ends in the UI language. */
export function splitLabel(label: string, start: string, finish: string): string {
  return label.replace(/^Start(?=→)/, start).replace(/(?<=→)Finish$/, finish);
}

/** A split is a personal best only when the same split exists in other runs and this one is faster than all of them. */
export function markPersonalBests(splits: SplitStat[], historic: SplitStat[]): SplitStat[] {
  return splits.map(s => {
    const same = historic.filter(h => h.label === s.label);
    return { ...s, isPB: same.length > 0 && same.every(h => s.duration < h.duration) };
  });
}

/** Times closer than this look the same on screen (3 decimals): neither is faster. */
export const EQUAL_TIME_S = 0.0005;

export function formatTime(seconds: number): string {
  if (seconds < 60) return seconds.toFixed(2);
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(2).padStart(5, '0');
  return `${m}:${s}`;
}

export function stdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function sortedEvents(run: Run): HurdleEvent[] {
  return [...run.events].sort((a, b) => a.videoTime - b.videoTime);
}

export function computeStats(run: Run): RunStats {
  const sorted = sortedEvents(run);
  const start  = sorted.find(e => e.type === 'start');
  const finish = sorted.find(e => e.type === 'finish');
  const hurdles = sorted
    .filter(e => e.type === 'hurdle')
    .sort((a, b) => (a.hurdleIndex ?? 0) - (b.hurdleIndex ?? 0));

  // Any marking order: splits are computed for whatever pairs exist
  const ordered: HurdleEvent[] = [...(start ? [start] : []), ...hurdles, ...(finish ? [finish] : [])];
  const splits: SplitStat[] = [];
  const course = resolveCourse(run);
  const scale = timeScale(run.calibration);

  for (let i = 0; i < ordered.length - 1; i++) {
    const from = ordered[i];
    const to   = ordered[i + 1];
    const fromLabel = from.type === 'start' ? 'Start' : `H${from.hurdleIndex}`;
    const toLabel   = to.type === 'finish'  ? 'Finish' : `H${to.hurdleIndex}`;
    const duration = (to.videoTime - from.videoTime) * scale;
    const isInterHurdle = from.type === 'hurdle' && to.type === 'hurdle';
    // H n marks touchdown after hurdle n; the landing offset cancels only between two touchdowns,
    // so distance is exact for hurdle→hurdle splits and unknown for start→H1 / Hn→finish.
    const distance = isInterHurdle && course
      ? interHurdleDistance(course.marks, from.hurdleIndex!, to.hurdleIndex!)
      : undefined;
    splits.push({
      label: `${fromLabel}→${toLabel}`,
      duration,
      isInterHurdle,
      ...(distance !== undefined && duration > 0 ? { distance, speed: distance / duration } : {}),
    });
  }

  const interHurdleSplits = splits.filter(s => s.isInterHurdle).map(s => s.duration);
  const consistency = interHurdleSplits.length >= 2 ? stdDev(interHurdleSplits) : null;

  let bestHurdleIndex: number | null = null;
  let worstHurdleIndex: number | null = null;

  const fastest = Math.min(...interHurdleSplits);
  const slowest = Math.max(...interHurdleSplits);
  if (slowest - fastest >= EQUAL_TIME_S) {
    const interSplits = splits.filter(s => s.isInterHurdle);
    const fastIdx = interSplits.findIndex(s => s.duration === fastest);
    const slowIdx = interSplits.findIndex(s => s.duration === slowest);
    bestHurdleIndex  = hurdles[fastIdx]?.hurdleIndex ?? null;
    worstHurdleIndex = hurdles[slowIdx]?.hurdleIndex ?? null;
  }

  return {
    totalTime: start && finish ? (finish.videoTime - start.videoTime) * scale : null,
    splits,
    interHurdleSplits,
    consistency,
    bestHurdleIndex,
    worstHurdleIndex,
  };
}

function interHurdleDistance(marks: number[], from: number, to: number): number | undefined {
  const a = marks[from - 1];
  const b = marks[to - 1];
  return a === undefined || b === undefined ? undefined : Math.round((b - a) * 1000) / 1000;
}

export function computeDelta(a: RunStats, b: RunStats): SplitDelta[] {
  const labels = new Set([...a.splits.map(s => s.label), ...b.splits.map(s => s.label)]);
  return [...labels].map(label => {
    const sa = a.splits.find(s => s.label === label);
    const sb = b.splits.find(s => s.label === label);
    return {
      label,
      durationA: sa?.duration ?? null,
      durationB: sb?.duration ?? null,
      delta: sa && sb ? sb.duration - sa.duration : null,
    };
  });
}
