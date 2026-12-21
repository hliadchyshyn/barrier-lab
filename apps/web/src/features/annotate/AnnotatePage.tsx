import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Stack, Button, Group, Title, Divider, Alert, Text,
  Collapse, ActionIcon, Loader, SegmentedControl, Progress, Center,
} from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconRun, IconX, IconSearch } from '@tabler/icons-react';
import { useRunsStore } from '../../store/runs';
import { loadVideoUrl } from '../../lib/videoStorage';
import { api } from '../../lib/apiClient';
import { VideoPlayer } from './VideoPlayer';
import { AnnotationControls } from './AnnotationControls';
import { EventTimeline } from './EventTimeline';
import { PoseCanvas, PoseAnglesTable } from './PoseOverlay';
import { PhaseTimeline } from './PhaseTimeline';
import { HurdleSuggestions } from './HurdleSuggestions';
import { usePose, frameAtTime } from './usePose';
import { detectHurdlesFromFrames } from './hurdleDetection';
import { useVideoFps } from './useVideoFps';
import { stepFrameTime } from '../../lib/frameTiming';
import { TimingInputs } from './TimingInputs';
import { SprintControls } from '../sprint/SprintControls';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';
import type { Calibration, HurdleEvent } from '../../types';

export function AnnotatePage() {
  const { t } = useTranslation();
  const { runId } = useParams<{ runId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { runs, loaded, loadAll, updateRun } = useRunsStore();
  const run = runs.find(r => r.id === runId);

  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);

  const [events, setEvents]               = useState<HurdleEvent[]>(run?.events ?? []);
  // On a direct visit the store loads after the first render: adopt the saved events once, so Save can't wipe them
  const eventsAdopted = useRef(run !== undefined);
  useEffect(() => {
    if (run && !eventsAdopted.current) {
      eventsAdopted.current = true;
      setEvents(run.events);
    }
  }, [run]);
  const [videoSrc, setVideoSrc]           = useState<string | null>(null);
  const [currentTime, setCurrentTime]     = useState(0);
  const [duration, setDuration]           = useState(0);
  const [seekTarget, setSeekTarget]       = useState<number | null>(null);
  const [selectedEventIdx, setSelectedEventIdx] = useState<number | null>(null);
  const [poseOpen, setPoseOpen]           = useState(false);
  const [suggestions, setSuggestions]     = useState<number[] | null>(null);

  const videoElRef = useRef<HTMLVideoElement>(null);
  const { fps, setFps, detected: fpsDetected } = useVideoFps(videoElRef, videoSrc, run?.calibration?.fps);
  const [slowMo, setSlowMo] = useState(run?.calibration?.slowMoFactor ?? 1);
  const savedSlowMo = run?.calibration?.slowMoFactor;
  useEffect(() => { if (savedSlowMo) setSlowMo(savedSlowMo); }, [savedSlowMo]);
  const {
    detectOnFrame, analyzeVideo, cancelAnalysis, clearPose, selectPose, selectVideoAthlete,
    loading: poseLoading,
    allLandmarks, selectedPoseIdx, angles, phase,
    videoFrames, isAnalyzingVideo, analysisProgress, videoAthletesCount,
    error: poseError,
  } = usePose();

  const frameData = videoFrames.length > 0 ? frameAtTime(videoFrames, currentTime) : null;
  const displayedAngles = frameData?.angles ?? angles;
  const displayedPhase  = frameData?.phase  ?? phase;

  useEffect(() => {
    const file: File | undefined = location.state?.videoFile;
    if (file) {
      const url = URL.createObjectURL(file);
      setVideoSrc(url);
      return () => URL.revokeObjectURL(url);
    }

    if (!runId) return undefined;
    let mounted = true;
    let objectUrl: string | null = null;

    async function loadVideo() {
      const opfsUrl = await loadVideoUrl(runId!);
      if (opfsUrl && mounted) {
        objectUrl = opfsUrl;
        setVideoSrc(opfsUrl);
        return;
      }
      try {
        const { url } = await api.get<{ url: string }>(`/api/runs/${runId}/video-url`);
        if (mounted) setVideoSrc(url);
      } catch {
        // no video available
      }
    }

    loadVideo();

    return () => {
      mounted = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [runId]);

  const handleMark = useCallback((evt: HurdleEvent) => {
    setEvents(prev => [...prev, { source: 'manual', ...evt }]);
    setSelectedEventIdx(null);
  }, []);

  const handleUndo = useCallback(() => {
    if (selectedEventIdx !== null) {
      setEvents(prev => prev.filter((_, i) => i !== selectedEventIdx));
      setSelectedEventIdx(null);
    } else {
      setEvents(prev => prev.slice(0, -1));
    }
  }, [selectedEventIdx]);

  const handleSelectEvent = useCallback((idx: number) => {
    setSelectedEventIdx(prev => prev === idx ? null : idx);
  }, []);

  const handleSave = async () => {
    if (!run) return;
    const { slowMoFactor: _previous, ...rest } = run.calibration ?? {};
    const calibration: Calibration = {
      ...rest,
      mode: run.calibration?.mode ?? (run.kind === 'sprint' ? 'marks' : 'none'),
      fps,
      ...(slowMo > 1 ? { slowMoFactor: slowMo } : {}),
    };
    await updateRun(run.id, { events, calibration });
    navigate(`/stats/${run.id}`);
  };

  // Frame stepping — manipulate video element directly for responsiveness
  const handleStepBack = useCallback(() => {
    const v = videoElRef.current;
    if (!v) return;
    v.currentTime = stepFrameTime(v.currentTime, fps, -1);
  }, [fps]);

  const handleStepForward = useCallback(() => {
    const v = videoElRef.current;
    if (!v) return;
    v.currentTime = Math.min(v.duration || 0, stepFrameTime(v.currentTime, fps, 1));
  }, [fps]);

  const handleAnalyzePose = useCallback(() => {
    const video = videoElRef.current;
    if (!video) return;
    detectOnFrame(video);
  }, [detectOnFrame]);

  const handleAnalyzeVideo = useCallback(() => {
    const video = videoElRef.current;
    if (!video) return;
    setSuggestions(null);
    analyzeVideo(video);
  }, [analyzeVideo]);

  const handleTogglePose = useCallback(() => {
    if (poseOpen) {
      clearPose();
      setPoseOpen(false);
    } else {
      setPoseOpen(true);
    }
  }, [poseOpen, clearPose]);

  const handleDetectHurdles = useCallback(() => {
    if (!run || videoFrames.length === 0) return;
    const detected = detectHurdlesFromFrames(videoFrames, run.hurdleCount);
    setSuggestions(detected);
  }, [run, videoFrames]);

  // Accept suggestions → add to events, deduplicating by hurdleIndex
  const handleAcceptSuggestions = useCallback((newEvents: HurdleEvent[]) => {
    setEvents(prev => {
      const existingHurdles = new Set(
        prev.filter(e => e.type === 'hurdle').map(e => e.hurdleIndex),
      );
      const toAdd = newEvents.filter(e => !existingHurdles.has(e.hurdleIndex));
      return [...prev, ...toAdd];
    });
  }, []);

  if (!loaded) return <Center p="xl"><Loader /></Center>;
  if (!run) return <div>{t('common.notFound')}</div>;

  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={3} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {run.name}
        </Title>
        <Button onClick={handleSave} size="sm" style={{ flexShrink: 0 }}>{t('annotate.saveStats')}</Button>
      </Group>

      {!videoSrc && (
        <Alert color="orange">
          <Text size="sm">{t('annotate.videoUnavailable')}</Text>
        </Alert>
      )}

      <div style={{ position: 'relative' }}>
        <VideoPlayer
          src={videoSrc}
          onTimeChange={setCurrentTime}
          onDurationChange={setDuration}
          seekToTime={seekTarget}
          videoElRef={videoElRef}
          fps={fps}
        />
        {poseOpen && (
          <PoseCanvas allLandmarks={allLandmarks} selectedPoseIdx={selectedPoseIdx} videoRef={videoElRef} />
        )}
      </div>

      {videoFrames.length > 0 && (
        <PhaseTimeline
          frames={videoFrames}
          duration={duration}
          currentTime={currentTime}
          onSeek={setSeekTarget}
        />
      )}

      <EventTimeline
        events={events}
        marks={run.kind === 'sprint' ? run.course?.marks : undefined}
        duration={duration}
        currentTime={currentTime}
        onSeek={setSeekTarget}
        selectedEventIdx={selectedEventIdx}
        onSelectEvent={handleSelectEvent}
      />

      <Divider />

      <TimingInputs fps={fps} fpsDetected={fpsDetected} onFpsChange={setFps}
        slowMo={slowMo} onSlowMoChange={setSlowMo} frameMs={1000 / (fps * slowMo)} />

      {run.kind === 'sprint' && run.course ? (
        <SprintControls
          course={run.course}
          events={events}
          currentTime={currentTime}
          onMark={handleMark}
          onUndo={handleUndo}
          onStepBack={handleStepBack}
          onStepForward={handleStepForward}
        />
      ) : (
        <AnnotationControls
          run={run}
          events={events}
          currentTime={currentTime}
          onMark={handleMark}
          onUndo={handleUndo}
          onStepBack={handleStepBack}
          onStepForward={handleStepForward}
          selectedEventIdx={selectedEventIdx}
        />
      )}

      {/* Hurdle suggestions panel */}
      {suggestions !== null && (
        <HurdleSuggestions
          suggestedTimes={suggestions}
          hurdleCount={run.hurdleCount}
          currentTime={currentTime}
          fps={fps}
          onAccept={handleAcceptSuggestions}
          onSeek={setSeekTarget}
          onDismiss={() => setSuggestions(null)}
        />
      )}

      <Divider />

      {/* Pose analysis section */}
      <Group justify="space-between" align="center">
        <Group gap="xs">
          <IconRun size={18} />
          <Text fw={500} size="sm">{t('annotate.poseAnalysis')}</Text>
          <Text size="xs" c="dimmed">{t('annotate.poseHint')}</Text>
        </Group>
        <ActionIcon onClick={handleTogglePose} variant="subtle">
          {poseOpen ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
        </ActionIcon>
      </Group>

      <Collapse expanded={poseOpen}>
        <Stack gap="sm">
          <FixedCameraNotice />
          {isAnalyzingVideo && (
            <Stack gap={4}>
              <Group justify="space-between">
                <Text size="xs" c="dimmed">{t('annotate.analyzingVideo')} {Math.round(analysisProgress * 100)}%</Text>
                <ActionIcon size="xs" variant="subtle" color="red" onClick={cancelAnalysis}>
                  <IconX size={12} />
                </ActionIcon>
              </Group>
              <Progress value={analysisProgress * 100} animated size="sm" />
            </Stack>
          )}

          <Group gap="xs" wrap="wrap">
            {/* Single frame analysis */}
            <Button
              size="xs"
              variant="default"
              leftSection={poseLoading ? <Loader size="xs" /> : undefined}
              onClick={handleAnalyzePose}
              disabled={!videoSrc || poseLoading || isAnalyzingVideo}
            >
              {poseLoading ? t('annotate.loadingModel') : t('annotate.analyzeFrame')}
            </Button>

            {/* Full video analysis */}
            <Button
              size="xs"
              leftSection={isAnalyzingVideo ? <Loader size="xs" /> : undefined}
              onClick={handleAnalyzeVideo}
              disabled={!videoSrc || poseLoading || isAnalyzingVideo}
            >
              {t('annotate.analyzeVideo')}
            </Button>

            {/* Detect hurdles from analysis */}
            {videoFrames.length > 0 && !isAnalyzingVideo && (
              <Button
                size="xs"
                color="orange"
                variant="light"
                leftSection={<IconSearch size={12} />}
                onClick={handleDetectHurdles}
              >
                {t('annotate.detectHurdles')}
              </Button>
            )}

            {videoFrames.length > 0 && !isAnalyzingVideo && (
              <Text size="xs" c="green">
                {t('annotate.analysisReady', { count: videoFrames.length })}
              </Text>
            )}
          </Group>

          {/* Athlete lane selector — shown after video analysis */}
          {videoAthletesCount > 1 && (
            <Group gap="xs" align="center">
              <Text size="xs" c="dimmed">{t('annotate.selectAthlete')}</Text>
              <SegmentedControl
                size="xs"
                defaultValue="0"
                onChange={v => selectVideoAthlete(Number(v))}
                data={Array.from({ length: videoAthletesCount }, (_, i) => ({
                  label: `${t('annotate.lane')} ${i + 1}`,
                  value: String(i),
                }))}
              />
            </Group>
          )}

          {/* Per-frame athlete selector (single-frame analysis) */}
          {allLandmarks && allLandmarks.length > 1 && (
            <Group gap="xs" align="center">
              <Text size="xs" c="dimmed">{t('annotate.athlete')}</Text>
              <SegmentedControl
                size="xs"
                value={String(selectedPoseIdx)}
                onChange={v => selectPose(Number(v))}
                data={allLandmarks.map((_, i) => ({ label: `${i + 1}`, value: String(i) }))}
              />
            </Group>
          )}

          {poseError && <Text size="xs" c="red">{poseError}</Text>}

          <PoseAnglesTable angles={displayedAngles} phase={displayedPhase} />
        </Stack>
      </Collapse>
    </Stack>
  );
}
