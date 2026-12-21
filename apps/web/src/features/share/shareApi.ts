import { api } from '../../lib/apiClient';
import type { Run } from '../../types';

export interface Share { id: string; token: string; createdAt: string }
export interface RunComment { id: string; author: string; text: string; videoTime: number | null; createdAt: string }
export interface SharedRun { run: Record<string, unknown>; videoUrl: string | null; comments: RunComment[] }

export const shareLink = (token: string) => `${window.location.origin}/shared/${token}`;

export const shareApi = {
  list:    (runId: string) => api.get<Share[]>(`/api/runs/${runId}/shares`),
  create:  (runId: string) => api.post<Share>(`/api/runs/${runId}/shares`, {}),
  revoke:  (runId: string, id: string) => api.delete<{ ok: true }>(`/api/runs/${runId}/shares/${id}`),
  comments: (runId: string) => api.get<RunComment[]>(`/api/runs/${runId}/comments`),
  deleteComment: (runId: string, id: string) => api.delete<{ ok: true }>(`/api/runs/${runId}/comments/${id}`),
  // public, by token
  shared:  (token: string) => api.get<SharedRun>(`/api/shared/${encodeURIComponent(token)}`),
  comment: (token: string, body: { author: string; text: string; videoTime?: number }) =>
    api.post<RunComment>(`/api/shared/${encodeURIComponent(token)}/comments`, body),
};

export type { Run };
