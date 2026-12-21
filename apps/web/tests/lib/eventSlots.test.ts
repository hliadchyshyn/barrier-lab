import { describe, it, expect } from 'vitest';
import { eventKey, moveEvent, nextSlot, placeEvent, removeEvent, slotsFor } from '../../src/lib/eventSlots';
import { HISTORY_LIMIT, initHistory, pushHistory, redo, undo } from '../../src/lib/eventHistory';
import { sprintCourse } from '../../src/lib/sprint';
import type { AnalysisEvent } from '../../src/types';

const hurdles = { kind: 'hurdles' as const, hurdleCount: 3, course: undefined };

describe('slots', () => {
  it('hurdles: start, H1..Hn, finish', () => {
    expect(slotsFor(hurdles).map(s => s.key)).toEqual(['start', 'h1', 'h2', 'h3', 'finish']);
  });

  it('sprint: start and optional first move, then marks; flying has marks only', () => {
    const run = { kind: 'sprint' as const, hurdleCount: 0, course: sprintCourse(20, [10, 20], 'blocks') };
    expect(slotsFor(run).map(s => s.key)).toEqual(['start', 'first-move', 'm0', 'm1']);
    const fly = { ...run, course: sprintCourse(20, [10, 20], 'flying') };
    expect(slotsFor(fly).map(s => s.key)).toEqual(['m0', 'm1']);
  });

  it('shot put: five events with legs mirrored for a left-hander', () => {
    const base = { kind: 'shotput' as const, hurdleCount: 0, course: undefined };
    const feet = (shot: { technique: 'glide' | 'rotational'; hand: 'R' | 'L' }) =>
      slotsFor({ ...base, shot: { ...shot, massKg: 7.26 } }).map(s => `${s.key}:${s.event.foot ?? ''}`);
    expect(feet({ technique: 'glide', hand: 'R' })).toEqual([
      'sp-start:', 'sp-foot-off:R', 'sp-power-position:R', 'sp-front-foot-down:L', 'sp-release:',
    ]);
    expect(feet({ technique: 'glide', hand: 'L' })).toEqual([
      'sp-start:', 'sp-foot-off:L', 'sp-power-position:L', 'sp-front-foot-down:R', 'sp-release:',
    ]);
    expect(feet({ technique: 'rotational', hand: 'R' })[1]).toBe('sp-foot-off:L');
  });

  it('next slot skips what is marked, in any order, and never offers first move', () => {
    const slots = slotsFor(hurdles);
    const events: AnalysisEvent[] = [{ type: 'finish', videoTime: 9 }, { type: 'hurdle', hurdleIndex: 1, videoTime: 3 }];
    expect(nextSlot(slots, events)?.key).toBe('start');
    const sprint = slotsFor({ kind: 'sprint', hurdleCount: 0, course: sprintCourse(10, [10], 'blocks') });
    expect(nextSlot(sprint, [{ type: 'start', videoTime: 1 }])?.key).toBe('m0');
  });
});

describe('editing', () => {
  const slots = slotsFor(hurdles);

  it('places a slot once; marking it again moves it', () => {
    let ev = placeEvent([], slots[2], 4); // H2 before anything else
    ev = placeEvent(ev, slots[0], 1);
    ev = placeEvent(ev, slots[2], 4.5);
    expect(ev.map(e => [eventKey(e), e.videoTime])).toEqual([['h2', 4.5], ['start', 1]]);
    expect(ev.every(e => e.source === 'manual')).toBe(true);
  });

  it('moving an auto event makes it manual and drops confidence; nothing is mutated', () => {
    const ev: AnalysisEvent[] = [{ type: 'hurdle', hurdleIndex: 1, videoTime: 2, source: 'auto', confidence: 0.7 }];
    const moved = moveEvent(ev, 0, 2.1);
    expect(moved[0]).toEqual({ type: 'hurdle', hurdleIndex: 1, videoTime: 2.1, source: 'manual' });
    expect(ev[0].videoTime).toBe(2);
    expect(moveEvent(ev, 0, -1)[0].videoTime).toBe(0);
  });

  it('removes by index', () => {
    expect(removeEvent([{ type: 'start', videoTime: 1 }, { type: 'finish', videoTime: 2 }], 0)).toEqual([{ type: 'finish', videoTime: 2 }]);
  });
});

describe('history', () => {
  it('undo and redo walk the full stack; a new change clears redo', () => {
    let h = initHistory(0);
    h = pushHistory(h, 1);
    h = pushHistory(h, 2);
    h = undo(undo(h));
    expect(h.present).toBe(0);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(1);
    h = pushHistory(h, 5);
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });

  it('ignores no-op changes and keeps at most the limit', () => {
    let h = initHistory(0);
    expect(pushHistory(h, 0)).toBe(h);
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) h = pushHistory(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
});

describe('takeoff slots', () => {
  it('puts a takeoff before each hurdle when enabled', () => {
    const keys = slotsFor({ kind: 'hurdles', hurdleCount: 2 }, { takeoffs: true }).map(s => s.key);
    expect(keys).toEqual(['start', 't1', 'h1', 't2', 'h2', 'finish']);
    expect(slotsFor({ kind: 'hurdles', hurdleCount: 2 }).map(s => s.key)).toEqual(['start', 'h1', 'h2', 'finish']);
  });
});
