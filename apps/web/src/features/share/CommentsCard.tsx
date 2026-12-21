import { useEffect, useState } from 'react';
import { Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { shareApi, type RunComment } from './shareApi';
import { CommentList } from './CommentList';

/** Coach comments left through share links; shown to the owner only when there are any. */
export function CommentsCard({ runId }: { runId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [comments, setComments] = useState<RunComment[]>([]);
  useEffect(() => {
    shareApi.comments(runId).then(setComments).catch(() => setComments([])); // offline: comments are a server feature
  }, [runId]);
  if (!comments.length) return null;
  return (
    <Stack gap="xs">
      <Title order={4}>{t('comments.title')}</Title>
      <CommentList comments={comments}
        onSeek={time => navigate(`/annotate/${runId}`, { state: { seekTo: time } })}
        onDelete={id => shareApi.deleteComment(runId, id).then(() => setComments(cs => cs.filter(c => c.id !== id)))
          .catch(() => notifications.show({ color: 'red', message: t('share.offline') }))} />
      <Text size="xs" c="dimmed">{t('comments.hint')}</Text>
    </Stack>
  );
}
