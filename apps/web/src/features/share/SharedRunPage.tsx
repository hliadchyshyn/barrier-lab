import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Badge, Button, Center, Checkbox, Container, Group, Loader, Stack, Text, Textarea, TextInput, Title, UnstyledButton } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { toRun } from '../../lib/runRecord';
import type { Run } from '../../types';
import { slotShortLabel } from '../annotate/SlotChips';
import { RunResults } from '../stats/RunResults';
import { CommentList } from './CommentList';
import { shareApi, type RunComment } from './shareApi';

const AUTHOR_KEY = 'barrier-lab.commentAuthor';

/** Read-only session for a coach with the link: video, events, results and comments; no account. */
export function SharedRunPage() {
  const { token = '' } = useParams<{ token: string }>();
  const { t } = useTranslation();
  const [state, setState] = useState<{ run: Run; videoUrl: string | null } | 'loading' | 'missing'>('loading');
  const [comments, setComments] = useState<RunComment[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);

  useEffect(() => {
    shareApi.shared(token)
      .then(r => { setState({ run: toRun(r.run), videoUrl: r.videoUrl }); setComments(r.comments); })
      .catch(() => setState('missing'));
  }, [token]);

  if (state === 'loading') return <Center p="xl"><Loader /></Center>;
  if (state === 'missing') return <Container p="md"><Alert color="orange">{t('share.missing')}</Alert></Container>;
  const { run, videoUrl } = state;
  const seek = (s: number) => { if (videoRef.current) { videoRef.current.currentTime = s; videoRef.current.pause(); } };
  const marks = run.course?.marks;

  return (
    <Container size="md" p="sm">
      <Stack>
        <Group gap="xs">
          <Text fw={700} c="blue">Barrier Lab</Text>
          <Badge variant="light">{t('share.readOnly')}</Badge>
        </Group>
        <Stack gap={0}>
          <Title order={2}>{run.name}</Title>
          <Text size="sm" c="dimmed">{run.date} · {t(`kind.${run.kind ?? 'hurdles'}`)}</Text>
        </Stack>
        {videoUrl
          ? <video ref={videoRef} src={videoUrl} controls playsInline preload="metadata" onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
              style={{ width: '100%', maxHeight: '45vh', background: '#000', borderRadius: 8 }} />
          : <Text size="sm" c="dimmed">{t('share.noVideo')}</Text>}
        {run.events.length > 0 && (
          <Group gap={6}>
            {run.events.filter(e => e.type !== 'touchdown' && e.type !== 'toeoff').sort((a, b) => a.videoTime - b.videoTime).map((e, i) => (
              <UnstyledButton key={i} onClick={() => seek(e.videoTime)} disabled={!videoUrl}>
                <Badge variant="outline" tt="none">{slotShortLabel(e, t, marks)} · {e.videoTime.toFixed(2)}</Badge>
              </UnstyledButton>
            ))}
          </Group>
        )}
        <RunResults run={run} />
        {run.notes && <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}><b>{t('stats.sessionNotes')}:</b> {run.notes}</Text>}

        <Title order={4}>{t('comments.title')}</Title>
        <CommentList comments={comments} onSeek={videoUrl ? seek : undefined} />
        <CommentForm token={token} time={videoUrl ? time : null} onAdded={c => setComments(cs => [...cs, c])} />
      </Stack>
    </Container>
  );
}

function CommentForm({ token, time, onAdded }: { token: string; time: number | null; onAdded: (c: RunComment) => void }) {
  const { t } = useTranslation();
  const [author, setAuthor] = useState(() => localStorage.getItem(AUTHOR_KEY) ?? '');
  const [text, setText] = useState('');
  const [atFrame, setAtFrame] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = author.trim().length > 0 && author.trim().length <= 60 && text.trim().length > 0 && text.length <= 1000;

  const send = async () => {
    setBusy(true);
    try {
      const c = await shareApi.comment(token, { author: author.trim(), text: text.trim(), ...(atFrame && time ? { videoTime: Math.round(time * 1000) / 1000 } : {}) });
      localStorage.setItem(AUTHOR_KEY, author.trim());
      onAdded(c);
      setText('');
      setError(null);
    } catch (e) {
      setError(e instanceof Error && /many/i.test(e.message) ? t('comments.tooMany') : t('comments.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap="xs">
      <TextInput label={t('comments.author')} value={author} maxLength={60} onChange={e => setAuthor(e.target.value)} />
      <Textarea label={t('comments.text')} value={text} maxLength={1000} autosize minRows={2} onChange={e => setText(e.target.value)} />
      {!!time && <Checkbox checked={atFrame} onChange={e => setAtFrame(e.currentTarget.checked)} label={t('comments.attach', { s: time.toFixed(2) })} />}
      {error && <Text size="xs" c="red">{error}</Text>}
      <Button onClick={send} loading={busy} disabled={!valid} w="fit-content">{t('comments.send')}</Button>
    </Stack>
  );
}
