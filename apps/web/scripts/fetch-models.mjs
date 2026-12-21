// Downloads the MediaPipe pose models into public/models so the app serves them from its own domain.
// Runs before dev and build; files already present are kept.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
const BASE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker';
const MODELS = ['lite', 'full', 'heavy'];

mkdirSync(DIR, { recursive: true });
for (const m of MODELS) {
  const file = join(DIR, `pose_landmarker_${m}.task`);
  if (existsSync(file)) continue;
  const url = `${BASE}/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Model download failed: ${url} → ${res.status}`);
  writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  renameSync(`${file}.part`, file);
  console.info(`model ${m}: downloaded`);
}
