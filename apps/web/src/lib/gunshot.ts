const WINDOW_S = 0.002;
const HISTORY_WINDOWS = 50; // 100 ms of background before the onset
const MIN_RATIO = 4;        // peak vs background before it
const MAX_RIVAL = 0.6;      // a second onset this strong (elsewhere) makes the answer ambiguous
const RIVAL_GAP_S = 0.2;

/**
 * Time (s) of the sharpest loudness jump in a mono signal, e.g. a starting gun or clapper.
 * Onset strength = window peak minus the mean of the preceding 100 ms. Returns null when nothing
 * stands out or when several similar impulses compete (footsteps, hurdle hits): a wrong start is
 * worse than none. Phone mics and messenger re-encoding often erase a distant gun entirely.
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
  const strength = new Float32Array(n);
  const background = new Float32Array(n);
  let history = 0;
  for (let i = 0; i < HISTORY_WINDOWS; i++) history += env[i];
  let best = -1;
  for (let i = HISTORY_WINDOWS; i < n; i++) {
    background[i] = history / HISTORY_WINDOWS;
    strength[i] = env[i] - background[i];
    if (best < 0 || strength[i] > strength[best]) best = i;
    history += env[i] - env[i - HISTORY_WINDOWS];
  }
  if (best < 0 || strength[best] <= 0) return null;

  const globalPeak = env.reduce((m, v) => Math.max(m, v), 0);
  const gap = Math.round(RIVAL_GAP_S / WINDOW_S);
  let rival = 0;
  for (let i = HISTORY_WINDOWS; i < n; i++) {
    if (Math.abs(i - best) > gap) rival = Math.max(rival, strength[i]);
  }
  const ratio = env[best] / Math.max(background[best], 1e-4);
  if (strength[best] < 0.3 * globalPeak || ratio < MIN_RATIO || rival > MAX_RIVAL * strength[best]) return null;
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
