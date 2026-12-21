import {
  pgTable, pgEnum, uuid, text, boolean,
  date, jsonb, timestamp, integer, doublePrecision, index, uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { AdviceRule, AnalysisEvent, CourseSpec, Calibration, ShotSpec } from '@barrier-lab/types';

export interface UserCoursePreset { id: string; name: string; course: CourseSpec }

export const roleEnum = pgEnum('role', ['athlete', 'coach', 'admin']);
export const membershipStatusEnum = pgEnum('membership_status', ['pending', 'active', 'revoked']);

// id is text to match better-auth user.id type
export const profiles = pgTable('profiles', {
  id:          text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  role:        roleEnum('role').default('athlete').notNull(),
  coursePresets: jsonb('course_presets').notNull().$type<UserCoursePreset[]>().default([]),
  adviceRules: jsonb('advice_rules').notNull().$type<AdviceRule[]>().default([]),
  createdAt:   timestamp('created_at').defaultNow().notNull(),
});

export const seasons = pgTable('seasons', {
  id:         uuid('id').primaryKey().defaultRandom(),
  userId:     text('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  name:       text('name').notNull(),
  discipline: text('discipline').notNull(),
  startedAt:  date('started_at').notNull(),
  endedAt:    date('ended_at'),
  createdAt:  timestamp('created_at').defaultNow().notNull(),
});

export const runs = pgTable('runs', {
  id:            uuid('id').primaryKey(),
  userId:        text('user_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  seasonId:      uuid('season_id').references(() => seasons.id, { onDelete: 'set null' }),
  name:          text('name').notNull(),
  kind:          text('kind').notNull().default('hurdles'),
  discipline:    text('discipline').notNull(),
  date:          date('date').notNull(),
  hurdleCount:   integer('hurdle_count').notNull(),
  events:        jsonb('events').notNull().$type<AnalysisEvent[]>().default([]),
  course:        jsonb('course').$type<CourseSpec>(),
  calibration:   jsonb('calibration').$type<Calibration>(),
  shot:          jsonb('shot').$type<ShotSpec>(),
  metrics:       jsonb('metrics').$type<Record<string, number | null>>(), // summary cache for trends
  notes:         text('notes').notNull().default(''),
  videoKey:      text('video_key'),
  videoUploaded: boolean('video_uploaded').notNull().default(false),
  createdAt:     timestamp('created_at').defaultNow().notNull(),
});

export const teamMemberships = pgTable('team_memberships', {
  id:        uuid('id').primaryKey().defaultRandom(),
  coachId:   text('coach_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  athleteId: text('athlete_id').notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  status:    membershipStatusEnum('status').default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const runShares = pgTable('run_shares', {
  id:         uuid('id').primaryKey().defaultRandom(),
  runId:      uuid('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
  sharedWith: text('shared_with').references(() => profiles.id, { onDelete: 'cascade' }),
  token:      text('token'),
  createdAt:  timestamp('created_at').defaultNow().notNull(),
}, (t) => [uniqueIndex('run_shares_token_idx').on(t.token)]);

/** Comments left through a share link (by a coach without an account). */
export const runComments = pgTable('run_comments', {
  id:        uuid('id').primaryKey().defaultRandom(),
  runId:     uuid('run_id').notNull().references(() => runs.id, { onDelete: 'cascade' }),
  shareId:   uuid('share_id').references(() => runShares.id, { onDelete: 'set null' }),
  author:    text('author').notNull(),
  text:      text('text').notNull(),
  videoTime: doublePrecision('video_time'), // video s the comment points at, if any
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [index('run_comments_run_idx').on(t.runId)]);

export * from './auth-schema';
