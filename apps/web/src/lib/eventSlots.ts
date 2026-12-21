import type { AnalysisEvent, Run } from '../types';
import { footOffLeg, shotLegs } from './shotput';

/** One markable event of a session: start, hurdle n, sprint mark i, finish… */
export interface Slot {
  key: string;
  event: Omit<AnalysisEvent, 'videoTime'>;
  optional?: boolean; // never offered as the "next" action
}

/** Identity of an event: marking the same slot again replaces it instead of adding a duplicate. */
export function eventKey(e: Pick<AnalysisEvent, 'type' | 'hurdleIndex' | 'markIndex'> & Partial<Pick<AnalysisEvent, 'foot' | 'videoTime'>>): string {
  if (e.type === 'hurdle') return `h${e.hurdleIndex}`;
  if (e.type === 'takeoff') return `t${e.hurdleIndex}`;
  if (e.type === 'mark') return `m${e.markIndex}`;
  // Foot contacts repeat: one per step
  if (e.type === 'touchdown' || e.type === 'toeoff') return `${e.type}:${e.foot ?? '?'}:${(e.videoTime ?? 0).toFixed(3)}`;
  return e.type;
}

function slot(event: Slot['event'], optional = false): Slot {
  return { key: eventKey(event), event, ...(optional ? { optional } : {}) };
}

/** `takeoffs`: also mark the takeoff before each hurdle (for clearance and ground times). */
export function slotsFor(run: Pick<Run, 'kind' | 'hurdleCount' | 'course' | 'shot'>, { takeoffs = false } = {}): Slot[] {
  if (run.kind === 'shotput') {
    // the foot names the leg for this thrower (mirrored for a left-hander), so labels need no settings
    const spec = run.shot ?? { technique: 'glide', hand: 'R' };
    const legs = shotLegs(spec.hand);
    return [
      slot({ type: 'sp-start' }),
      slot({ type: 'sp-foot-off', foot: footOffLeg(spec) }),
      slot({ type: 'sp-power-position', foot: legs.rear }),
      slot({ type: 'sp-front-foot-down', foot: legs.front }),
      slot({ type: 'sp-release' }),
    ];
  }
  if (run.kind === 'sprint') {
    const marks = (run.course?.marks ?? []).map((_, i) => slot({ type: 'mark', markIndex: i }));
    return run.course?.startType === 'flying'
      ? marks
      : [slot({ type: 'start' }), slot({ type: 'first-move' }, true), ...marks];
  }
  return [
    slot({ type: 'start' }),
    ...Array.from({ length: run.hurdleCount }, (_, i) => [
      ...(takeoffs ? [slot({ type: 'takeoff', hurdleIndex: i + 1 })] : []),
      slot({ type: 'hurdle', hurdleIndex: i + 1 }),
    ]).flat(),
    slot({ type: 'finish' }),
  ];
}

/** First required slot not marked yet, in race order; null when all are done. */
export function nextSlot(slots: Slot[], events: AnalysisEvent[]): Slot | null {
  const done = new Set(events.map(eventKey));
  return slots.find(s => !s.optional && !done.has(s.key)) ?? null;
}

/** Marks a slot at `time` in any order; an already marked slot is moved there. */
export function placeEvent(events: AnalysisEvent[], s: Slot, time: number): AnalysisEvent[] {
  const evt: AnalysisEvent = { ...s.event, source: 'manual', videoTime: Math.max(0, time) };
  const idx = events.findIndex(e => eventKey(e) === s.key);
  return idx < 0 ? [...events, evt] : events.map((e, i) => (i === idx ? evt : e));
}

/** A hand-corrected event is manual from then on, even if it was suggested automatically. */
export function moveEvent(events: AnalysisEvent[], idx: number, time: number): AnalysisEvent[] {
  return events.map((e, i) => {
    if (i !== idx) return e;
    const { confidence: _dropped, ...rest } = e;
    return { ...rest, source: 'manual', videoTime: Math.max(0, time) };
  });
}

export function removeEvent(events: AnalysisEvent[], idx: number): AnalysisEvent[] {
  return events.filter((_, i) => i !== idx);
}
