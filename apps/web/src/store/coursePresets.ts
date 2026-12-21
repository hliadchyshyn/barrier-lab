import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { api } from '../lib/apiClient';
import type { CourseSpec } from '../types';

export interface UserCoursePreset {
  id: string;
  name: string;
  course: CourseSpec;
}

interface CoursePresetsStore {
  presets: UserCoursePreset[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (name: string, course: CourseSpec) => Promise<void>;
}

/** Custom course presets, stored in the user's profile on the server. */
export const useCoursePresets = create<CoursePresetsStore>((set, get) => ({
  presets: [],
  loaded: false,

  load: async () => {
    try {
      const profile = await api.get<{ coursePresets?: UserCoursePreset[] }>('/api/profile');
      set({ presets: profile.coursePresets ?? [], loaded: true });
    } catch {
      set({ loaded: true }); // offline: standard presets still work
    }
  },

  add: async (name, course) => {
    const next = [...get().presets, { id: uuidv4(), name, course }];
    const saved = await api.put<UserCoursePreset[]>('/api/profile/course-presets', next);
    set({ presets: saved });
  },
}));
