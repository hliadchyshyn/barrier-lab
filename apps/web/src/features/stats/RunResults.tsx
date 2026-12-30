import type { Run } from '../../types';
import { computeStats, markPersonalBests } from '../../lib/compute';
import { sameCourse } from '../../lib/course';
import { computeHurdleMetrics } from '../../lib/hurdleMetrics';
import { SplitTable } from './SplitTable';
import { VelocityChart } from './VelocityChart';
import { ConsistencyCard } from './ConsistencyCard';
import { SprintStats } from '../sprint/SprintStats';
import { HurdleAnalysis } from './HurdleAnalysis';
import { ShotStats } from '../shotput/ShotStats';

/** Results of one session by kind; `others` (same discipline) mark personal bests in hurdle splits. */
export function RunResults({ run, others = [] }: { run: Run; others?: Run[] }) {
  if (run.kind === 'shotput') return <ShotStats run={run} />;
  if (run.kind === 'sprint') return <SprintStats run={run} />;
  const stats = computeStats(run);
  // Personal best: splits faster than in any other run of the same discipline on the same course
  const historic = others.filter(r => r.id !== run.id && r.discipline === run.discipline && sameCourse(r, run)).flatMap(r => computeStats(r).splits);
  const splits = markPersonalBests(stats.splits, historic);
  return (
    <>
      <ConsistencyCard stats={stats} />
      <VelocityChart splits={stats.splits} />
      <SplitTable splits={splits} bestHurdleIndex={stats.bestHurdleIndex} worstHurdleIndex={stats.worstHurdleIndex}
        hurdles={computeHurdleMetrics(run).rows} />
      {run.hurdleCount > 0 && <HurdleAnalysis run={run} />}
    </>
  );
}
