import { describe, it, expect } from 'vitest';
import { createRunSchema, updateRunSchema, eventSchema, coursePresetsSchema, adviceRulesSchema } from './runSchemas';

const legacyRun = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Old', discipline: '110m-hurdles',
  date: '2026-06-01', hurdleCount: 10, notes: '', createdAt: 0,
  events: [{ type: 'start', videoTime: 0 }, { type: 'hurdle', hurdleIndex: 1, videoTime: 2.6 }],
};

describe('run schemas', () => {
  it('accepts a legacy-format run and defaults kind to hurdles', () => {
    const parsed = createRunSchema.parse(legacyRun);
    expect(createRunSchema.parse({ ...legacyRun, discipline: '60m-hurdles' }).discipline).toBe('60m-hurdles-men');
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

  it('accepts a shot put attempt with circle scale and shot taps', () => {
    const parsed = createRunSchema.safeParse({
      ...legacyRun, kind: 'shotput', hurdleCount: 0, discipline: 'custom',
      shot: { technique: 'rotational', hand: 'L', massKg: 7.26, resultM: 18.4 },
      calibration: { mode: 'none', fps: 120, circle: { x1: 1, y1: 2, x2: 3, y2: 4 }, shotTrack: [{ t: 2.5, x: 10, y: 20 }] },
      events: [{ type: 'sp-start', videoTime: 1 }, { type: 'sp-foot-off', videoTime: 1.5 }, { type: 'sp-release', videoTime: 2.4 }],
    });
    expect(parsed.success).toBe(true);
    expect(updateRunSchema.safeParse({ shot: { technique: 'spin', hand: 'R', massKg: 7.26 } }).success).toBe(false);
    expect(updateRunSchema.safeParse({ shot: null }).success).toBe(true);
  });

  it('accepts a static-camera cone rectangle and rejects one with three cones', () => {
    const img = [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }, { x: 7, y: 8 }];
    const cal = (pts: typeof img) => ({ mode: 'static-homography', fps: 60, homography: { img: pts, lengthM: 10, widthM: 1.22, startM: 20 } });
    expect(updateRunSchema.safeParse({ calibration: cal(img) }).success).toBe(true);
    expect(updateRunSchema.safeParse({ calibration: cal(img.slice(0, 3)) }).success).toBe(false);
  });

  it('accepts a panning-camera rectangle with the frame it was tapped in', () => {
    const img = [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }, { x: 7, y: 8 }];
    const cal = (extra: object) => ({ mode: 'pan-tracking', fps: 60, homography: { img, lengthM: 10, widthM: 1.22, startM: 0, ...extra } });
    expect(updateRunSchema.safeParse({ calibration: cal({ panning: true, time: 3.5 }) }).success).toBe(true);
    expect(updateRunSchema.safeParse({ calibration: cal({ time: -1 }) }).success).toBe(false);
    expect(updateRunSchema.safeParse({ calibration: cal({ panning: 'yes' }) }).success).toBe(false);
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

  it("accepts a coach's advice rules and rejects a metric of another kind of session", () => {
    const rule = { id: '6f1c2d3e-4b5a-4c6d-8e7f-8091a2b3c4d5', kind: 'sprint', metric: 'contactTime', op: '>', value: 0.12, text: 'Довгий контакт' };
    expect(adviceRulesSchema.safeParse([rule]).success).toBe(true);
    expect(adviceRulesSchema.safeParse([{ ...rule, metric: 'mvHipTO', value: 175 }]).success).toBe(true); // angle metrics
    expect(adviceRulesSchema.safeParse([{ ...rule, metric: 'v0' }]).success).toBe(false);
    expect(adviceRulesSchema.safeParse([{ ...rule, op: '>=' }]).success).toBe(false);
    expect(adviceRulesSchema.safeParse([{ ...rule, text: '' }]).success).toBe(false);
    expect(adviceRulesSchema.safeParse([{ ...rule, value: Infinity }]).success).toBe(false);
    expect(adviceRulesSchema.safeParse(Array(101).fill(rule)).success).toBe(false);
  });
});

