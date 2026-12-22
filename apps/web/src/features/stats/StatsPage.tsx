import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Stack, Title, Group, Button, Textarea, Modal, Center, Loader, Text, Menu, ActionIcon } from '@mantine/core';
import { IconChartLine, IconDots, IconRuler2, IconShare, IconVideo } from '@tabler/icons-react';
import { useDebouncedCallback } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import { EditCourseModal } from '../course/EditCourseModal';
import { EditSprintModal } from '../sprint/EditSprintModal';
import { EditShotModal } from '../shotput/EditShotModal';
import { RunResults } from './RunResults';
import { ExportItems } from './ExportMenu';
import { ShareModal } from '../share/ShareModal';
import { AdviceCard } from './AdviceCard';
import { CommentsCard } from '../share/CommentsCard';

export function StatsPage() {
  const { runId } = useParams<{ runId: string }>();
  const { runs, loaded, loadAll, updateRun } = useRunsStore();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const run = runs.find(r => r.id === runId);

  const [notes, setNotes] = useState(run?.notes ?? '');
  const [courseOpen, setCourseOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const saveNotes = useDebouncedCallback((v: string) => {
    if (run) updateRun(run.id, { notes: v });
  }, 800);

  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);

  if (!loaded) return <Center p="xl"><Loader /></Center>;
  if (!run) return <div>{t('common.notFound')}</div>;

  const isSprint = run.kind === 'sprint';
  const isShot = run.kind === 'shotput';
  const settingsLabel = t(isSprint ? 'sprint.settings' : isShot ? 'shot.settings' : 'course.edit');
  return (
    <Stack>
      <Stack gap="xs">
        <Title order={2}>{run.name}</Title>
        <Group gap="xs" wrap="nowrap" data-print-hide>
          <Button size="sm" leftSection={<IconVideo size={16} />} onClick={() => navigate(`/annotate/${run.id}`)}>{t('stats.annotate')}</Button>
          {!isShot && !isSprint && (
            <Button variant="default" size="sm" leftSection={<IconChartLine size={16} />} onClick={() => navigate(`/analytics/${run.id}`)}>
              {t('stats.analytics')}
            </Button>
          )}
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon variant="default" size={36} aria-label={t('stats.more')}><IconDots size={18} /></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconRuler2 size={14} />} onClick={() => setCourseOpen(true)}>{settingsLabel}</Menu.Item>
              <Menu.Item leftSection={<IconShare size={14} />} onClick={() => setShareOpen(true)}>{t('share.button')}</Menu.Item>
              <Menu.Divider />
              <ExportItems run={run} />
            </Menu.Dropdown>
          </Menu>
        </Group>
        <Text data-print-only size="sm" c="dimmed">{run.date} · Barrier Lab</Text>
      </Stack>

      <RunResults run={run} others={runs} />

      <AdviceCard run={run} />
      <CommentsCard runId={run.id} />

      <Modal opened={shareOpen} onClose={() => setShareOpen(false)} title={t('share.title')}>
        {shareOpen && <ShareModal runId={run.id} />}
      </Modal>

      <Modal opened={courseOpen} onClose={() => setCourseOpen(false)} title={settingsLabel}>
        {courseOpen && (isShot
          ? <EditShotModal run={run} onDone={() => setCourseOpen(false)} />
          : isSprint
          ? <EditSprintModal run={run} onDone={() => setCourseOpen(false)} />
          : <EditCourseModal run={run} onDone={() => setCourseOpen(false)} />)}
      </Modal>

      <Textarea
        label={t('stats.sessionNotes')}
        placeholder={t('stats.sessionNotesPlaceholder')}
        value={notes}
        onChange={e => { setNotes(e.target.value); saveNotes(e.target.value); }}
        autosize
        minRows={2}
      />
    </Stack>
  );
}
