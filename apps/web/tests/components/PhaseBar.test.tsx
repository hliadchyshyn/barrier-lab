import { fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { vi } from 'vitest';
import { PhaseBar } from '../../src/features/annotate/PhaseTimeline';

const bar = (currentTime: number, onSeek: (t: number) => void) => render(
  <MantineProvider>
    <PhaseBar duration={4} currentTime={currentTime} onSeek={onSeek}
      legend={[{ label: 'Біг', color: '#6c757d' }]}
      segments={[{ start: 0, end: 4, color: '#6c757d', bg: 'rgba(108,117,125,0.15)', label: 'Біг' }]} />
  </MantineProvider>
);

describe('PhaseBar keyboard', () => {
  it('seeks with the arrow keys and stays within the video', () => {
    const onSeek = vi.fn();
    bar(1, onSeek);
    const slider = screen.getByRole('slider');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft', shiftKey: true });
    fireEvent.keyDown(slider, { key: 'End' });
    fireEvent.keyDown(slider, { key: 'Enter' });
    expect(onSeek.mock.calls.map(c => c[0])).toEqual([1.1, 0, 4]);
  });
});
