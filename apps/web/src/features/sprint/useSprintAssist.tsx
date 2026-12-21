import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnalysisEvent, Calibration, TrackRect } from '../../types';
import type { Slot } from '../../lib/eventSlots';
import { placeEvent } from '../../lib/eventSlots';
import { applyHomography, invert } from '../../lib/homography';
import { motionAt, panFits, trackAt } from '../../lib/panTrack';
import { groundPositions, markCrossings } from '../../lib/sprintSteps';
import { frameAtTime } from '../annotate/pose/derive';
import type { Landmark, FrameSize } from '../../lib/poseMath';
import { DEFAULT_RECT, SprintLayer, SprintPanel, type SprintTool } from './SprintMarkup';
import { useConeTrack } from './useConeTrack';
import { usePanTrack } from './usePanTrack';

type Events = AnalysisEvent[];
type Pt = { x: number; y: number };

interface Args {
  enabled: boolean;
  runId: string | undefined;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoSrc: string | null;
  currentTime: number;
  now: () => number;
  seek: (t: number) => void;
  slots: Slot[];
  events: Events;
  marks?: number[];
  commit: (change: (ev: Events) => Events) => void;
  pose: { frames: { time: number; landmarks: Landmark[] }[]; fps: number; size: FrameSize | null };
  homography: Calibration['homography'];
  setHomography: (h: TrackRect | undefined) => void;
  onToolOpened: () => void;
}

