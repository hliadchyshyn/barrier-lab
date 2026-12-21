import type { Run } from '../../types';
import { computeStats } from '../../lib/compute';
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
  // Personal best: splits faster than in any other run of the same discipline
  const historic = others.filter(r => r.id !== run.id && r.discipline === run.discipline).flatMap(r => computeStats(r).splits);
  const splits = stats.splits.map(s => ({ ...s, isPB: !historic.some(h => h.label === s.label && h.duration <= s.duration) }));
  return (
    <>
      <ConsistencyCard stats={stats} />
      <VelocityChart splits={stats.splits} />
      <SplitTable splits={splits} bestHurdleIndex={stats.bestHurdleIndex} worstHurdleIndex={stats.worstHurdleIndex} />
      {run.hurdleCount > 0 && <HurdleAnalysis run={run} />}
    </>
  );
}
