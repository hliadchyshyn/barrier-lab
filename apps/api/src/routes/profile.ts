import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { profiles } from '../db/schema';
import { requireAuth } from '../middleware/requireAuth';
import { adviceRulesSchema, coursePresetsSchema } from './runSchemas';
import type { AppVariables } from '../types';

export const profileRouter = new Hono<{ Variables: AppVariables }>();

profileRouter.use('*', requireAuth);

profileRouter.get('/', async (c) => {
  const userId = c.get('userId') as string;
  try {
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, userId));
    if (!profile) return c.json({ error: 'Not found' }, 404);
    return c.json(profile);
  } catch {
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Replaces the user's saved custom course presets (whole list; at most 50)
profileRouter.put('/course-presets', zValidator('json', coursePresetsSchema), async (c) => {
  const userId = c.get('userId') as string;
  const presets = c.req.valid('json');
  try {
    const [row] = await db.update(profiles).set({ coursePresets: presets })
      .where(eq(profiles.id, userId))
      .returning({ coursePresets: profiles.coursePresets });
    if (!row) return c.json({ error: 'Not found' }, 404);
    return c.json(row.coursePresets);
  } catch {
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Replaces the user's advice rules (whole list; at most 100)
profileRouter.put('/advice-rules', zValidator('json', adviceRulesSchema), async (c) => {
  const userId = c.get('userId') as string;
  const rules = c.req.valid('json');
  try {
    const [row] = await db.update(profiles).set({ adviceRules: rules })
      .where(eq(profiles.id, userId))
      .returning({ adviceRules: profiles.adviceRules });
    if (!row) return c.json({ error: 'Not found' }, 404);
    return c.json(row.adviceRules);
  } catch {
    return c.json({ error: 'Internal server error' }, 500);
  }
});
