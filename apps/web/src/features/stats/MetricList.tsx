import { useState, type ReactNode } from 'react';
import { ActionIcon, Button, Collapse, Group, Paper, Popover, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconInfoCircle } from '@tabler/icons-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Need } from './HurdleAnalysis';

export interface MetricItem {
  id: string;
  label: string;
  value?: string;
  /** What is still missing; empty = measured. */
  needs: Need[];
  /** One or two plain sentences: what the number is. */
  info?: string;
  /** Not something the user can unlock now: not built yet, or impossible from this camera view. */
  unavailable?: 'soon' | 'view';
}

/** The order steps are suggested in: each one tends to unlock the next. */
const ORDER: Need[] = ['marking', 'course', 'takeoffs', 'contacts', 'pose', 'calibration', 'panTrack', 'circle', 'shotTaps', 'fps60', 'rearView'];
const firstNeed = (needs: Need[]) => [...needs].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0];

/** Section title with an ⓘ that opens a short explanation on tap. */
export function InfoTitle({ children, info, order = 4 }: { children: ReactNode; info: ReactNode; order?: 4 | 5 }) {
  const { t } = useTranslation();
  return (
    <Group gap={4} wrap="nowrap">
      <Title order={order}>{children}</Title>
      <Popover width={300} position="bottom-start" withArrow shadow="md">
        <Popover.Target>
          {/* 44 px tap target; negative margins keep the icon beside the title and the row as tall as the title */}
          <ActionIcon variant="subtle" color="gray" size={44} m={-10} aria-label={t('metrics.whatIsThis')}>
            <IconInfoCircle size={16} />
          </ActionIcon>
        </Popover.Target>
        <Popover.Dropdown><Text size="sm">{info}</Text></Popover.Dropdown>
      </Popover>
    </Group>
  );
}

/** A small label over its value. */
export function Stat({ label, value, size = 'lg' }: { label: string; value: string; size?: 'sm' | 'lg' }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={size === 'lg' ? 700 : 600} size={size} style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text>
    </Stack>
  );
}

function MeasuredRow({ item }: { item: MetricItem }) {
  const [open, setOpen] = useState(false);
  const row = (
    <Group justify="space-between" wrap="nowrap" gap="xs" mih={item.info ? 44 : undefined}>
      <Group gap={4} wrap="nowrap">
        <Text size="sm">{item.label}</Text>
        {item.info && <IconChevronDown size={14} style={{ flexShrink: 0, opacity: 0.5, transform: open ? 'rotate(180deg)' : undefined }} />}
      </Group>
      <Text size="sm" fw={600} ta="right">{item.value ?? '—'}</Text>
    </Group>
  );
  if (!item.info) return row;
  return (
    <div>
      <UnstyledButton w="100%" mih={44} onClick={() => setOpen(o => !o)} aria-expanded={open}>{row}</UnstyledButton>
      <Collapse expanded={open}><Text size="xs" c="dimmed" pb={4}>{item.info}</Text></Collapse>
    </div>
  );
}

/**
 * Measured metrics first (tap for what it is), then what to do to get the rest — one step per missing input,
 * naming the metrics it unlocks — instead of a "needs: …" badge on every row.
 */
export function MetricList({ title, info, items }: { title: string; info?: ReactNode; items: MetricItem[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { runId } = useParams(); // absent on a coach's shared link, where nothing can be annotated
  const measured = items.filter(i => !i.unavailable && i.needs.length === 0);
  const missing = items.filter(i => !i.unavailable && i.needs.length > 0);
  const soon = items.filter(i => i.unavailable === 'soon');
  const view = items.filter(i => i.unavailable === 'view');
  const steps = ORDER.map(n => ({ need: n, unlocks: missing.filter(i => firstNeed(i.needs) === n) })).filter(s => s.unlocks.length);
  const names = (xs: MetricItem[]) => xs.map(i => i.label).join(', ');

  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap={6}>
        {info ? <InfoTitle order={5} info={info}>{title}</InfoTitle> : <Title order={5}>{title}</Title>}
        {measured.map(i => <MeasuredRow key={i.id} item={i} />)}
        {measured.length === 0 && <Text size="sm" c="dimmed">{t('metrics.noneYet')}</Text>}

        {runId && steps.length > 0 && (
          <Stack gap={6} mt="xs">
            <Text size="sm" fw={600}>{t('metrics.toGetMore', { count: missing.length })}</Text>
            {steps.map((s, k) => (
              <Group key={s.need} gap="xs" wrap="nowrap" align="flex-start">
                <Text size="sm" fw={700} c="blue" w={16} style={{ flexShrink: 0 }}>{k + 1}</Text>
                <Stack gap={0}>
                  <Text size="sm">{t(`metrics.do.${s.need}`)}</Text>
                  <Text size="xs" c="dimmed">{t('metrics.unlocks', { what: names(s.unlocks) })}</Text>
                </Stack>
              </Group>
            ))}
            <Button size="sm" variant="light" w="fit-content" onClick={() => navigate(`/annotate/${runId}`)}>
              {t('metrics.openAnnotate')}
            </Button>
          </Stack>
        )}
        {soon.length > 0 && <Text size="xs" c="dimmed" mt={4}>{t('metrics.soon', { what: names(soon) })}</Text>}
        {view.length > 0 && <Text size="xs" c="dimmed">{t('metrics.otherView', { what: names(view) })}</Text>}
      </Stack>
    </Paper>
  );
}
