import { useRef, useState, useCallback } from 'react';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { detectHurdlePhase, type HurdlePhase } from './angleConfig';
import { computeAngles, type PoseAngles, type FrameSize } from '../../lib/poseMath';

export type { HurdlePhase, PoseAngles };

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface FrameAnalysis {
  time: number;
  angles: PoseAngles;
  phase: HurdlePhase;
  rawPhase: HurdlePhase;
  landmarks: NormalizedLandmark[];
}

interface RawVideoFrame {
  time: number;
  athletes: NormalizedLandmark[][];
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const handler = () => {
      video.removeEventListener('seeked', handler);
      resolve();
    };
    video.addEventListener('seeked', handler);
    video.currentTime = time;
  });
}

// Smooth detected phases using a sliding window majority vote
function applyTemporalSmoothing(frames: FrameAnalysis[]): FrameAnalysis[] {
  const HALF_WINDOW = 2;
  return frames.map((frame, i) => {
    const start = Math.max(0, i - HALF_WINDOW);
    const end = Math.min(frames.length, i + HALF_WINDOW + 1);
    const counts: Record<HurdlePhase, number> = {
      approach: 0, clearance: 0, descent: 0, running: 0,
    };
    for (let j = start; j < end; j++) counts[frames[j].rawPhase]++;
    const dominantPhase = (Object.entries(counts) as [HurdlePhase, number][])
      .sort((a, b) => b[1] - a[1])[0][0];
    return { ...frame, phase: dominantPhase };
  });
}

// Find the closest analyzed frame to a given time
export function frameAtTime(frames: FrameAnalysis[], time: number): FrameAnalysis | null {
  if (frames.length === 0) return null;
  let closest = frames[0];
  let minDiff = Math.abs(frames[0].time - time);
  for (const f of frames) {
    const diff = Math.abs(f.time - time);
    if (diff < minDiff) { minDiff = diff; closest = f; }
  }
  return minDiff < 0.3 ? closest : null;
}

function computeCentroid(pts: NormalizedLandmark[]): { x: number; y: number } {
  if (pts.length === 0) return { x: 0.5, y: 0.5 };
  const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return { x, y };
}

function findClosestAthlete(
  athletes: NormalizedLandmark[][],
  target: { x: number; y: number },
): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < athletes.length; i++) {
    const c = computeCentroid(athletes[i]);
    const d = Math.hypot(c.x - target.x, c.y - target.y);
    if (d < bestDist) { best = i; bestDist = d; }
  }
  return best;
}

function frameSize(video: HTMLVideoElement): FrameSize {
  return { width: video.videoWidth || 1, height: video.videoHeight || 1 };
}

function deriveFramesForAthlete(
  rawData: RawVideoFrame[],
  startAthleteIdx: number,
  size: FrameSize,
): FrameAnalysis[] {
  let lastCentroid: { x: number; y: number } | null = null;
  const rawFrames: FrameAnalysis[] = [];

  for (const { time, athletes } of rawData) {
    if (athletes.length === 0) continue;
    const idx = lastCentroid === null
      ? Math.min(startAthleteIdx, athletes.length - 1)
      : findClosestAthlete(athletes, lastCentroid);
    const pts = athletes[idx];
    lastCentroid = computeCentroid(pts);
    const computed = computeAngles(pts, size);
    const rawPhase = detectHurdlePhase(pts, computed);
    rawFrames.push({ time, angles: computed, phase: rawPhase, rawPhase, landmarks: pts });
  }

  return applyTemporalSmoothing(rawFrames);
}

const ANALYSIS_INTERVAL = 0.12;

