import { create } from 'zustand';
import { api } from '../lib/apiClient';
import type { AdviceRule } from '../types';

interface AdviceRulesStore {
  rules: AdviceRule[];
  loaded: boolean;
  load: () => Promise<void>;
  save: (rules: AdviceRule[]) => Promise<void>;
}

/** The coach's advice rules, stored in the profile on the server. */
export const useAdviceRules = create<AdviceRulesStore>(set => ({
  rules: [],
  loaded: false,
  load: async () => {
    try {
      const profile = await api.get<{ adviceRules?: AdviceRule[] }>('/api/profile');
      set({ rules: profile.adviceRules ?? [], loaded: true });
    } catch {
      set({ loaded: true }); // offline: built-in advice still works
    }
  },
  save: async rules => {
    const saved = await api.put<AdviceRule[]>('/api/profile/advice-rules', rules);
    set({ rules: saved });
  },
}));
