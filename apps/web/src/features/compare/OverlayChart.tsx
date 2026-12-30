import { BarChart } from '@mantine/charts';
import { useTranslation } from 'react-i18next';
import type { SplitDelta } from '../../types';
import { splitLabel } from '../../lib/compute';

interface Props { deltas: SplitDelta[]; nameA: string; nameB: string }

export function OverlayChart({ deltas, nameA, nameB }: Props) {
  const { t } = useTranslation();
  const data = deltas.map(d => ({
    segment: splitLabel(d.label, t('event.start'), t('event.finish')),
    a: d.durationA, // null = not marked: no bar
    b: d.durationB,
  }));

  return (
    <BarChart
      h={250}
      data={data}
      dataKey="segment"
      series={[
        { name: 'a', label: nameA, color: 'blue' },
        { name: 'b', label: nameB, color: 'orange' },
      ]}
      tickLine="x"
    />
  );
}
