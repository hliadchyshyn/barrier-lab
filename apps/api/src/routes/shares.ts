import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { runComments, runShares, runs } from '../db/schema';
import { requireAuth } from '../middleware/requireAuth';
import { getDownloadUrl } from '../lib/r2';
import { clientIp, rateLimit } from '../lib/rateLimit';
import type { AppVariables } from '../types';

/** 32 random bytes, base64url: 43 characters. */
export const newShareToken = () => randomBytes(32).toString('base64url');
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const commentSchema = z.strictObject({
  author:    z.string().trim().min(1).max(60),
  text:      z.string().trim().min(1).max(1000),
  videoTime: z.number().min(0).max(36000).optional(),
});

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---- owner side: /api/runs/:id/shares, /api/runs/:id/comments ----
export const ownerSharesRouter = new Hono<{ Variables: AppVariables }>();
ownerSharesRouter.use('*', requireAuth);

async function ownRun(userId: string, id: string) {
  if (!uuidRe.test(id)) return null;
  const [run] = await db.select({ id: runs.id }).from(runs).where(and(eq(runs.id, id), eq(runs.userId, userId)));
  return run ?? null;
}

ownerSharesRouter.post('/:id/shares', async (c) => {
  const id = c.req.param('id');
  if (!(await ownRun(c.get('userId'), id))) return c.json({ error: 'Not found' }, 404);
  const [row] = await db.insert(runShares).values({ runId: id, token: newShareToken() }).returning();
  return c.json(row, 201);
});

ownerSharesRouter.get('/:id/shares', async (c) => {
  const id = c.req.param('id');
  if (!(await ownRun(c.get('userId'), id))) return c.json({ error: 'Not found' }, 404);
  return c.json(await db.select().from(runShares).where(eq(runShares.runId, id)).orderBy(desc(runShares.createdAt)));
});

ownerSharesRouter.delete('/:id/shares/:shareId', async (c) => {
  const id = c.req.param('id'), shareId = c.req.param('shareId');
  if (!uuidRe.test(shareId) || !(await ownRun(c.get('userId'), id))) return c.json({ error: 'Not found' }, 404);
  const [row] = await db.delete(runShares).where(and(eq(runShares.id, shareId), eq(runShares.runId, id))).returning();
  return row ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404);
});

ownerSharesRouter.get('/:id/comments', async (c) => {
  const id = c.req.param('id');
  if (!(await ownRun(c.get('userId'), id))) return c.json({ error: 'Not found' }, 404);
  return c.json(await db.select().from(runComments).where(eq(runComments.runId, id)).orderBy(asc(runComments.createdAt)));
});

ownerSharesRouter.delete('/:id/comments/:commentId', async (c) => {
  const id = c.req.param('id'), commentId = c.req.param('commentId');
  if (!uuidRe.test(commentId) || !(await ownRun(c.get('userId'), id))) return c.json({ error: 'Not found' }, 404);
  const [row] = await db.delete(runComments).where(and(eq(runComments.id, commentId), eq(runComments.runId, id))).returning();
  return row ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404);
});

// ---- public side: /api/shared/:token ----
export const sharedRouter = new Hono();

// Unknown tokens are guessed at most this often; comments are rarer still
sharedRouter.use('/:token', rateLimit({ limit: 120, windowMs: 60_000, key: c => `r:${clientIp(c)}` }));
sharedRouter.use('/:token/comments', rateLimit({ limit: 10, windowMs: 10 * 60_000, key: c => `c:${clientIp(c)}` }));

async function shareByToken(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  const [share] = await db.select().from(runShares).where(eq(runShares.token, token));
  return share ?? null;
}

sharedRouter.get('/:token', async (c) => {
  const share = await shareByToken(c.req.param('token'));
  if (!share) return c.json({ error: 'Not found' }, 404);
  const [run] = await db.select().from(runs).where(eq(runs.id, share.runId));
  if (!run) return c.json({ error: 'Not found' }, 404);
  const comments = await db.select().from(runComments).where(eq(runComments.runId, run.id)).orderBy(asc(runComments.createdAt));
  const videoUrl = run.videoKey && run.videoUploaded ? await getDownloadUrl(run.videoKey).catch(() => null) : null;
  // Only what the coach needs: no owner id, storage key or season
  const { userId: _u, videoKey: _k, seasonId: _s, videoUploaded: _v, metrics: _m, ...shared } = run;
  return c.json({ run: shared, videoUrl, comments: comments.map(({ shareId: _sh, ...rest }) => rest) });
});

sharedRouter.post('/:token/comments', zValidator('json', commentSchema), async (c) => {
  const share = await shareByToken(c.req.param('token'));
  if (!share) return c.json({ error: 'Not found' }, 404);
  const body = c.req.valid('json');
  const [row] = await db.insert(runComments).values({ ...body, runId: share.runId, shareId: share.id }).returning();
  const { shareId: _sh, ...rest } = row;
  return c.json(rest, 201);
});