/** Sprint modes B (cone tracking), C (four-cone rectangle) and D (rectangle + panning camera): overlay and panel. */
export function useSprintAssist(a: Args) {
  const { t } = useTranslation();
  const [tool, setToolState] = useState<SprintTool | null>(null);
  const [pending, setPending] = useState<Pt[]>([]); // rectangle taps before all four are in
  const [pendingTime, setPendingTime] = useState(0);  // the frame they were tapped on
  const [draftDims, setRectDims] = useState<Omit<TrackRect, 'img'>>(DEFAULT_RECT);
  // the saved rectangle wins: the run loads after this hook first renders
  const rectDims: Omit<TrackRect, 'img'> = a.homography
    ? { lengthM: a.homography.lengthM, widthM: a.homography.widthM, startM: a.homography.startM, panning: a.homography.panning }
    : draftDims;
  const [coneMark, setConeMark] = useState<string | null>(null);
  const cone = useConeTrack();
  const panTrack = usePanTrack(a.runId);
  const fps = Math.max(a.pose.fps, 1);

  const markSlots = a.slots.filter(s => s.event.type === 'mark');
  const done = new Set(a.events.filter(e => e.type === 'mark').map(e => `m${e.markIndex}`));
  const target = markSlots.find(s => s.key === coneMark) ?? markSlots.find(s => !done.has(s.key)) ?? markSlots[0];
  const markLabel = (s: Slot) => `${a.marks?.[s.event.markIndex ?? -1] ?? '?'} ${t('unit.m')}`;

  const rectPts = a.homography?.img ?? pending;
  const setTool = (v: SprintTool | null) => { setToolState(v); setPending([]); if (v) a.onToolOpened(); };

  const tap = (p: Pt) => {
    const v = a.videoRef.current;
    if (!v) return;
    if (tool === 'cone') {
      if (a.videoSrc) cone.track(a.videoSrc, a.now(), p, a.pose.frames, a.pose.fps);
      return;
    }
    const px = { x: p.x * v.videoWidth, y: p.y * v.videoHeight };
    const time = a.now();
    // a panning camera moves between frames: all four cones must be tapped on one frame
    const sameFrame = Math.abs(time - pendingTime) <= 0.5 / fps;
    const next = a.homography || !sameFrame ? [px] : [...pending, px];
    if (next.length === 1) setPendingTime(time);
    if (next.length === 4) { a.setHomography({ ...draftDims, img: next, time }); setPending([]); }
    else { if (a.homography) { setRectDims(rectDims); a.setHomography(undefined); } setPending(next); }
  };

  // Tracked cone at the shown frame, for checking the track by eye
  const coneHere = cone.state.status === 'done'
    ? (() => {
      const r = cone.state.result;
      const i = r.times.findIndex(tm => Math.abs(tm - a.currentTime) <= 0.5 / Math.max(a.pose.fps, 1) + 1e-3);
      return i >= 0 ? r.points[i] : null;
    })()
    : null;

  const proposal = cone.state.status === 'done' ? cone.state.proposal : null;
  const accept = () => {
    if (!proposal || !target) return;
    const evt = placeEvent(a.events, target, proposal.time);
    a.commit(() => evt.map(e => (e.type === 'mark' && e.markIndex === target.event.markIndex
      ? { ...e, source: 'auto' as const, confidence: Math.round(Math.max(0, proposal.score) * 100) / 100 } : e)));
    cone.cancel();
  };

  const at = useMemo(() => (a.homography ? trackAt(a.homography, panTrack.pan, fps) : null), [a.homography, panTrack.pan, fps]);
  const marksFromRect = at && a.homography && a.pose.size && a.pose.frames.length && a.marks?.length ? () => {
    const series = groundPositions(a.pose.frames, a.pose.size!, at);
    const found = markCrossings(series, a.marks!, a.homography!);
    a.commit(ev => {
      // auto marks from the rectangle replace earlier auto marks; manual marks stay
      const manual = new Set(ev.filter(e => e.type === 'mark' && e.source !== 'auto').map(e => e.markIndex));
      const kept = ev.filter(e => !(e.type === 'mark' && e.source === 'auto' && found.some(f => f.markIndex === e.markIndex)));
      const add = found.filter(f => !manual.has(f.markIndex))
        .map(f => ({ type: 'mark' as const, markIndex: f.markIndex, videoTime: f.time, source: 'auto' as const, confidence: f.extrapolated ? 0.5 : 0.9 }));
      return [...kept, ...add].sort((x, y) => x.videoTime - y.videoTime);
    });
  } : null;

  // Mode D: the rectangle drawn where the camera motion puts it on the shown frame (checks the motion by eye)
  const panning = !!a.homography?.panning;
  const panReady = !!a.homography && panFits(a.homography, panTrack.pan, fps);
  const shownRect = (() => {
    if (!panning || !a.homography) return rectPts;
    if (!panReady) return Math.abs(a.currentTime - (a.homography.time ?? -1)) <= 0.5 / fps ? rectPts : [];
    const M = motionAt(panTrack.pan!, a.currentTime, fps), back = M ? invert(M) : null;
    return back ? rectPts.map(p => applyHomography(back, p)) : [];
  })();
  const poseRange = a.pose.frames.length ? [a.pose.frames[0].time, a.pose.frames[a.pose.frames.length - 1].time] : null;
  const computePan = a.homography?.time !== undefined && a.videoSrc && poseRange ? () => {
    const ref = a.homography!.time!;
    panTrack.compute(a.videoSrc!, Math.min(poseRange[0], ref), Math.max(poseRange[1], ref), ref);
  } : null;

  if (!a.enabled) return { layer: null, panel: null, close: () => {} };

  return {
    close: () => setTool(null),
    layer: <SprintLayer videoRef={a.videoRef} tool={tool} rectPts={tool === 'rect' && pending.length ? pending : shownRect} cone={coneHere} onTap={tap} />,
    panel: (
      <SprintPanel
        tool={tool} onTool={setTool}
        markOptions={markSlots.map(s => ({ value: s.key, label: markLabel(s) }))}
        coneMark={target?.key ?? null} onConeMark={setConeMark}
        coneState={cone.state}
        proposalLabel={proposal && target ? t('sprintCal.proposal', { mark: markLabel(target), time: proposal.time.toFixed(3), score: proposal.score.toFixed(2) }) : null}
        onAccept={accept}
        onSeekProposal={() => proposal && a.seek(proposal.time)}
        onCancelCone={cone.cancel}
        hasPose={a.pose.frames.length > 0 && frameAtTime(a.pose.frames, a.currentTime, a.pose.fps) !== null}
        rect={rectDims} rectCount={rectPts.length}
        onRect={r => { setRectDims(r); if (a.homography) a.setHomography({ ...r, img: a.homography.img, time: a.homography.time }); }}
        onClearRect={() => { setPending([]); a.setHomography(undefined); }}
        onMarksFromRect={marksFromRect}
        panState={panTrack.state} panReady={panReady} panFrames={panReady ? panTrack.pan!.toRef.filter(Boolean).length : 0}
        onComputePan={computePan} onCancelPan={panTrack.cancel}
      />
    ),
  };
}
