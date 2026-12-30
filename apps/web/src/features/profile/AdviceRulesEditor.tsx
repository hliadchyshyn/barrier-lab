import { useEffect, useState } from 'react';
import { ActionIcon, Button, Group, NumberInput, Paper, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';
import type { AdviceRule, AnalysisKind, MetricKey } from '../../types';
import { METRICS, METRIC_UNIT } from '../../lib/advice';
import { useAdviceRules } from '../../store/adviceRules';
import { useMetricFormat } from '../stats/AdviceCard';
import { InfoTitle } from '../stats/MetricList';

const KINDS: AnalysisKind[] = ['hurdles', 'sprint', 'shotput'];

/** The coach's own advice: "when <metric> is above/below <value>, show <text>", per kind of session. */
export function AdviceRulesEditor() {
  const { t } = useTranslation();
  const { rules, loaded, load, save } = useAdviceRules();
  useEffect(() => { if (!loaded) void load(); }, [loaded, load]);
  const fmt = useMetricFormat();
  const [kind, setKind] = useState<AnalysisKind>('sprint');
  const [metric, setMetric] = useState<MetricKey>(METRICS.sprint[0]);
  const [op, setOp] = useState<'<' | '>'>('>');
  const [value, setValue] = useState<number | ''>('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const store = async (next: AdviceRule[]) => {
    setBusy(true);
    try { await save(next); setError(null); return true; } catch { setError(t('advice.saveFailed')); return false; } finally { setBusy(false); }
  };
  const add = async () => {
    if (value === '' || !text.trim()) return;
    if (await store([...rules, { id: uuidv4(), kind, metric, op, value, text: text.trim() }])) { setText(''); setValue(''); }
  };

  return (
    <Stack gap="xs">
      <InfoTitle info={t('advice.rulesHint')}>{t('advice.rulesTitle')}</InfoTitle>
      {rules.map(r => (
        <Paper key={r.id} withBorder p="xs" radius="md">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text size="xs" c="dimmed">{t(`kind.${r.kind}`)}: {t(`advice.metric.${r.metric}`)} {r.op} {fmt(r.metric, r.value)}</Text>
              <Text size="sm">{r.text}</Text>
            </Stack>
            <ActionIcon variant="default" size={30} disabled={busy} aria-label={t('advice.delete')}
              onClick={() => store(rules.filter(x => x.id !== r.id))}><IconTrash size={16} /></ActionIcon>
          </Group>
        </Paper>
      ))}
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <Select size="xs" label={t('advice.kind')} allowDeselect={false} value={kind}
          data={KINDS.map(k => ({ value: k, label: t(`kind.${k}`) }))}
          onChange={v => { const k = v as AnalysisKind; setKind(k); setMetric(METRICS[k][0]); }} />
        <Select size="xs" label={t('advice.metricLabel')} allowDeselect={false} value={metric}
          data={METRICS[kind].map(m => ({ value: m, label: `${t(`advice.metric.${m}`)}, ${t(`advice.unit.${METRIC_UNIT[m]}`)}` }))}
          onChange={v => setMetric(v as MetricKey)} />
        <Select size="xs" label={t('advice.when')} allowDeselect={false} value={op}
          data={[{ value: '>', label: t('advice.above') }, { value: '<', label: t('advice.below') }]} onChange={v => setOp(v as '<' | '>')} />
        <NumberInput size="xs" label={t('advice.value')} decimalScale={3} value={value} onChange={v => setValue(typeof v === 'number' ? v : '')} />
      </SimpleGrid>
      <TextInput size="xs" label={t('advice.text')} maxLength={300} value={text} onChange={e => setText(e.target.value)} />
      {error && <Text size="xs" c="red">{error}</Text>}
      <Button size="compact-sm" w="fit-content" loading={busy} disabled={value === '' || !text.trim()} onClick={add}>{t('advice.add')}</Button>
    </Stack>
  );
}
