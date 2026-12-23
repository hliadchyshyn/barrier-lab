import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ActionIcon, Alert, Box, Button, Center, Group, Loader, Stack, Switch, Text, Title } from '@mantine/core';
import { IconAdjustmentsHorizontal, IconEye, IconEyeOff, IconHandFinger, IconTools } from '@tabler/icons-react';
import { useRunsStore } from '../../store/runs';
import { useVideoSource } from './useVideoSource';
import { stepFrameTime } from '../../lib/frameTiming';
import { initHistory, pushHistory, redo, undo, type History } from '../../lib/eventHistory';
import { eventKey, moveEvent, nextSlot, placeEvent, removeEvent, slotsFor, type Slot } from '../../lib/eventSlots';
import { VideoPlayer } from './VideoPlayer';
import { addPoint, EMPTY_DRAWINGS, ToolBar, ToolLayer, type Drawings, type Tool } from './VideoTools';
import { EventTimeline } from './EventTimeline';
import { PickLayer, PoseCanvas } from './PoseOverlay';
import { PoseEditLayer } from './PoseEditLayer';
import { PhaseTimeline } from './PhaseTimeline';
import { SprintPhaseBar } from '../sprint/SprintPhases';
import { analyzeSprint } from '../../lib/sprint';
import { HurdleSuggestions } from './HurdleSuggestions';
import { usePose, frameAtTime } from './usePose';
import { detectHurdlesFromFrames } from './hurdleDetection';
import { hurdlesFromContacts } from '../../lib/contacts';
import { useVideoFps } from './useVideoFps';
import { TimingInputs } from './TimingInputs';
import { SlotChips, slotActionLabel, slotShortLabel } from './SlotChips';
import { EventEditor } from './EventEditor';
import { ActionBar, ACTION_BAR_HEIGHT } from './ActionBar';
import { AnnotateSheet } from './AnnotateSheet';
import { PosePanel } from './PosePanel';
import { useAutosave, useDraft, type DraftPayload, type SaveStatus } from './useAutosave';
import { ShotLayer, ShotPanel, useShotTaps } from '../shotput/ShotMarkup';
import { useSprintAssist } from '../sprint/useSprintAssist';
import { FixedCameraNotice } from '../../components/FixedCameraNotice';
import type { AnalysisEvent, Calibration, Run } from '../../types';

type Events = AnalysisEvent[];


/** Calibration edited by tapping on the video: shot put circle and shot, sprint cone rectangle. */
type TapCal = Pick<Calibration, 'circle' | 'shotTrack' | 'homography'>;

function buildCalibration(run: Run, fps: number, slowMo: number, taps: TapCal | null): Calibration {
  const { slowMoFactor: _previous, circle, shotTrack, homography, ...rest } = run.calibration ?? {};
  const s = taps ?? { circle, shotTrack, homography };
  const savedMode = run.calibration?.mode ?? (run.kind === 'sprint' ? 'marks' : 'none');
  return {
    ...rest,
    mode: s.homography ? (s.homography.panning ? 'pan-tracking' : 'static-homography')
      : savedMode === 'static-homography' || savedMode === 'pan-tracking' ? 'marks' : savedMode,
    ...(s.homography ? { homography: s.homography } : {}),
    fps,
    ...(slowMo > 1 ? { slowMoFactor: slowMo } : {}),
    ...(s.circle ? { circle: s.circle } : {}),
    ...(s.shotTrack?.length ? { shotTrack: s.shotTrack } : {}),
  };
}

const TAKEOFFS_KEY = 'barrier-lab.markTakeoffs';

const STATUS_COLOR: Record<SaveStatus, string> = { saved: 'dimmed', pending: 'dimmed', offline: 'orange' };

/** Points over the video on or off; remembered on the device. */
const SHOW_POINTS_KEY = 'barrier-lab.showPosePoints';

