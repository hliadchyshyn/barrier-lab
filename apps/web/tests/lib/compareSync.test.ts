import { describe, it, expect } from 'vitest';
import { commonEvents, syncOffset } from '../../src/lib/compareSync';
import type { AnalysisEvent } from '../../src/types';

const a: AnalysisEvent[] = [
  { type: 'start', videoTime: 2 }, { type: 'hurdle', hurdleIndex: 1, videoTime: 4.6 }, { type: 'hurdle', hurdleIndex: 3, videoTime: 6.6 },
  { type: 'touchdown', foot: 'L', videoTime: 5 },
];
const b: AnalysisEvent[] = [
  { type: 'hurdle', hurdleIndex: 3, videoTime: 8.1 }, { type: 'start', videoTime: 1 }, { type: 'hurdle', hurdleIndex: 1, videoTime: 3.7 },
];

describe('compare sync', () => {
  it('lists events marked in both runs, without foot contacts', () => {
    expect(commonEvents(a, b).map(e => e.type + (e.hurdleIndex ?? ''))).toEqual(['start', 'hurdle1', 'hurdle3']);
  });

  it('offsets B so the chosen event coincides', () => {
    expect(syncOffset(a, b, 'start')).toBe(-1);   // A at 2 s shows B at 1 s
    expect(syncOffset(a, b, 'h3')).toBeCloseTo(1.5, 9);
    expect(syncOffset(a, b, 'finish')).toBe(0);
  });
});
