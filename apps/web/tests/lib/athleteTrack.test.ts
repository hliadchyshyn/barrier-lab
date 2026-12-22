import { describe, it, expect } from 'vitest';
import { defaultPick, poseAt, savedPicks, trackAthlete, type RawPoseFrame } from '../../src/lib/athleteTrack';

// A "pose" = a vertical stick of 33 points centred at (x, y) with the given height
const stick = (x: number, y: number, h = 0.3) => Array.from({ length: 33 }, (_, i) => ({ x, y: y - h / 2 + (h * i) / 32, visibility: 1 }));

describe('poseAt', () => {
  it('picks the pose under the tap, else the nearest', () => {
    const poses = [stick(0.2, 0.5), stick(0.6, 0.5)];
    expect(poseAt(poses, { x: 0.6, y: 0.5 })).toBe(1);
    expect(poseAt(poses, { x: 0.3, y: 0.9 })).toBe(0);
    expect(poseAt([], { x: 0, y: 0 })).toBe(-1);
  });
});

describe('trackAthlete', () => {
  // Two runners in neighbouring lanes, detection order swaps every frame
  const frames: RawPoseFrame[] = Array.from({ length: 20 }, (_, i) => {
    const a = stick(0.1 + i * 0.03, 0.4), b = stick(0.12 + i * 0.03, 0.75, 0.25);
    return { time: i / 30, poses: i % 2 ? [a, b] : [b, a] };
  });

  it('keeps the picked athlete despite the detection order changing', () => {
    const track = trackAthlete(frames, [{ frame: 10, pose: frames[10].poses.findIndex(p => p[16].y === 0.4) }]);
    expect(track.every(p => p && Math.abs(p[16].y - 0.4) < 1e-9)).toBe(true);
  });

  it('leaves a frame empty when the athlete is missing instead of jumping to someone else', () => {
    const gappy = frames.map((f, i) => (i === 15 ? { ...f, poses: [stick(0.9, 0.1)] } : f));
    const idx = gappy[10].poses.findIndex(p => p[16].y === 0.4);
    const track = trackAthlete(gappy, [{ frame: 10, pose: idx }]);
    expect(track[15]).toBeNull();
    expect(track[16]?.[16].y).toBeCloseTo(0.4, 9);
  });

  it('skips a person of a different size even when closer than the athlete', () => {
    // A child-sized figure (h 0.15) sits right where the athlete was; the athlete moved 0.05 away
    const fs: RawPoseFrame[] = [
      { time: 0, poses: [stick(0.5, 0.5)] },
      { time: 1 / 30, poses: [stick(0.5, 0.52, 0.15), stick(0.55, 0.5)] },
    ];
    expect(trackAthlete(fs, [{ frame: 0, pose: 0 }])[1]?.[0].x).toBe(0.55);
  });

  it('re-anchors from a later pick, so a track that drifted to someone else is fixed', () => {
    // Two runners of the same size cross: A moves right, B moves left, they meet at frame 10
    const xs = (i: number) => [0.2 + i * 0.03, 0.8 - i * 0.03];
    const fs: RawPoseFrame[] = Array.from({ length: 21 }, (_, i) => ({ time: i / 30, poses: xs(i).map(x => stick(x, 0.5)) }));
    const a = (i: number) => fs[i].poses.findIndex(p => Math.abs(p[0].x - xs(i)[0]) < 1e-9);
    const both = trackAthlete(fs, [{ frame: 0, pose: a(0) }, { frame: 20, pose: a(20) }]);
    expect(both[20]?.[0].x).toBeCloseTo(xs(20)[0], 9);
    expect(both[3]?.[0].x).toBeCloseTo(xs(3)[0], 9);
  });

  it('reads anchors, the old single pick, or the default', () => {
    expect(savedPicks(frames, [{ frame: 3, pose: 1 }])).toEqual([{ frame: 3, pose: 1 }]);
    expect(savedPicks(frames, undefined, { frame: 4, pose: 0 })).toEqual([{ frame: 4, pose: 0 }]);
    expect(savedPicks(frames)).toEqual([defaultPick(frames)]);
    expect(savedPicks([])).toEqual([]);
  });

  it('defaults to the tallest pose in the middle frame', () => {
    const pick = defaultPick(frames)!;
    expect(frames[pick.frame].poses[pick.pose][16].y).toBeCloseTo(0.4, 9);
    expect(defaultPick([{ time: 0, poses: [] }])).toBeNull();
  });
});
