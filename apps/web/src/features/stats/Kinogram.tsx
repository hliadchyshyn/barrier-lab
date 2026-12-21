import { useEffect, useState } from 'react';
import { Button, Group, Loader, ScrollArea, Stack, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { SKELETON } from '../annotate/PoseOverlay';
import type { Landmark } from '../../lib/poseMath';

export interface KinogramFrame {
  key: string;
  time: number; // video time, s
  approx: boolean;
  landmarks?: Landmark[];
}

interface Props {
  src: string;
  frames: KinogramFrame[];
  labelOf: (f: KinogramFrame) => string;
  fileName: string;
}

const TILE_H = 320;

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error('video')), { once: true });
    video.currentTime = time;
  });
}

/** Crop box around the athlete (same size in every tile), or the whole frame without pose. */
function cropBoxes(frames: KinogramFrame[], vw: number, vh: number) {
  const boxes = frames.map(f => {
    if (!f.landmarks) return null;
    const xs = f.landmarks.map(p => p.x * vw), ys = f.landmarks.map(p => p.y * vh);
    return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2, h: Math.max(...ys) - Math.min(...ys) };
  });
  if (boxes.some(b => !b)) return frames.map(() => ({ x: 0, y: 0, w: vw, h: vh }));
  const h = Math.min(vh, Math.max(...boxes.map(b => b!.h)) * 1.5);
  const w = Math.min(vw, h * 0.75);
  return boxes.map(b => ({ x: Math.min(Math.max(0, b!.cx - w / 2), vw - w), y: Math.min(Math.max(0, b!.cy - h / 2), vh - h), w, h }));
}

async function render(src: string, frames: KinogramFrame[], labels: string[]): Promise<string> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; // the canvas must stay exportable
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('video')); });
  const vw = video.videoWidth, vh = video.videoHeight;
  const crops = cropBoxes(frames, vw, vh);
  const tileW = Math.round((TILE_H * crops[0].w) / crops[0].h);
  const out = document.createElement('canvas');
  out.width = tileW * frames.length;
  out.height = TILE_H + 28;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  for (let i = 0; i < frames.length; i++) {
    await seek(video, frames[i].time);
    const c = crops[i], k = TILE_H / c.h, x0 = i * tileW;
    ctx.drawImage(video, c.x, c.y, c.w, c.h, x0, 0, tileW, TILE_H);
    const lm = frames[i].landmarks;
    if (lm) {
      ctx.strokeStyle = 'rgba(57,255,20,0.9)';
      ctx.lineWidth = 2;
      const px = (p: Landmark) => [x0 + (p.x * vw - c.x) * k, (p.y * vh - c.y) * k] as const;
      for (const [a, b] of SKELETON) {
        ctx.beginPath(); ctx.moveTo(...px(lm[a])); ctx.lineTo(...px(lm[b])); ctx.stroke();
      }
    }
    ctx.fillStyle = '#222';
    ctx.font = '14px sans-serif';
    ctx.fillText(labels[i], x0 + 6, TILE_H + 19, tileW - 12);
    if (i > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(x0, 0, 2, TILE_H); }
  }
  video.removeAttribute('src');
  video.load();
  return out.toDataURL('image/png');
}

/** Clearance kinogram: one cropped frame per moment, with the skeleton when pose data exists. */
export function Kinogram({ src, frames, labelOf, fileName }: Props) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const key = frames.map(f => f.time).join();

  useEffect(() => {
    let live = true;
    setUrl(null);
    setError(false);
    render(src, frames, frames.map(labelOf))
      .then(u => { if (live) setUrl(u); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
    // frames are recomputed each render; `key` captures what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key]);

  if (error) return <Text size="sm" c="red">{t('kinogram.error')}</Text>;
  if (!url) return <Group gap="xs"><Loader size="xs" /><Text size="sm" c="dimmed">{t('kinogram.building')}</Text></Group>;
  return (
    <Stack gap="xs">
      <ScrollArea type="auto" offsetScrollbars>
        <img src={url} alt={t('kinogram.title')} style={{ height: 220, display: 'block', borderRadius: 4 }} />
      </ScrollArea>
      <Button component="a" href={url} download={fileName} size="xs" variant="default" leftSection={<IconDownload size={14} />} w="fit-content">
        {t('kinogram.download')}
      </Button>
    </Stack>
  );
}