export function AnnotatePage() {
  const { t } = useTranslation();
  const { runId } = useParams<{ runId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { runs, loaded, loadAll, updateRun } = useRunsStore();
  const run = runs.find(r => r.id === runId);
  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);

  // Saved events, or an unsynced draft from this device, adopted once both are loaded
  const draft = useDraft(runId);
  const [history, setHistory] = useState<History<Events> | null>(null);
  useEffect(() => {
    if (run && draft !== undefined && history === null) setHistory(initHistory(draft?.events ?? run.events));
  }, [run, draft, history]);
  const events = useMemo(() => history?.present ?? [], [history]);
  const commit = useCallback((change: (ev: Events) => Events) => {
    setHistory(h => (h ? pushHistory(h, change(h.present)) : h));
  }, []);

  const videoSrc = useVideoSource(runId, location.state?.videoFile);
  const videoElRef = useRef<HTMLVideoElement>(null);
  const savedCal = draft?.calibration ?? run?.calibration;
  const { fps, setFps, detected: fpsDetected } = useVideoFps(videoElRef, videoSrc, savedCal?.fps);
  const [slowMo, setSlowMo] = useState(1);
  const savedSlowMo = savedCal?.slowMoFactor;
  useEffect(() => { if (savedSlowMo) setSlowMo(savedSlowMo); }, [savedSlowMo]);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration]       = useState(0);
  // Opened from a coach comment: jump to its frame once the video is ready
  const seekTo = (location.state as { seekTo?: number } | null)?.seekTo;
  useEffect(() => {
    if (seekTo !== undefined && duration > 0 && videoElRef.current) videoElRef.current.currentTime = seekTo;
  }, [seekTo, duration]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen]     = useState(false);
  const [suggestions, setSuggestions] = useState<number[] | null>(null);

  const pose = usePose(runId);
  const frameData = frameAtTime(pose.videoFrames, currentTime, pose.fps);
  const [poseRange, setPoseRange] = useState<[number, number] | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [editPose, setEditPose] = useState(false);
  const [showPoints, setShowPoints] = useState(() => localStorage.getItem(SHOW_POINTS_KEY) !== '0');
  const toggleShowPoints = () => setShowPoints(v => { localStorage.setItem(SHOW_POINTS_KEY, v ? '0' : '1'); return !v; });
  const [tool, setTool] = useState<Tool | null>(null);
  const [drawings, setDrawings] = useState<Drawings>(EMPTY_DRAWINGS);

  // Shot put scale and shot taps live in the calibration; adopted once from the draft or the saved run
  const [shotCal, setShotCal] = useState<TapCal | null>(null);
  useEffect(() => {
    if (run && draft !== undefined && shotCal === null) setShotCal({ circle: savedCal?.circle, shotTrack: savedCal?.shotTrack, homography: savedCal?.homography });
  }, [run, draft, shotCal, savedCal]);
  const shotTaps = useShotTaps(shotCal ?? {}, f => setShotCal(c => f(c ?? {})), fps);

  // Autosave: Dexie at once, server after a pause
  const payload: DraftPayload | null = run && history ? { events, calibration: buildCalibration(run, fps, slowMo, shotCal) } : null;
  const baseline: DraftPayload | null = run ? { events: run.events, calibration: run.calibration } : null;
  const upload = useCallback((id: string, p: DraftPayload) => updateRun(id, p), [updateRun]);
  const { status, flush } = useAutosave(runId, payload, baseline, upload);

  const [markTakeoffs, setMarkTakeoffs] = useState(() => localStorage.getItem(TAKEOFFS_KEY) === '1');
  const takeoffs = markTakeoffs || events.some(e => e.type === 'takeoff');
  const slots = useMemo(() => (run ? slotsFor(run, { takeoffs }) : []), [run, takeoffs]);
  const next = nextSlot(slots, events);
  const sprint = run?.kind === 'sprint';
  const shotput = run?.kind === 'shotput';
  const marks = sprint ? run?.course?.marks : undefined;
  const now = () => videoElRef.current?.currentTime ?? currentTime;
  const seek = (time: number) => { if (videoElRef.current) videoElRef.current.currentTime = Math.max(0, time); };
  const assist = useSprintAssist({
    enabled: sprint, runId, videoRef: videoElRef, videoSrc, currentTime, now, seek, slots, events, marks, commit,
    pose: { frames: pose.videoFrames, fps: pose.fps, size: pose.size },
    homography: shotCal?.homography, setHomography: h => setShotCal(c => ({ ...c, homography: h })),
    onToolOpened: () => { setToolsOpen(false); setTool(null); },
  });

  const stepVideo = useCallback((n: number) => {
    const v = videoElRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.min(v.duration || 0, stepFrameTime(v.currentTime, fps, n));
  }, [fps]);

  const placeSlot = (s: Slot) => {
    commit(ev => placeEvent(ev, s, now()));
    setSelectedIdx(null);
  };

  const openResults = useCallback(async () => {
    await flush();
    if (runId) navigate(`/stats/${runId}`);
  }, [flush, navigate, runId]);

  const handleMain = () => (next ? placeSlot(next) : void openResults());

  const handleChip = (s: Slot) => {
    const idx = events.findIndex(e => eventKey(e) === s.key);
    if (idx < 0) return placeSlot(s);
    setSelectedIdx(idx === selectedIdx ? null : idx);
    seek(events[idx].videoTime);
  };

  const pickEvent = (idx: number) => {
    setSelectedIdx(idx);
    seek(events[idx].videoTime);
    setSheetOpen(false);
  };

  const handleUndo = useCallback(() => { setHistory(h => h && undo(h)); setSelectedIdx(null); }, []);
  const handleRedo = useCallback(() => { setHistory(h => h && redo(h)); setSelectedIdx(null); }, []);

  // Desktop hotkeys (frames and speed live in the player): Enter = main action, Z / Shift+Z = undo / redo
  const mainRef = useRef(handleMain);
  mainRef.current = handleMain;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, [contenteditable="true"], button, [role="dialog"]')) return;
      if (e.key === 'Enter') { e.preventDefault(); mainRef.current(); }
      else if (e.code === 'KeyZ' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); (e.shiftKey ? handleRedo : handleUndo)(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  // Analysed clip: what the user set, else the last analysis, else start→finish with a margin, else the whole video
  const startEv = events.find(e => e.type === 'start' || e.type === 'sp-start');
  const finishEv = events.find(e => e.type === 'finish' || e.type === 'sp-release');
  const range: [number, number] = poseRange ?? pose.range ?? (startEv && finishEv
    ? [Math.max(0, startEv.videoTime - 0.3), Math.min(duration, finishEv.videoTime + 0.3)]
    : [0, duration]);
  const handleAnalyze = () => {
    if (!videoElRef.current || !videoSrc) return;
    setSuggestions(null);
    pose.analyzeRange(videoElRef.current, videoSrc, range[0], range[1]);
  };
  const handleDetectHurdles = () => {
    if (!run || pose.videoFrames.length === 0) return;
    // Primary: landings after long (clearance) flights; fallback: torso-lean phases
    const fromContacts = hurdlesFromContacts(pose.contacts, run.hurdleCount);
    setSuggestions(fromContacts.length ? fromContacts : detectHurdlesFromFrames(pose.videoFrames, run.hurdleCount));
  };
  // Re-adding replaces earlier auto contacts; manual ones stay
  const handleAddContacts = () => commit(ev => [
    ...ev.filter(e => !((e.type === 'touchdown' || e.type === 'toeoff') && e.source === 'auto')),
    ...pose.contacts.map(c => ({ type: c.type, videoTime: c.time, foot: c.foot, source: 'auto' as const, confidence: c.confidence })),
  ].sort((a, b) => a.videoTime - b.videoTime));
  const handleAcceptSuggestions = (accepted: Events) => commit(ev => {
    const have = new Set(ev.map(eventKey));
    const add = accepted.filter(e => !have.has(eventKey(e))).map(e => ({ ...e, source: 'auto' as const }));
    return add.length ? [...ev, ...add] : ev;
  });

  if (!loaded) return <Center p="xl"><Loader /></Center>;
  if (!run) return <div>{t('common.notFound')}</div>;
  if (!history) return <Center p="xl"><Loader /></Center>;

  const selected = selectedIdx !== null ? events[selectedIdx] : null;
  const labelOf = (e: AnalysisEvent) => slotShortLabel(e, t, marks);

  return (
    <Stack gap="xs" pb={ACTION_BAR_HEIGHT + 24}>
      {/* Name gets its own row when name + actions don't fit (phones), one row otherwise */}
      <Group justify="space-between" gap="xs">
        <Stack gap={0} style={{ minWidth: 0, flex: '1 1 220px' }}>
          <Title order={4} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>{run.name}</Title>
          <Text size="xs" c={STATUS_COLOR[status]}>{t(`annotate.saveStatus.${status}`)}</Text>
        </Stack>
        <Group gap={6} wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
          {pose.videoFrames.length > 0 && !editPose && (
            <ActionIcon size={40} variant="default" aria-label={t(showPoints ? 'pose.hidePoints' : 'pose.showPoints')} aria-pressed={!showPoints}
              onClick={toggleShowPoints}>
              {showPoints ? <IconEye size={20} /> : <IconEyeOff size={20} />}
            </ActionIcon>
          )}
          {pose.videoFrames.length > 0 && (
            <ActionIcon size={40} variant={editPose ? 'filled' : 'default'} aria-label={t('pose.edit.title')} aria-pressed={editPose}
              onClick={() => { videoElRef.current?.pause(); setEditPose(o => !o); setToolsOpen(false); setTool(null); }}>
              <IconHandFinger size={20} />
            </ActionIcon>
          )}
          <ActionIcon size={40} variant={toolsOpen ? 'filled' : 'default'} aria-label={t('tools.title')} aria-pressed={toolsOpen}
            onClick={() => { setToolsOpen(o => !o); setTool(null); setEditPose(false); shotTaps.setMode(null); assist.close(); }}>
            <IconTools size={20} />
          </ActionIcon>
          <ActionIcon size={40} variant="default" onClick={() => setSheetOpen(true)} aria-label={t('annotate.sheet.title')}>
            <IconAdjustmentsHorizontal size={20} />
          </ActionIcon>
          <Button size="sm" h={40} onClick={openResults}>{t('annotate.results')}</Button>
        </Group>
      </Group>

      {!videoSrc && (
        <Alert color="orange" p="xs"><Text size="sm">{t('annotate.videoUnavailable')}</Text></Alert>
      )}

      {/* Video and timeline stay in view while marking */}
      <Box style={{ position: 'sticky', top: 'var(--app-shell-header-offset, 0px)', zIndex: 10, background: 'var(--mantine-color-body)', paddingBottom: 4 }}>
        <VideoPlayer
          src={videoSrc}
          onTimeChange={setCurrentTime}
          onDurationChange={setDuration}
          videoElRef={videoElRef}
          fps={fps}
          overlay={<>{pose.picking ? (
            <>
              <PoseCanvas allLandmarks={frameAtTime(pose.rawFrames, currentTime)?.poses ?? null} selectedPoseIdx={-1} videoRef={videoElRef} />
              <PickLayer videoRef={videoElRef} label={t('pose.tapAthlete')} onPick={p => pose.pickAt(currentTime, p)} />
            </>
          ) : frameData && editPose ? (
            <PoseEditLayer videoRef={videoElRef} landmarks={frameData.landmarks} onMove={(i, p) => pose.moveLandmark(currentTime, i, p)} />
          ) : frameData && showPoints && (
            <PoseCanvas allLandmarks={[frameData.landmarks]} selectedPoseIdx={0} videoRef={videoElRef} />
          )}
          {shotput && <ShotLayer videoRef={videoElRef} mode={shotTaps.mode} cal={shotCal ?? {}} pending={shotTaps.pending}
            currentTime={currentTime} onStep={stepVideo}
            onTap={p => { shotTaps.tap(p, now()); if (shotTaps.mode === 'shot') stepVideo(1); }} />}
          {assist.layer}
          {toolsOpen && <ToolLayer videoRef={videoElRef} tool={tool} drawings={drawings} onTap={p => tool && setDrawings(d => addPoint(d, tool, p))} />}
          </>}
        />
        {editPose && (
          <Group gap="xs" wrap="nowrap" justify="space-between" py={4}>
            <Text size="xs" c="dimmed">{t(frameData ? 'pose.edit.hint' : 'pose.edit.noFrame')}</Text>
            <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
              {pose.frameEdited(currentTime) && (
                <Button size="compact-sm" variant="default" onClick={() => pose.resetFrameEdits(currentTime)}>{t('pose.edit.reset')}</Button>
              )}
              <Button size="compact-sm" onClick={() => setEditPose(false)}>{t('pose.edit.done')}</Button>
            </Group>
          </Group>
        )}
        {toolsOpen && (
          <ToolBar tool={tool} onTool={setTool} drawings={drawings} onClear={() => setDrawings(EMPTY_DRAWINGS)}
            onStopwatchStart={() => setDrawings(d => ({ ...d, stopwatchFrom: now() }))}
            currentTime={currentTime} fps={fps} timeScale={1 / slowMo} />
        )}
        {assist.panel}
        {shotput && (
          <ShotPanel mode={shotTaps.mode} onMode={m => { shotTaps.setMode(m); if (m) { setToolsOpen(false); setTool(null); } }}
            cal={shotCal ?? {}} onClear={shotTaps.clear} timeScale={1 / slowMo}
            canUndo={shotTaps.canUndo} onUndo={() => { const t = shotTaps.undo(); if (t !== undefined) { videoElRef.current?.pause(); seek(t); } }}
            releaseTime={events.find(e => e.type === 'sp-release')?.videoTime} />
        )}
        {sprint && run?.course && (
          <SprintPhaseBar run={{ ...run, events }} analysis={analyzeSprint({ ...run, events })} duration={duration} currentTime={currentTime} onSeek={seek} />
        )}
        {pose.videoFrames.length > 0 && !shotput && !sprint && (
          <PhaseTimeline frames={pose.videoFrames} duration={duration} currentTime={currentTime} onSeek={seek} />
        )}
        <Box mt={4}>
          <EventTimeline events={events} marks={marks} duration={duration} currentTime={currentTime}
            onSeek={seek} selectedEventIdx={selectedIdx}
            onSelectEvent={i => setSelectedIdx(prev => (prev === i ? null : i))} />
        </Box>
      </Box>

      <SlotChips slots={slots} events={events} marks={marks}
        selectedKey={selected ? eventKey(selected) : null} onTap={handleChip} />

      {selected && selectedIdx !== null && (
        <EventEditor
          label={labelOf(selected)}
          time={selected.videoTime}
          onNudge={n => {
            const time = stepFrameTime(selected.videoTime, fps, n);
            commit(ev => moveEvent(ev, selectedIdx, time));
            seek(time);
          }}
          onMoveHere={() => commit(ev => moveEvent(ev, selectedIdx, now()))}
          onDelete={() => { commit(ev => removeEvent(ev, selectedIdx)); setSelectedIdx(null); }}
          onClose={() => setSelectedIdx(null)}
        />
      )}

      {suggestions !== null && (
        <HurdleSuggestions suggestedTimes={suggestions} hurdleCount={run.hurdleCount} currentTime={currentTime} fps={fps}
          onAccept={handleAcceptSuggestions} onSeek={seek} onDismiss={() => setSuggestions(null)} />
      )}

      <AnnotateSheet
        opened={sheetOpen}
        onClose={() => setSheetOpen(false)}
        timing={<Stack gap="sm">
          <TimingInputs fps={fps} fpsDetected={fpsDetected} onFpsChange={setFps}
            slowMo={slowMo} onSlowMoChange={setSlowMo} frameMs={1000 / (fps * slowMo)} />
          {shotput && <FixedCameraNotice textKey="shot.fixedCamera" />}
          {!sprint && !shotput && (
            <Switch checked={markTakeoffs} label={t('annotate.markTakeoffs')} description={t('annotate.markTakeoffsHint')}
              onChange={e => { const on = e.currentTarget.checked; localStorage.setItem(TAKEOFFS_KEY, on ? '1' : '0'); setMarkTakeoffs(on); }} />
          )}
        </Stack>}
        events={events}
        eventLabel={labelOf}
        onPickEvent={pickEvent}
        pose={<PosePanel pose={pose} videoReady={!!videoSrc} duration={duration} currentTime={currentTime}
          range={range} onRangeChange={setPoseRange} frame={frameData}
          canDetectHurdles={!sprint && !shotput} onAnalyze={handleAnalyze} onAddContacts={handleAddContacts}
          onDetectHurdles={() => { handleDetectHurdles(); setSheetOpen(false); }} />}
      />

      <ActionBar
        mainLabel={next ? slotActionLabel(next.event, t, sprint, marks) : t('annotate.doneResults')}
        mainColor={next?.event.type === 'start' || next?.event.type === 'sp-start' ? 'green'
          : next?.event.type === 'finish' || next?.event.type === 'sp-release' ? 'red' : next ? (sprint ? 'teal' : 'blue') : 'gray'}
        onMain={handleMain}
        onStep={stepVideo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
      />
    </Stack>
  );
}
