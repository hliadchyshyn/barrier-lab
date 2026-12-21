const WINDOW_S = 0.002;
const HISTORY_WINDOWS = 50; // 100 ms of background before the onset

/**
 * Time (s) of the sharpest loudness jump in a mono signal, e.g. a starting gun or clapper.
 * Onset strength = window peak minus the mean of the preceding 100 ms; null if nothing stands out.
 */
export function detectGunshot(samples: Float32Array, sampleRate: number): number | null {
  const win = Math.max(1, Math.round(WINDOW_S * sampleRate));
  const n = Math.floor(samples.length / win);
  if (n <= HISTORY_WINDOWS) return null;
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (let j = i * win; j < (i + 1) * win; j++) peak = Math.max(peak, Math.abs(samples[j]));
    env[i] = peak;
  }
  let best = -1, bestStrength = 0, history = 0;
  for (let i = 0; i < HISTORY_WINDOWS; i++) history += env[i];
  for (let i = HISTORY_WINDOWS; i < n; i++) {
    const strength = env[i] - history / HISTORY_WINDOWS;
    if (strength > bestStrength) { bestStrength = strength; best = i; }
    history += env[i] - env[i - HISTORY_WINDOWS];
  }
  const globalPeak = env.reduce((m, v) => Math.max(m, v), 0);
  // A real gun jumps well above the background; reject flat or noise-only tracks
  if (best < 0 || bestStrength < 0.3 * globalPeak) return null;
  return (best * win) / sampleRate;
}

/** Decodes a video's audio track and finds the gun. Loads the whole file into memory. */
export async function findGunshotInVideo(src: string): Promise<number | null> {
  // shortcut: decodes the whole clip in memory; fine for sprint clips (< ~1 min), stream it if long videos appear
  const data = await (await fetch(src)).arrayBuffer();
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(data);
    return detectGunshot(audio.getChannelData(0), audio.sampleRate);
  } finally {
    ctx.close();
  }
}
