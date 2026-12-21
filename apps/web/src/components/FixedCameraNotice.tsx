import { Alert, Text } from '@mantine/core';
import { IconCamera } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

/** Shown next to every analysis that needs a tripod: panning or handheld video gives wrong results there. */
export function FixedCameraNotice({ textKey = 'camera.fixedRequired' }: { textKey?: string }) {
  const { t } = useTranslation();
  return (
    <Alert icon={<IconCamera size={16} />} color="yellow" variant="light" p="xs">
      <Text size="xs">{t(textKey)}</Text>
    </Alert>
  );
}
