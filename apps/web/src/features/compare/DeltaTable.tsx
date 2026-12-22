import { Table, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import type { SplitDelta } from '../../types';
import { splitLabel } from '../../lib/compute';

interface Props { deltas: SplitDelta[] }

export function DeltaTable({ deltas }: Props) {
  const { t } = useTranslation();
  return (
    <Table striped highlightOnHover>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('compare.col.segment')}</Table.Th>
          <Table.Th>{t('compare.runA')}</Table.Th>
          <Table.Th>{t('compare.runB')}</Table.Th>
          <Table.Th>{t('compare.col.delta')}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {deltas.map(d => (
          <Table.Tr key={d.label}>
            <Table.Td>{splitLabel(d.label, t('event.start'), t('event.finish'))}</Table.Td>
            <Table.Td>{d.durationA?.toFixed(3) ?? '—'}</Table.Td>
            <Table.Td>{d.durationB?.toFixed(3) ?? '—'}</Table.Td>
            <Table.Td>
              {d.delta != null && (
                <Text c={d.delta < 0 ? 'green' : d.delta > 0 ? 'red' : 'dimmed'} fw={600}>
                  {d.delta > 0 ? '+' : ''}{d.delta.toFixed(3)}
                </Text>
              )}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
