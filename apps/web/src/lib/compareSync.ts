import type { AnalysisEvent } from '../types';
import { eventKey } from './eventSlots';

/** Events (by key) marked in both runs, in run A's order: candidates to sync two videos on. */
export function commonEvents(a: AnalysisEvent[], b: AnalysisEvent[]): AnalysisEvent[] {
  const inB = new Set(b.map(eventKey));
  const seen = new Set<string>();
  return [...a].sort((x, y) => x.videoTime - y.videoTime).filter(e => {
    const k = eventKey(e);
    if (!inB.has(k) || seen.has(k) || e.type === 'touchdown' || e.type === 'toeoff') return false;
    seen.add(k);
    return true;
  });
}

/** Video B time = video A time + offset, so the chosen event shows at the same moment in both. */
export function syncOffset(a: AnalysisEvent[], b: AnalysisEvent[], key: string): number {
  const ta = a.find(e => eventKey(e) === key)?.videoTime;
  const tb = b.find(e => eventKey(e) === key)?.videoTime;
  return ta === undefined || tb === undefined ? 0 : tb - ta;
}
