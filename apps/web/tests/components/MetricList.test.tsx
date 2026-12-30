import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MetricList } from '../../src/features/stats/MetricList';

const open = (url: string) => render(
  <MantineProvider>
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        {['/stats/:runId', '/shared/:token'].map(path => (
          <Route key={path} path={path} element={<MetricList title="m" items={[{ id: 'a', label: 'a', needs: ['pose'] }]} />} />
        ))}
      </Routes>
    </MemoryRouter>
  </MantineProvider>
);

describe('MetricList', () => {
  it('offers annotation to the owner', () => {
    open('/stats/1');
    expect(screen.getByText('metrics.openAnnotate')).toBeInTheDocument();
  });
  it('does not on a shared link', () => {
    open('/shared/x');
    expect(screen.queryByText('metrics.openAnnotate')).not.toBeInTheDocument();
    expect(screen.queryByText('metrics.do.pose')).not.toBeInTheDocument();
  });
});