export function usePose() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarkerRef = useRef<any>(null);
  const allLandmarksRef = useRef<NormalizedLandmark[][] | null>(null);
  const cancelAnalysisRef = useRef(false);
  const rawVideoDataRef = useRef<RawVideoFrame[]>([]);
  const frameSizeRef = useRef<FrameSize>({ width: 1, height: 1 });

  const [loading, setLoading] = useState(false);
  const [allLandmarks, setAllLandmarks] = useState<NormalizedLandmark[][] | null>(null);
  const [selectedPoseIdx, setSelectedPoseIdx] = useState(0);
  const [angles, setAngles] = useState<PoseAngles | null>(null);
  const [phase, setPhase] = useState<HurdlePhase | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [videoFrames, setVideoFrames] = useState<FrameAnalysis[]>([]);
  const [isAnalyzingVideo, setIsAnalyzingVideo] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [videoAthletesCount, setVideoAthletesCount] = useState(0);

  const landmarks = allLandmarks?.[selectedPoseIdx] ?? null;

  const ensureLoaded = useCallback(async () => {
    if (landmarkerRef.current) return landmarkerRef.current;
    setLoading(true);
    setError(null);
    try {
      const { PoseLandmarker } = await import('@mediapipe/tasks-vision');
      // WASM is bundled from the installed package, so its version always matches the JS API
      landmarkerRef.current = await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numPoses: 8,
      });
      return landmarkerRef.current;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load pose model');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const detectOnFrame = useCallback(async (video: HTMLVideoElement) => {
    const lm = await ensureLoaded();
    if (!lm) return;
    try {
      const result = lm.detect(video);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const allPts: NormalizedLandmark[][] = (result.landmarks as any[]).filter(
        (pts: NormalizedLandmark[]) => pts && pts.length >= 29,
      );
      if (allPts.length === 0) {
        allLandmarksRef.current = null;
        setAllLandmarks(null);
        setAngles(null);
        setPhase(null);
        setError('No pose detected in frame');
        return;
      }
      allLandmarksRef.current = allPts;
      frameSizeRef.current = frameSize(video);
      setError(null);
      setAllLandmarks(allPts);
      setSelectedPoseIdx(0);
      const computed = computeAngles(allPts[0], frameSizeRef.current);
      setAngles(computed);
      setPhase(detectHurdlePhase(allPts[0], computed));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Detection failed');
    }
  }, [ensureLoaded]);

  const analyzeVideo = useCallback(async (video: HTMLVideoElement) => {
    const lm = await ensureLoaded();
    if (!lm) return;

    const duration = video.duration;
    if (!duration || !isFinite(duration)) return;

    cancelAnalysisRef.current = false;
    setIsAnalyzingVideo(true);
    setAnalysisProgress(0);
    setVideoFrames([]);
    rawVideoDataRef.current = [];

    const times: number[] = [];
    for (let t = 0; t < duration; t += ANALYSIS_INTERVAL) {
      times.push(parseFloat(t.toFixed(3)));
    }

    const rawData: RawVideoFrame[] = [];

    const wasPlaying = !video.paused;
    if (wasPlaying) video.pause();
    const savedTime = video.currentTime;

    try {
      for (let i = 0; i < times.length; i++) {
        if (cancelAnalysisRef.current) break;

        await seekTo(video, times[i]);

        try {
          const result = lm.detect(video);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const allPts: NormalizedLandmark[][] = (result.landmarks as any[]).filter(
            (pts: NormalizedLandmark[]) => pts && pts.length >= 29,
          );
          if (allPts.length > 0) {
            rawData.push({ time: times[i], athletes: allPts });
          }
        } catch { /* skip undetectable frame */ }

        setAnalysisProgress((i + 1) / times.length);
      }
    } finally {
      await seekTo(video, savedTime);
      if (wasPlaying) video.play().catch(() => undefined);
      setIsAnalyzingVideo(false);
    }

    if (rawData.length === 0) {
      setError('No poses detected in video');
      return;
    }

    rawVideoDataRef.current = rawData;
    frameSizeRef.current = frameSize(video);
    const maxAthletes = rawData.reduce((max, f) => Math.max(max, f.athletes.length), 0);
    setVideoAthletesCount(maxAthletes);

    const smoothed = deriveFramesForAthlete(rawData, 0, frameSizeRef.current);
    setVideoFrames(smoothed);
  }, [ensureLoaded]);

  // Re-derive the video phase timeline for a different athlete lane
  const selectVideoAthlete = useCallback((athleteIdx: number) => {
    const rawData = rawVideoDataRef.current;
    if (rawData.length === 0) return;
    const smoothed = deriveFramesForAthlete(rawData, athleteIdx, frameSizeRef.current);
    setVideoFrames(smoothed);
  }, []);

  const cancelAnalysis = useCallback(() => {
    cancelAnalysisRef.current = true;
  }, []);

  const selectPose = useCallback((idx: number) => {
    const pts = allLandmarksRef.current?.[idx];
    setSelectedPoseIdx(idx);
    if (pts) {
      const computed = computeAngles(pts, frameSizeRef.current);
      setAngles(computed);
      setPhase(detectHurdlePhase(pts, computed));
    } else {
      setAngles(null);
      setPhase(null);
    }
  }, []);

  const clearPose = useCallback(() => {
    allLandmarksRef.current = null;
    setAllLandmarks(null);
    setAngles(null);
    setPhase(null);
    setSelectedPoseIdx(0);
    setError(null);
  }, []);

  return {
    detectOnFrame,
    analyzeVideo,
    cancelAnalysis,
    clearPose,
    selectPose,
    selectVideoAthlete,
    loading,
    allLandmarks,
    landmarks,
    selectedPoseIdx,
    angles,
    phase,
    videoFrames,
    isAnalyzingVideo,
    analysisProgress,
    videoAthletesCount,
    error,
  };
}
