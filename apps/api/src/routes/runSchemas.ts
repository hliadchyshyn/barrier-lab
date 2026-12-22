import { z } from 'zod';
import { EVENT_TYPES, METRICS, normalizeDiscipline, type EventType } from '@barrier-lab/types';

// Every object is strict: unknown fields are rejected, not silently stored in jsonb.
export const courseSchema = z.strictObject({
  distance:     z.number().positive().max(1000),
  hurdleCount:  z.number().int().min(0).max(15),
  firstHurdle:  z.number().positive().optional(),
  spacing:      z.union([z.number().positive(), z.array(z.number().positive()).max(14)]).optional(),
  hurdleHeight: z.number().positive().max(2).optional(),
  marks:        z.array(z.number().min(0).max(1000)).max(200),
  startType:    z.enum(['blocks', 'standing', 'flying']).optional(),
});

export const calibrationSchema = z.strictObject({
  mode:         z.enum(['none', 'marks', 'static-homography', 'pan-tracking']),
  points:       z.array(z.strictObject({
    t: z.number().min(0), markIndex: z.number().int().min(0), x: z.number(), y: z.number(),
  })).max(1000).optional(),
  fps:          z.number().positive().max(2000),
  slowMoFactor: z.number().positive().max(100).optional(),
  bodyMassKg:   z.number().positive().max(300).optional(),
  heightM:      z.number().positive().max(3).optional(),
  windMs:       z.number().min(-20).max(20).optional(),
  startDistanceM: z.number().min(0).max(1000).optional(),
  circle:       z.strictObject({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }).optional(),
  shotTrack:    z.array(z.strictObject({ t: z.number().min(0), x: z.number(), y: z.number() })).max(100).optional(),
  homography:   z.strictObject({
    img:     z.array(z.strictObject({ x: z.number(), y: z.number() })).length(4),
    lengthM: z.number().positive().max(200),
    widthM:  z.number().positive().max(50),
    startM:  z.number().min(0).max(1000),
    time:    z.number().min(0).max(36000).optional(),
    panning: z.boolean().optional(),
  }).optional(),
});

export const shotSchema = z.strictObject({
  technique: z.enum(['glide', 'rotational']),
  hand:      z.enum(['R', 'L']),
  massKg:    z.number().positive().max(10),
  resultM:   z.number().positive().max(30).optional(),
});

export const eventSchema = z.strictObject({
  type:        z.enum(EVENT_TYPES as [EventType, ...EventType[]]),
  hurdleIndex: z.number().int().min(1).optional(),
  markIndex:   z.number().int().min(0).optional(),
  foot:        z.enum(['L', 'R']).optional(),
  source:      z.enum(['manual', 'auto']).optional(),
  confidence:  z.number().min(0).max(1).optional(),
  videoTime:   z.number().min(0),
});

const kindSchema    = z.enum(['hurdles', 'sprint', 'shotput']);
const metricsSchema = z.record(z.string().max(64), z.number().nullable());
const eventsSchema  = z.array(eventSchema).max(5000);

export const createRunSchema = z.strictObject({
  id:          z.string().uuid(),
  name:        z.string().min(1),
  kind:        kindSchema.default('hurdles'),
  discipline:  z.string().min(1).transform(normalizeDiscipline),
  date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hurdleCount: z.number().int().min(0).max(15),
  course:      courseSchema.optional(),
  calibration: calibrationSchema.optional(),
  shot:        shotSchema.optional(),
  metrics:     metricsSchema.optional(),
  events:      eventsSchema.default([]),
  notes:       z.string().default(''),
  seasonId:    z.string().uuid().optional(),
  createdAt:   z.number(),
});

export const updateRunSchema = z.strictObject({
  events:      eventsSchema.optional(),
  notes:       z.string().optional(),
  seasonId:    z.string().uuid().nullable().optional(),
  name:        z.string().min(1).optional(),
  kind:        kindSchema.optional(),
  discipline:  z.string().min(1).transform(normalizeDiscipline).optional(),
  hurdleCount: z.number().int().min(0).max(15).optional(),
  course:      courseSchema.nullable().optional(),
  calibration: calibrationSchema.nullable().optional(),
  shot:        shotSchema.nullable().optional(),
  metrics:     metricsSchema.nullable().optional(),
});

export const coursePresetsSchema = z.array(z.strictObject({
  id:     z.string().uuid(),
  name:   z.string().trim().min(1).max(60),
  course: courseSchema,
})).max(50);

const ruleBase = { id: z.string().uuid(), op: z.enum(['<', '>']), value: z.number().finite(), text: z.string().trim().min(1).max(300) };
/** A coach's advice rules (whole list); each metric must belong to the rule's kind of session. */
export const adviceRulesSchema = z.array(z.discriminatedUnion('kind', [
  z.strictObject({ ...ruleBase, kind: z.literal('hurdles'), metric: z.enum(METRICS.hurdles) }),
  z.strictObject({ ...ruleBase, kind: z.literal('sprint'), metric: z.enum(METRICS.sprint) }),
  z.strictObject({ ...ruleBase, kind: z.literal('shotput'), metric: z.enum(METRICS.shotput) }),
])).max(100);
