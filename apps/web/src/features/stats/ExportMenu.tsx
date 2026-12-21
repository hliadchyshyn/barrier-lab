import { Button, Menu } from '@mantine/core';
import { IconDownload, IconFileTypePdf } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { Run } from '../../types';
import { downloadCSV, downloadText, runsToCSV } from '../../lib/csv';
import { poseToCSV, poseToTRC } from '../../lib/poseExport';
import { timeScale } from '../../lib/sprint';
import { useCachedPose } from '../annotate/pose/useCachedPose';

/** Report and data exports: PDF (browser print), split CSV, per-frame pose CSV and OpenSim .trc. */
export function ExportMenu({ run }: { run: Run }) {
  const { t } = useTranslation();
  const pose = useCachedPose(run.id);
  const ts = timeScale(run.calibration);
  const base = run.name.replace(/[\\/:*?"<>|]+/g, '_');
  return (
    <Menu position="bottom-start">
      <Menu.Target>
        <Button variant="outline" size="sm" leftSection={<IconDownload size={16} />}>{t('export.title')}</Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconFileTypePdf size={14} />} onClick={() => window.print()}>{t('export.pdf')}</Menu.Item>
        {run.kind !== 'shotput' && (
          <Menu.Item onClick={() => downloadCSV(runsToCSV([run]), `${base}-splits.csv`)}>{t('stats.exportCsv')}</Menu.Item>
        )}
        <Menu.Item disabled={!pose} onClick={() => pose && downloadCSV(poseToCSV(pose.frames, pose.size, ts), `${base}-pose.csv`)}>
          {t('export.poseCsv')}
        </Menu.Item>
        <Menu.Item disabled={!pose} onClick={() => pose && downloadText(poseToTRC(pose.frames, pose.size, ts, `${base}.trc`), `${base}.trc`)}>
          {t('export.trc')}
        </Menu.Item>
        {!pose && <Menu.Label>{t('export.needsPose')}</Menu.Label>}
      </Menu.Dropdown>
    </Menu>
  );
}
