import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { SplitTable } from '../../src/features/stats/SplitTable';
import type { SplitStat } from '../../src/types';

const splits: SplitStat[] = [
  { label: 'Start→H1', duration: 2.75, isInterHurdle: false },
  { label: 'H1→H2',   duration: 1.35, isInterHurdle: true  },
];

describe('SplitTable', () => {
  it('renders split labels and times', () => {
    render(
      <MantineProvider>
        <SplitTable splits={splits} bestHurdleIndex={null} worstHurdleIndex={null} />
      </MantineProvider>
    );
    // the start end is translated (i18n is not initialised here, so the key shows)
    expect(screen.getByText('event.start→H1')).toBeInTheDocument();
    expect(screen.getByText('2.750')).toBeInTheDocument();
  });
});

describe('SplitTable speeds', () => {
  it('shows m/s when known and a dash otherwise', () => {
    render(
      <MantineProvider>
        <SplitTable
          splits={[...splits.slice(0, 1), { ...splits[1], distance: 9.14, speed: 9.14 / 1.35 }]}
          bestHurdleIndex={null} worstHurdleIndex={null} />
      </MantineProvider>
    );
    expect(screen.getByText('6.77')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});

describe('SplitTable hurdle columns', () => {
  it('puts a hurdle in the row of the split that ends at it and hides unmeasured columns', () => {
    render(
      <MantineProvider>
        <SplitTable splits={splits} bestHurdleIndex={null} worstHurdleIndex={null}
          hurdles={[{ hurdle: 1 }, { hurdle: 2, clearanceTime: 0.41 }]} />
      </MantineProvider>
    );
    expect(screen.getByText('0.41').closest('tr')).toHaveTextContent('H1→H2');
    expect(screen.getByText('hurdles.col.clearance')).toBeInTheDocument();
    expect(screen.queryByText('hurdles.col.strides')).not.toBeInTheDocument();
  });
});
