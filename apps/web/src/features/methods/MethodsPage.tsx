import { Anchor, List, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { METHOD_SECTIONS, REFERENCES } from './references';

/** How the numbers are computed, and the numbered list of works they rest on. */
export function MethodsPage() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Title order={2}>{t('nav.methods')}</Title>
      <Text size="sm" c="dimmed">{t('methods.intro')}</Text>
      {METHOD_SECTIONS.map(id => (
        <Stack key={id} gap={4}>
          <Title order={4}>{t(`methods.${id}.title`)}</Title>
          <Text size="sm">{t(`methods.${id}.body`)}</Text>
        </Stack>
      ))}
      <Title order={4} mt="md">{t('methods.refs')}</Title>
      <List type="ordered" size="sm" spacing={6}>
        {REFERENCES.map(r => (
          <List.Item key={r.text}>
            {r.text}
            {r.url && <> <Anchor href={r.url} target="_blank" rel="noopener noreferrer" style={{ wordBreak: 'break-all' }}>{r.url}</Anchor></>}
          </List.Item>
        ))}
      </List>
    </Stack>
  );
}
