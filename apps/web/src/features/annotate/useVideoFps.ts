import { useEffect, useState } from 'react';
import { DEFAULT_FPS, estimateFps } from '../../lib/frameTiming';

const PROBE_FRAMES = 12;
const PROBE_TIMEOUT_MS = 3000;

// Plays a few frames muted at 0.25× (so even 120–240 fps fit the display refresh) and reads media times
async function probeFps(video: HTMLVideoElement): Promise<number | null> {
  if (!('requestVideoFrameCallback' in video)) return null;
  const saved = { time: video.currentTime, muted: video.muted, rate: video.playbackRate };
  const times: number[] = [];
  // A seek by the user during the probe wins over restoring the old position
  let userTime: number | null = null;
  const onSeeking = () => { userTime = video.currentTime; };
  video.addEventListener('seeking', onSeeking);
  video.muted = true;
  video.playbackRate = 0.25;
  try {
    await video.play();
    await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, PROBE_TIMEOUT_MS);
      const onFrame: VideoFrameRequestCallback = (_now, meta) => {
        times.push(meta.mediaTime);
        if (times.length >= PROBE_FRAMES) { clearTimeout(timer); resolve(); }
        else video.requestVideoFrameCallback(onFrame);
      };
      video.requestVideoFrameCallback(onFrame);
    });
  } catch {
    return null; // autoplay blocked or decode error — caller keeps the default and user can set fps manually
  } finally {
    video.removeEventListener('seeking', onSeeking);
    video.pause();
    video.muted = saved.muted;
    video.playbackRate = saved.rate;
    video.currentTime = userTime ?? saved.time;
  }
  return estimateFps(times);
}

/** Real frame rate of the loaded video; saved value, else detected once per source; overridable. */
export function useVideoFps(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  src: string | null,
  savedFps?: number,
) {
  const [fps, setFps] = useState(savedFps ?? DEFAULT_FPS);
  const [detected, setDetected] = useState(false);
  useEffect(() => { if (savedFps) setFps(savedFps); }, [savedFps]);

  useEffect(() => {
    const video = videoRef.current;
    // A saved value was confirmed (or corrected) by the user, so it wins over detection
    if (!video || !src || savedFps) return;
    let cancelled = false;
    setDetected(false);
    const run = () => {
      probeFps(video).then(result => {
        if (cancelled || result === null) return;
        setFps(result);
        setDetected(true);
      });
    };
    if (video.readyState >= 1) run();
    else video.addEventListener('loadedmetadata', run, { once: true });
    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', run);
    };
  }, [videoRef, src, savedFps]);

  return { fps, setFps, detected };
}
