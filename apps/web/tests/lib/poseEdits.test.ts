import { describe, it, expect } from 'vitest';
import { applyEdits } from '../../src/features/annotate/pose/derive';

const lm = (x: number) => Array.from({ length: 33 }, () => ({ x, y: 0.5, visibility: 0.4 }));

describe('pose edits', () => {
  it('replaces only the moved points of the edited frame and marks them visible', () => {
    const out = applyEdits([lm(0.1), lm(0.2), null], { 1: { 25: { x: 0.9, y: 0.8 } }, 2: { 0: { x: 0, y: 0 } } });
    expect(out[0]).toEqual(lm(0.1));
    expect(out[1]![25]).toEqual({ x: 0.9, y: 0.8, visibility: 1 });
    expect(out[1]![24]).toEqual({ x: 0.2, y: 0.5, visibility: 0.4 });
    expect(out[2]).toBeNull(); // no athlete tracked in that frame: nothing to correct
  });

  it('leaves the series unchanged without edits', () => {
    const s = [lm(0.3)];
    expect(applyEdits(s)).toEqual(s);
  });
});
