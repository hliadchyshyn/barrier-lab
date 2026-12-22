import { Card, Text, Badge, Group, ActionIcon, Menu } from '@mantine/core';
import type { KeyboardEvent, SyntheticEvent } from 'react';
import { IconDotsVertical, IconTrash, IconVideo, IconChartLine } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { computeStats, formatTime } from '../../lib/compute';
import { analyzeSprint } from '../../lib/sprint';
import type { Run } from '../../types';

interface Props {
  run: Run;
  onDelete: () => void;
}

export function RunCard({ run, onDelete }: Props) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const total = run.kind === 'sprint' ? analyzeSprint(run).totalTime : run.kind === 'shotput' ? null : computeStats(run).totalTime;
  const totalLabel = run.kind === 'shotput'
    ? (run.shot?.resultM ? `${run.shot.resultM.toFixed(2)} ${t('unit.m')}` : '—')
    : total ? formatTime(total) : '—';
  const badge = run.kind === 'shotput'
    ? `${t('kind.shotput')}${run.shot ? ` · ${run.shot.massKg} ${t('unit.kg')}` : ''}`
    : run.kind === 'sprint' && run.course ? `${t('kind.sprint')} · ${run.course.distance} ${t('unit.m')}`
    : run.discipline === 'custom' && run.course ? `${run.course.distance} ${t('unit.m')} · ${run.course.hurdleCount}H`
    : t(`discipline.${run.discipline}`, { defaultValue: run.discipline });

  const open = () => navigate(`/stats/${run.id}`);
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  // The menu renders in a portal, but React still bubbles its clicks through here: keep them off the card
  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <Card shadow="sm" radius="md" withBorder role="link" tabIndex={0} aria-label={t('dashboard.openStats', { name: run.name })}
      onClick={open} onKeyDown={onKey} style={{ cursor: 'pointer' }}>
      <Group justify="space-between" mb="xs" wrap="nowrap">
        <Text fw={600}>{run.name}</Text>
        <div onClick={stop} onKeyDown={stop}>
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon variant="subtle" size={44} m={-10} aria-label={t('dashboard.runMenu')}><IconDotsVertical size={16} /></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconVideo size={14} />} onClick={() => navigate(`/annotate/${run.id}`)}>{t('stats.annotate')}</Menu.Item>
              {run.kind !== 'shotput' && run.kind !== 'sprint' && (
                <Menu.Item leftSection={<IconChartLine size={14} />} onClick={() => navigate(`/analytics/${run.id}`)}>{t('stats.analytics')}</Menu.Item>
              )}
              <Menu.Divider />
              <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={onDelete}>{t('common.delete')}</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </div>
      </Group>
      <Group gap="xs">
        <Badge variant="light" tt="none">{badge}</Badge>
        <Text size="sm" c="dimmed">{run.date}</Text>
        <Text size="sm" fw={500} ml="auto">{totalLabel}</Text>
      </Group>
      {run.notes && <Text size="xs" c="dimmed" mt="xs" lineClamp={1}>{run.notes}</Text>}
    </Card>
  );
}
