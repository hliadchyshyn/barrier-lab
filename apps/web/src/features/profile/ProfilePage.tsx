import { Avatar, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { IconBook, IconHeart, IconLogout, IconShield } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/auth';
import { LangSwitch } from '../../components/Layout';
import { AdviceRulesEditor } from './AdviceRulesEditor';

/** Phone "Profile" tab: what the desktop header keeps in its menu. */
export function ProfilePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, signOut } = useAuthStore();
  return (
    <Stack>
      <Title order={2}>{t('nav.profile')}</Title>
      <Paper withBorder p="md" radius="md">
        <Group wrap="nowrap">
          <Avatar radius="xl" size="lg">{user?.name?.[0]?.toUpperCase() ?? '?'}</Avatar>
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} truncate>{user?.name}</Text>
            <Text size="sm" c="dimmed" truncate>{user?.email}</Text>
          </Stack>
        </Group>
      </Paper>
      <Group justify="space-between">
        <Text>{t('profile.language')}</Text>
        <LangSwitch />
      </Group>
      <AdviceRulesEditor />
      <Button variant="light" size="md" leftSection={<IconBook size={18} />} onClick={() => navigate('/methods')}>
        {t('nav.methods')}
      </Button>
      {user?.role === 'admin' && (
        <Button variant="light" size="md" leftSection={<IconShield size={18} />} onClick={() => navigate('/admin')}>
          {t('nav.admin')}
        </Button>
      )}
      <Button component="a" href="https://send.monobank.ua/chaZmHXiy" target="_blank" rel="noopener noreferrer"
        variant="light" color="pink" size="md" leftSection={<IconHeart size={18} />}>
        {t('nav.donate')}
      </Button>
      <Button variant="default" size="md" leftSection={<IconLogout size={18} />}
        onClick={async () => { await signOut(); navigate('/login'); }}>
        {t('nav.signOut')}
      </Button>
    </Stack>
  );
}
