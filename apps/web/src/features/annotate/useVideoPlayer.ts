import { useRef, useState, useCallback, useEffect } from 'react';
import { DEFAULT_FPS, stepFrameTime } from '../../lib/frameTiming';

export const SPEEDS = [0.25, 0.5, 1, 2];

export function useVideoPlayer(
  _videoSrc: string | null,
  externalRef?: React.RefObject<HTMLVideoElement | null>,
  fps: number = DEFAULT_FPS,
) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const videoRef = (externalRef ?? internalRef) as React.RefObject<HTMLVideoElement>;
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTimeUpdate = () => setCurrentTime(video.currentTime);
    const onDuration   = () => setDuration(video.duration);
    const onPlay       = () => setPlaying(true);
    const onPause      = () => setPlaying(false);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onDuration);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onDuration);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.paused ? v.play() : v.pause();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const seekTo = useCallback((time: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(time, v.duration || 0));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** n frames forward (negative = back), landing mid-frame. */
  const stepFrames = useCallback((n: number) => {
    const v = videoRef.current;
    if (!v || n === 0) return;
    v.pause();
    seekTo(stepFrameTime(v.currentTime, fps, n));
  }, [seekTo, fps]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeRate = useCallback((rate: number) => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
    setPlaybackRate(rate);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof HTMLElement && e.target.closest('[role="slider"], button')) {
        if (e.code === 'Space') return; // let a focused control handle its own keys
      }
      const step = e.shiftKey ? 10 : 1;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.code === 'ArrowLeft' || e.key === ',') { e.preventDefault(); stepFrames(-step); }
      else if (e.code === 'ArrowRight' || e.key === '.') { e.preventDefault(); stepFrames(step); }
      else if (/^Digit[1-4]$/.test(e.code) && !e.ctrlKey && !e.metaKey) changeRate(SPEEDS[Number(e.code.slice(5)) - 1]);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [togglePlay, stepFrames, changeRate]);

  return { videoRef, currentTime, duration, playing, playbackRate, togglePlay, seekTo, stepFrames, changeRate };
}
