import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnalysisEvent, Calibration, TrackRect } from '../../types';
import type { Slot } from '../../lib/eventSlots';
import { placeEvent } from '../../lib/eventSlots';
import { trackHomography } from '../../lib/homography';
import { groundPositions, markCrossings } from '../../lib/sprintSteps';
import { frameAtTime } from '../annotate/pose/derive';
import type { Landmark, FrameSize } from '../../lib/poseMath';
import { DEFAULT_RECT, SprintLayer, SprintPanel, type SprintTool } from './SprintMarkup';
import { useConeTrack } from './useConeTrack';

type Events = AnalysisEvent[];
type Pt = { x: number; y: number };

interface Args {
  enabled: boolean;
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

/** Sprint modes B (cone tracking) and C (four-cone rectangle): the overlay and the panel under the video. */
export function useSprintAssist(a: Args) {
  const { t } = useTranslation();
  const [tool, setToolState] = useState<SprintTool | null>(null);
  const [pending, setPending] = useState<Pt[]>([]); // rectangle taps before all four are in
  const [rectDims, setRectDims] = useState<Omit<TrackRect, 'img'>>(() => a.homography ?? DEFAULT_RECT);
  const [coneMark, setConeMark] = useState<string | null>(null);
  const cone = useConeTrack();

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
    const next = a.homography ? [px] : [...pending, px];
    if (next.length === 4) { a.setHomography({ ...rectDims, img: next }); setPending([]); }
    else { if (a.homography) a.setHomography(undefined); setPending(next); }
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

  const H = useMemo(() => (a.homography ? trackHomography(a.homography) : null), [a.homography]);
  const marksFromRect = H && a.homography && a.pose.size && a.pose.frames.length && a.marks?.length ? () => {
    const series = groundPositions(a.pose.frames, a.pose.size!, H);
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

  if (!a.enabled) return { layer: null, panel: null, close: () => {} };

  return {
    close: () => setTool(null),
    layer: <SprintLayer videoRef={a.videoRef} tool={tool} rectPts={rectPts} cone={coneHere} onTap={tap} />,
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
        onRect={r => { setRectDims(r); if (a.homography) a.setHomography({ ...r, img: a.homography.img }); }}
        onClearRect={() => { setPending([]); a.setHomography(undefined); }}
        onMarksFromRect={marksFromRect}
      />
    ),
  };
}
