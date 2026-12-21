import { Group, NumberInput, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface Props {
  fps: number;
  fpsDetected: boolean;
  onFpsChange: (fps: number) => void;
  slowMo: number;
  onSlowMoChange: (factor: number) => void;
  frameMs: number;
}

/** Real frame rate and slow-motion factor; together they define ±1 frame in real time. */
export function TimingInputs({ fps, fpsDetected, onFpsChange, slowMo, onSlowMoChange, frameMs }: Props) {
  const { t } = useTranslation();
  return (
    <Group gap="xs" align="flex-end" wrap="wrap">
      <Tooltip label={t(fpsDetected ? 'annotate.fpsDetected' : 'annotate.fpsManual')} withArrow multiline w={260}>
        <NumberInput size="xs" w={96} min={1} max={1000} allowDecimal={false} value={fps}
          label={t('annotate.fpsUnit')}
          onChange={v => typeof v === 'number' && v >= 1 && onFpsChange(v)} />
      </Tooltip>
      <Tooltip label={t('annotate.slowMoHint')} withArrow multiline w={260}>
        <NumberInput size="xs" w={96} min={1} max={64} decimalScale={2} value={slowMo}
          label={t('annotate.slowMo')} prefix="×"
          onChange={v => typeof v === 'number' && v >= 1 && onSlowMoChange(v)} />
      </Tooltip>
      <span style={{ fontSize: 14, color: 'var(--mantine-color-dimmed)', fontVariantNumeric: 'tabular-nums', paddingBottom: 6 }}>
        {t('annotate.frameError', { ms: frameMs.toFixed(1) })}
      </span>
    </Group>
  );
}
