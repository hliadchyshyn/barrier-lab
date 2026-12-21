import { describe, it, expect } from 'vitest';
import { createRunSchema, updateRunSchema, eventSchema, coursePresetsSchema } from './runSchemas';

const legacyRun = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Old', discipline: '110m-hurdles',
  date: '2026-06-01', hurdleCount: 10, notes: '', createdAt: 0,
  events: [{ type: 'start', videoTime: 0 }, { type: 'hurdle', hurdleIndex: 1, videoTime: 2.6 }],
};

describe('run schemas', () => {
  it('accepts a legacy-format run and defaults kind to hurdles', () => {
    const parsed = createRunSchema.parse(legacyRun);
    expect(parsed.kind).toBe('hurdles');
  });

  it('accepts a custom course, calibration and new event types', () => {
    const parsed = createRunSchema.safeParse({
      ...legacyRun, kind: 'sprint', hurdleCount: 0, discipline: 'custom',
      course: { distance: 30, hurdleCount: 0, marks: [0, 10, 20, 30] },
      calibration: { mode: 'marks', fps: 120, slowMoFactor: 4 },
      events: [
        { type: 'mark', markIndex: 2, videoTime: 1.9, source: 'auto', confidence: 0.8 },
        { type: 'touchdown', foot: 'L', videoTime: 2.0, source: 'manual' },
        { type: 'takeoff', hurdleIndex: 2, videoTime: 2.4 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects unknown fields at every level', () => {
    expect(createRunSchema.safeParse({ ...legacyRun, hack: 1 }).success).toBe(false);
    expect(eventSchema.safeParse({ type: 'start', videoTime: 0, extra: true }).success).toBe(false);
    expect(updateRunSchema.safeParse({ course: { distance: 40, hurdleCount: 0, marks: [], x: 1 } }).success).toBe(false);
  });

  it('rejects unknown event types and out-of-range values', () => {
    expect(eventSchema.safeParse({ type: 'teleport', videoTime: 0 }).success).toBe(false);
    expect(eventSchema.safeParse({ type: 'touchdown', foot: 'X', videoTime: 0 }).success).toBe(false);
    expect(createRunSchema.safeParse({ ...legacyRun, hurdleCount: 16 }).success).toBe(false);
  });

  it('validates user course presets', () => {
    const preset = { id: legacyRun.id, name: '40m short', course: { distance: 40, hurdleCount: 4, firstHurdle: 12, spacing: 8, marks: [12, 20, 28, 36] } };
    expect(coursePresetsSchema.safeParse([preset]).success).toBe(true);
    expect(coursePresetsSchema.safeParse([{ ...preset, name: ' ' }]).success).toBe(false);
  });
});
