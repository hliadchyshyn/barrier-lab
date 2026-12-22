import { useEffect, useState } from 'react';
import { db } from '../../../db';
import { savedPicks, type RawPoseFrame } from '../../../lib/athleteTrack';
import type { FrameSize } from '../../../lib/poseMath';
import { cacheKey, MODEL_STORAGE_KEY } from '../usePose';
import { derivePoseSeries, type PoseSeries } from './derive';
import type { PoseModel } from './protocol';

export interface CachedPose extends PoseSeries { size: FrameSize }

/** The pose analysis saved on this device for a run (the selected model first), or null. */
export function useCachedPose(runId: string | undefined): CachedPose | null {
  const [pose, setPose] = useState<CachedPose | null>(null);
  useEffect(() => {
    if (!runId) return;
    let live = true;
    const preferred = cacheKey((localStorage.getItem(MODEL_STORAGE_KEY) as PoseModel) || 'lite');
    db.poseCache.where('runId').equals(runId).toArray().then(entries => {
      const entry = entries.find(e => e.modelVersion === preferred) ?? entries[0];
      const frames = (entry?.frames ?? []) as RawPoseFrame[];
      const picks = savedPicks(frames, entry?.picks, entry?.pick);
      if (!live || !entry?.size || !picks.length) return;
      setPose({ ...derivePoseSeries(frames, picks, entry.size, undefined, entry.edits), size: entry.size });
    }).catch(() => undefined);
    return () => { live = false; };
  }, [runId]);
  return pose;
}
