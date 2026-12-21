import { describe, it, expect } from 'vitest';
import { LANDMARK_NAMES, poseToCSV, poseToTRC } from '../../src/lib/poseExport';
import type { Landmark } from '../../src/lib/poseMath';

const size = { width: 1920, height: 1080 };
const lm = (k: number): Landmark[] => Array.from({ length: 33 }, (_, i) => ({ x: (i + k) / 100, y: 0.25, visibility: 0.9 }));
const frames = [{ time: 2, landmarks: lm(0) }, { time: 2.25, landmarks: lm(1) }, { time: 2.5, landmarks: lm(2) }];

describe('pose export', () => {
  it('has 33 named landmarks', () => {
    expect(LANDMARK_NAMES).toHaveLength(33);
    expect(LANDMARK_NAMES[23]).toBe('left_hip');
  });

  it('writes CSV with real time and pixel coordinates', () => {
    const lines = poseToCSV(frames, size, 0.25).trim().split('\n');
    expect(lines).toHaveLength(4);
    const head = lines[0].split(',');
    expect(head.length).toBe(2 + 11 + 33 * 3);
    const row = lines[2].split(',');
    expect(row[0]).toBe('2.250000');
    expect(row[1]).toBe('0.062500'); // 0.25 s of video at ×4 slow motion
    const nose = head.indexOf('nose_x');
    expect(row[nose]).toBe('19.20');
    expect(row[nose + 1]).toBe('270.00');
  });

  it('reports the camera rate even when frames without a person are missing', () => {
    const gappy = [0, 1, 2, 3, 10, 11].map(i => ({ time: i / 60, landmarks: lm(0) }));
    expect(poseToTRC(gappy, size, 1, 'g.trc').split('\n')[2].split('\t')[0]).toBe('60.00');
  });

  it('writes a TRC header OpenSim can read, Y up', () => {
    const lines = poseToTRC(frames, size, 1, 'run.trc').split('\n');
    expect(lines[0]).toBe('PathFileType\t4\t(X/Y/Z)\trun.trc');
    expect(lines[2].split('\t')).toEqual(['4.00', '4.00', '3', '33', 'px', '4.00', '1', '3']);
    expect(lines[3].split('\t').slice(0, 3)).toEqual(['Frame#', 'Time', 'nose']);
    expect(lines[4].split('\t').slice(2, 5)).toEqual(['X1', 'Y1', 'Z1']);
    expect(lines[5]).toBe('');
    const first = lines[6].split('\t');
    expect(first.slice(0, 5)).toEqual(['1', '0.000000', '0.000', '810.000', '0']);
    expect(first).toHaveLength(2 + 33 * 3);
  });
});
