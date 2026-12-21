import { describe, it, expect } from 'vitest';
import { app } from '../index';
import { commentSchema, newShareToken, TOKEN_RE } from './shares';

describe('share links', () => {
  it('makes unguessable URL-safe tokens', () => {
    const a = newShareToken(), b = newShareToken();
    expect(a).toMatch(TOKEN_RE);
    expect(a).not.toBe(b);
  });

  it('rejects malformed tokens before touching the database', async () => {
    expect((await app.request('/api/shared/short')).status).toBe(404);
  });

  it('keeps owner endpoints behind auth', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect((await app.request(`/api/runs/${id}/shares`, { method: 'POST' })).status).toBe(401);
    expect((await app.request(`/api/runs/${id}/comments`)).status).toBe(401);
    expect((await app.request('/api/profile/advice-rules', { method: 'PUT', body: '[]', headers: { 'Content-Type': 'application/json' } })).status).toBe(401);
  });

  it('validates comments', () => {
    expect(commentSchema.safeParse({ author: ' Coach ', text: 'Lean less at H3', videoTime: 3.2 }).data?.author).toBe('Coach');
    expect(commentSchema.safeParse({ author: '', text: 'x' }).success).toBe(false);
    expect(commentSchema.safeParse({ author: 'a', text: 'x'.repeat(1001) }).success).toBe(false);
    expect(commentSchema.safeParse({ author: 'a', text: 'x', extra: 1 }).success).toBe(false);
  });

  it('limits comment posting per client', async () => {
    const token = 'A'.repeat(43);
    const post = () => app.request(`/api/shared/${token}/comments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.9' }, body: '{}',
    });
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await post()).status);
    expect(statuses.slice(0, 10).every(s => s === 400)).toBe(true); // invalid body, rejected before the DB
    expect(statuses[10]).toBe(429);
  });
});
