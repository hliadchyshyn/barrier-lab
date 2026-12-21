import { useEffect, useState } from 'react';
import { ActionIcon, Button, CopyButton, Group, Loader, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { IconCheck, IconCopy, IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { shareApi, shareLink, type Share } from './shareApi';

/** Read-only links for a coach (no account needed); each can be revoked. */
export function ShareModal({ runId }: { runId: string }) {
  const { t } = useTranslation();
  const [shares, setShares] = useState<Share[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    shareApi.list(runId).then(setShares).catch(() => { setShares([]); setError(t('share.offline')); });
  }, [runId, t]);

  const create = async () => {
    setBusy(true);
    try {
      const s = await shareApi.create(runId);
      setShares(prev => [s, ...(prev ?? [])]);
      setError(null);
    } catch {
      setError(t('share.offline'));
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    try {
      await shareApi.revoke(runId, id);
      setShares(prev => prev?.filter(s => s.id !== id) ?? null);
    } catch {
      setError(t('share.offline'));
    }
  };

  return (
    <Stack gap="sm">
      <Text size="sm">{t('share.hint')}</Text>
      {shares === null ? <Loader size="sm" /> : shares.map(s => (
        <Group key={s.id} gap="xs" wrap="nowrap">
          <TextInput size="xs" readOnly value={shareLink(s.token)} style={{ flex: 1 }} onFocus={e => e.currentTarget.select()} aria-label={t('share.link')} />
          <CopyButton value={shareLink(s.token)}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? t('share.copied') : t('share.copy')}>
                <ActionIcon variant="default" size={30} onClick={copy} aria-label={t('share.copy')}>{copied ? <IconCheck size={16} /> : <IconCopy size={16} />}</ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
          <ActionIcon variant="default" color="red" size={30} onClick={() => revoke(s.id)} aria-label={t('share.revoke')}><IconTrash size={16} /></ActionIcon>
        </Group>
      ))}
      {error && <Text size="xs" c="red">{error}</Text>}
      <Button onClick={create} loading={busy} w="fit-content">{t('share.create')}</Button>
      <Text size="xs" c="dimmed">{t('share.privacy')}</Text>
    </Stack>
  );
}
