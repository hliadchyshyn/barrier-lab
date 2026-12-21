import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { db } from '../../src/db';
import { useAutosave, type DraftPayload } from '../../src/features/annotate/useAutosave';

const base: DraftPayload = { events: [] };
const one: DraftPayload = { events: [{ type: 'start', videoTime: 1 }] };

beforeEach(async () => { await db.drafts.clear(); });

describe('useAutosave', () => {
  it('does nothing while the state equals what the server has', async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useAutosave('r1', base, base, upload, 10));
    await new Promise(r => setTimeout(r, 40));
    expect(upload).not.toHaveBeenCalled();
    expect(await db.drafts.get('r1')).toBeUndefined();
  });

  it('treats the same data with reordered keys as unchanged', async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    const server: DraftPayload = { events: [{ videoTime: 1, type: 'start' }], calibration: { fps: 30, mode: 'marks' } };
    const local: DraftPayload = { events: [{ type: 'start', videoTime: 1 }], calibration: { mode: 'marks', fps: 30 } };
    renderHook(() => useAutosave('r1', local, server, upload, 10));
    await new Promise(r => setTimeout(r, 40));
    expect(upload).not.toHaveBeenCalled();
  });

  it('writes a draft at once, uploads after the pause, then drops the draft', async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosave('r1', one, base, upload, 30));
    await waitFor(async () => expect((await db.drafts.get('r1'))?.events).toHaveLength(1));
    expect(result.current.status).toBe('pending');
    await waitFor(() => expect(upload).toHaveBeenCalledWith('r1', one));
    await waitFor(() => expect(result.current.status).toBe('saved'));
    expect(await db.drafts.get('r1')).toBeUndefined();
  });

  it('keeps the draft when the upload fails', async () => {
    const upload = vi.fn().mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAutosave('r1', one, base, upload, 10));
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect((await db.drafts.get('r1'))?.events).toEqual(one.events);
  });
});
