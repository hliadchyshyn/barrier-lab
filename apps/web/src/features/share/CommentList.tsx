import { ActionIcon, Group, Paper, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { RunComment } from './shareApi';

interface Props {
  comments: RunComment[];
  onSeek?: (time: number) => void;
  onDelete?: (id: string) => void;
}

export function CommentList({ comments, onSeek, onDelete }: Props) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      {comments.map(c => (
        <Paper key={c.id} withBorder p="xs" radius="sm">
          <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Group gap="xs" fz="xs" c="dimmed">
                <Text span size="xs" fw={600}>{c.author}</Text>
                <span>{new Date(c.createdAt).toLocaleString()}</span>
                {c.videoTime !== null && (onSeek
                  ? <Text span size="xs" c="blue" style={{ cursor: 'pointer' }} onClick={() => onSeek(c.videoTime!)}>{t('comments.atTime', { s: c.videoTime.toFixed(2) })}</Text>
                  : <span>{t('comments.atTime', { s: c.videoTime.toFixed(2) })}</span>)}
              </Group>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</Text>
            </Stack>
            {onDelete && (
              <ActionIcon variant="subtle" color="gray" size={28} onClick={() => onDelete(c.id)} aria-label={t('comments.delete')}><IconTrash size={14} /></ActionIcon>
            )}
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}
