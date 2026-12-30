import { create } from 'zustand';
import { db } from '../db';
import { deleteVideo } from '../lib/videoStorage';
import { api } from '../lib/apiClient';
import { toRun } from '../lib/runRecord';
import type { Run } from '../types';

interface RunsStore {
  runs: Run[];
  loaded: boolean;
  loadAll: () => Promise<void>;
  addRun: (run: Run) => Promise<void>;
  updateRun: (id: string, updates: Partial<Run>) => Promise<void>;
  deleteRun: (id: string) => Promise<void>;
  compareIds: [string | null, string | null];
  setCompareId: (slot: 0 | 1, id: string | null) => void;
}

export const useRunsStore = create<RunsStore>((set) => ({
  runs: [],
  loaded: false,
  compareIds: [null, null],

  loadAll: async () => {
    try {
      const rows = await api.get<Record<string, unknown>[]>('/api/runs');
      const runs = rows.map(toRun);
      await db.runs.clear();
      await db.runs.bulkPut(runs);
      set({ runs, loaded: true });
    } catch {
      // Offline fallback: serve from Dexie cache
      const runs = await db.runs.orderBy('createdAt').reverse().toArray();
      set({ runs, loaded: true });
    }
  },

  addRun: async (run) => {
    const row = await api.post<Record<string, unknown>>('/api/runs', run);
    const saved = toRun(row);
    await db.runs.put(saved);
    set(s => ({ runs: [saved, ...s.runs] }));
  },

  updateRun: async (id, updates) => {
    const row = await api.patch<Record<string, unknown>>(`/api/runs/${id}`, updates);
    const saved = toRun(row);
    await db.runs.update(id, updates);
    set(s => ({ runs: s.runs.map(r => r.id === id ? saved : r) }));
  },

  deleteRun: async (id) => {
    // The server finds the stored video through the run row, so the video goes first
    await api.delete(`/api/runs/${id}/video`).catch(() => {});
    await api.delete(`/api/runs/${id}`);
    // Only after the server confirmed: the local video may be the only copy
    await Promise.all([db.runs.delete(id), deleteVideo(id)]);
    set(s => ({ runs: s.runs.filter(r => r.id !== id) }));
  },

  setCompareId: (slot, id) => {
    set(s => {
      const ids: [string | null, string | null] = [...s.compareIds] as [string | null, string | null];
      ids[slot] = id;
      return { compareIds: ids };
    });
  },
}));
