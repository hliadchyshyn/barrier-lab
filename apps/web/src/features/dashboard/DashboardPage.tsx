import { useState, useEffect } from 'react';
import { ActionIcon, Affix, Box, Button, Center, Loader, Stack, Title, Text, Modal, TextInput, Group, FileButton, SegmentedControl } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { BOTTOM_NAV_HEIGHT } from '../../components/Layout';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useRunsStore } from '../../store/runs';
import { RunCard } from './RunCard';
import { CourseSetup, useCourseSetup } from '../course/CourseSetup';
import { SprintSetup, useSprintSetup } from '../sprint/SprintSetup';
import { ShotSetup, useShotSetup } from '../shotput/ShotSetup';
import type { AnalysisKind, Run } from '../../types';
import { v4 as uuidv4 } from 'uuid';
import { saveVideo, uploadVideoToR2 } from '../../lib/videoStorage';

export function DashboardPage() {
  const { t } = useTranslation();
  const { runs, loaded, loadAll, addRun, deleteRun } = useRunsStore();
  const navigate = useNavigate();
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AnalysisKind>('hurdles');
  const courseSetup = useCourseSetup();
  const sprintSetup = useSprintSetup();
  const shotSetup = useShotSetup();
  const ready = kind === 'sprint' ? sprintSetup.choice !== null : kind === 'shotput' ? shotSetup.choice !== null : courseSetup.choice !== null;
  const [videoFile, setVideoFile] = useState<File | null>(null);

  useEffect(() => { if (!loaded) loadAll(); }, [loaded, loadAll]);

  const handleCreate = async () => {
    if (!videoFile || !name.trim() || !ready) return;
    const id = uuidv4();
    const base = { id, name: name.trim(), date: new Date().toISOString().slice(0, 10), events: [], notes: '', createdAt: Date.now() };
    const sprint = sprintSetup.choice;
    const hurdles = courseSetup.choice;
    const shot = shotSetup.choice;
    const run: Run = kind === 'sprint' && sprint
      ? { ...base, kind: 'sprint', discipline: 'custom', hurdleCount: 0, course: sprint.course, calibration: sprint.calibration }
      : kind === 'shotput' && shot
      ? { ...base, kind: 'shotput', discipline: 'custom', hurdleCount: 0, shot }
      : {
          ...base, kind: 'hurdles', discipline: hurdles!.discipline, course: hurdles!.course,
          hurdleCount: hurdles!.course.hurdleCount,
        };
    await addRun(run);
    await saveVideo(id, videoFile);
    uploadVideoToR2(id, videoFile).catch(err =>
      console.error('R2 upload failed:', err),
    );
    navigate(`/annotate/${id}`, { state: { videoFile } });
    setModalOpen(false);
    setName('');
    setVideoFile(null);
  };

  return (
    <Stack>
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>{t('dashboard.title')}</Title>
        <Button onClick={() => setModalOpen(true)} size="sm" style={{ flexShrink: 0 }} visibleFrom="sm">
          {t('dashboard.newRun')}
        </Button>
      </Group>

      {!loaded && <Center p="xl"><Loader /></Center>}
      {loaded && runs.length === 0 && (
        <Text c="dimmed">{t('dashboard.empty')}</Text>
      )}

      {runs.map(run => (
        <RunCard key={run.id} run={run} onDelete={() => {
          deleteRun(run.id).catch(() => notifications.show({ color: 'red', message: t('dashboard.deleteFailed') }));
        }} />
      ))}

      {/* Phone: round "+" above the bottom tabs; the spacer keeps the last card's menu clear of it */}
      <Box hiddenFrom="sm" h={56} />
      <Affix position={{ bottom: `calc(${BOTTOM_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))`, right: 16 }} hiddenFrom="sm">
        <ActionIcon size={56} radius="xl" variant="filled" onClick={() => setModalOpen(true)} aria-label={t('dashboard.newRun')}
          style={{ boxShadow: 'var(--mantine-shadow-md)' }}>
          <IconPlus size={28} />
        </ActionIcon>
      </Affix>

      <Modal opened={modalOpen} onClose={() => setModalOpen(false)} title={t('dashboard.modalTitle')}>
        <Stack>
          <TextInput
            label={t('dashboard.runName')}
            placeholder={t('dashboard.runNamePlaceholder')}
            value={name}
            onChange={e => setName(e.target.value)}
          />
          <SegmentedControl value={kind} onChange={v => setKind(v as AnalysisKind)} data={[
            { value: 'hurdles', label: t('kind.hurdles') },
            { value: 'sprint', label: t('kind.sprint') },
            { value: 'shotput', label: t('kind.shotput') },
          ]} />
          {kind === 'sprint' ? <SprintSetup setup={sprintSetup} />
            : kind === 'shotput' ? <ShotSetup setup={shotSetup} />
            : <CourseSetup setup={courseSetup} />}
          <FileButton onChange={setVideoFile} accept="video/*">
            {props => (
              <Button variant="outline" {...props}>
                {videoFile ? videoFile.name : t('dashboard.selectVideo')}
              </Button>
            )}
          </FileButton>
          <Button disabled={!videoFile || !name.trim() || !ready} onClick={handleCreate}>
            {t('dashboard.create')}
          </Button>
        </Stack>
      </Modal>
    </Stack>
  );
}
