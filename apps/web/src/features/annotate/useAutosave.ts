import { useCallback, useEffect, useRef, useState } from 'react';
import { db, type DraftEntry } from '../../db';
import type { AnalysisEvent, Calibration } from '../../types';

export interface DraftPayload {
  events: AnalysisEvent[];
  calibration?: Calibration;
}

/** saved = on the server; pending = on this device, syncing; offline = on this device, sync failed. */
export type SaveStatus = 'saved' | 'pending' | 'offline';

// Key order is not stable (Postgres jsonb reorders), so compare with sorted keys
const sortKeys = (_k: string, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v;
const key = (p: DraftPayload) => JSON.stringify({ events: p.events, calibration: p.calibration }, sortKeys);

/** Unsynced draft for a run: undefined while loading, null when there is none. */
export function useDraft(runId: string | undefined): DraftEntry | null | undefined {
  const [draft, setDraft] = useState<DraftEntry | null | undefined>(undefined);
  useEffect(() => {
    if (!runId) return;
    let live = true;
    db.drafts.get(runId).then(d => live && setDraft(d ?? null), () => live && setDraft(null));
    return () => { live = false; };
  }, [runId]);
  return draft;
}

/**
 * Every change goes to Dexie at once (a closed tab loses nothing), then to the server after a pause.
 * `baseline` is what the server already has; `payload` is null until the page has adopted its state.
 */
export function useAutosave(
  runId: string | undefined,
  payload: DraftPayload | null,
  baseline: DraftPayload | null,
  upload: (runId: string, p: DraftPayload) => Promise<void>,
  delayMs = 1500,
): { status: SaveStatus; flush: () => Promise<void> } {
  const [status, setStatus] = useState<SaveStatus>('saved');
  const json = payload ? key(payload) : null;
  const synced = useRef<string | null>(null);
  const pending = useRef<string | null>(null);
  const uploadRef = useRef(upload);
  uploadRef.current = upload;

  if (synced.current === null && baseline) synced.current = key(baseline);

  const flush = useCallback(async () => {
    const j = pending.current;
    if (!runId || !j || j === synced.current) return;
    try {
      await uploadRef.current(runId, JSON.parse(j));
      synced.current = j;
      // Delete the draft only if nothing newer was written meanwhile
      const d = await db.drafts.get(runId);
      if (d && key(d) === j) await db.drafts.delete(runId);
      if (pending.current === j) setStatus('saved');
    } catch {
      setStatus('offline');
    }
  }, [runId]);

  useEffect(() => {
    if (!runId || json === null || json === synced.current) return;
    pending.current = json;
    setStatus('pending');
    db.drafts.put({ runId, ...JSON.parse(json), savedAt: Date.now() }).catch(() => setStatus('offline'));
    const id = window.setTimeout(flush, delayMs);
    return () => window.clearTimeout(id);
  }, [runId, json, flush, delayMs]);

  // Leaving the page, hiding the tab or coming back online: sync now
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const onFlush = () => void flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onFlush);
    window.addEventListener('online', onFlush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onFlush);
      window.removeEventListener('online', onFlush);
      void flush();
    };
  }, [flush]);

  return { status, flush };
}
