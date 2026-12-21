import { useEffect, useState } from 'react';
import { loadVideoUrl } from '../../lib/videoStorage';
import { api } from '../../lib/apiClient';

/** Playable URL of a run's video: a just-picked file, the copy on this device, or the server copy. */
export function useVideoSource(runId: string | undefined, file: File | undefined): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setSrc(url);
      return () => URL.revokeObjectURL(url);
    }
    if (!runId) return undefined;
    let mounted = true;
    let objectUrl: string | null = null;
    (async () => {
      const opfsUrl = await loadVideoUrl(runId);
      if (opfsUrl) {
        objectUrl = opfsUrl;
        if (mounted) setSrc(opfsUrl);
        return;
      }
      try {
        const { url } = await api.get<{ url: string }>(`/api/runs/${runId}/video-url`);
        if (mounted) setSrc(url);
      } catch {
        // no video available: the page shows a notice
      }
    })();
    return () => {
      mounted = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [runId, file]);
  return src;
}
