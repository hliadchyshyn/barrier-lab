import { Stack, Table, Badge } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { SplitStat } from '../../types';
import { splitLabel } from '../../lib/compute';
import type { HurdleRow } from '../../lib/hurdleMetrics';
import { InfoTitle } from './MetricList';

interface Props {
  splits: SplitStat[];
  bestHurdleIndex: number | null;
  worstHurdleIndex: number | null;
  /** Clearance and strides per hurdle, shown in the row of the split that ends at it. */
  hurdles?: HurdleRow[];
}

const num = (v: number | undefined) => v?.toFixed(2);

export function SplitTable({ splits, bestHurdleIndex, worstHurdleIndex, hurdles = [] }: Props) {
  const { t } = useTranslation();
  // Only the columns something was measured for
  const columns = [
    { key: 'clearance', cell: (r: HurdleRow) => num(r.clearanceTime) },
    { key: 'ground', cell: (r: HurdleRow) => num(r.groundTime) },
    { key: 'strides', cell: (r: HurdleRow) => r.strides },
    { key: 'avgStride', cell: (r: HurdleRow) => num(r.avgStride) },
    { key: 'leadLeg', cell: (r: HurdleRow) => r.leadLeg && `${t(`event.foot${r.leadLeg}`)}${r.legChange ? ' ⇄' : ''}` },
  ].filter(c => hurdles.some(r => c.cell(r) !== undefined));

  return (
    <Stack gap={4}>
      {columns.length > 0 && <InfoTitle info={t('hurdles.tableHint')}>{t('hurdles.title')}</InfoTitle>}
      <Table.ScrollContainer minWidth={columns.length ? 560 : 300}>
        <Table striped highlightOnHover style={{ fontVariantNumeric: 'tabular-nums' }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('stats.segment')}</Table.Th>
              <Table.Th>{t('stats.time')}</Table.Th>
              <Table.Th>{t('stats.speed')}</Table.Th>
              {columns.map(c => <Table.Th key={c.key}>{t(`hurdles.col.${c.key}`)}</Table.Th>)}
              <Table.Th></Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {splits.map(s => {
              const hNum = Number(s.label.match(/H(\d+)→/)?.[1]);
              const isBest  = s.isInterHurdle && hNum === bestHurdleIndex;
              const isWorst = s.isInterHurdle && hNum === worstHurdleIndex;
              const hurdle = hurdles.find(r => s.label.endsWith(`→H${r.hurdle}`));
              return (
                <Table.Tr key={s.label}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>{splitLabel(s.label, t('event.start'), t('event.finish'))}</Table.Td>
                  <Table.Td>{s.duration.toFixed(3)}</Table.Td>
                  <Table.Td>{s.speed !== undefined ? s.speed.toFixed(2) : '—'}</Table.Td>
                  {columns.map(c => <Table.Td key={c.key}>{(hurdle && c.cell(hurdle)) ?? '—'}</Table.Td>)}
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>
                    {s.isPB  && <Badge color="yellow" size="xs" mr={4}>{t('stats.badge.pb')}</Badge>}
                    {isBest  && <Badge color="green"  size="xs" mr={4}>{t('stats.badge.best')}</Badge>}
                    {isWorst && <Badge color="red"    size="xs">{t('stats.badge.worst')}</Badge>}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
