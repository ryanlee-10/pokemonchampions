import { useAppStore } from '../app/store';

export type SfxKind =
  | 'select'
  | 'charge'
  | 'launch'
  | 'hit'
  | 'hit-super'
  | 'hit-resist'
  | 'status'
  | 'shield'
  | 'stat-up'
  | 'stat-down'
  | 'mega'
  | 'faint'
  | 'switch'
  | 'heal';

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    sharedCtx = new AC();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function getGain(): number {
  const { masterVolume, sfxVolume } = useAppStore.getState().settings;
  return Math.max(0, Math.min(1, (masterVolume / 100) * (sfxVolume / 100))) * 0.22;
}

function tone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  dur: number,
  type: OscillatorType = 'sine',
  gainScale = 1,
  delay = 0
) {
  const vol = getGain() * gainScale;
  if (vol <= 0.001) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freqStart), t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);

  g.gain.setValueAtTime(0.001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(ctx: AudioContext, dur: number, cutoff: number, gainScale = 1, delay = 0) {
  const vol = getGain() * gainScale;
  if (vol <= 0.001) return;
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const g = ctx.createGain();
  const t0 = ctx.currentTime + delay;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(t0);
}

export function playSfx(kind: SfxKind) {
  try {
    if (getGain() <= 0.001) return;
    const ctx = getCtx();
    if (!ctx) return;

    switch (kind) {
      case 'select':
        tone(ctx, 680, 920, 0.06, 'triangle', 0.55);
        break;
      case 'charge':
        tone(ctx, 260, 640, 0.18, 'sine', 0.55);
        break;
      case 'launch':
        noiseBurst(ctx, 0.22, 1600, 0.65);
        tone(ctx, 420, 190, 0.2, 'sawtooth', 0.3);
        break;
      case 'hit':
        noiseBurst(ctx, 0.16, 950, 1.0);
        tone(ctx, 180, 58, 0.18, 'triangle', 0.95);
        break;
      case 'hit-super':
        noiseBurst(ctx, 0.22, 1800, 1.1);
        tone(ctx, 220, 62, 0.2, 'sawtooth', 0.9);
        tone(ctx, 740, 1180, 0.18, 'triangle', 0.7, 0.04);
        break;
      case 'hit-resist':
        noiseBurst(ctx, 0.11, 450, 0.6);
        tone(ctx, 120, 75, 0.12, 'sine', 0.65);
        break;
      case 'status':
        tone(ctx, 520, 780, 0.16, 'sine', 0.6);
        tone(ctx, 660, 990, 0.18, 'sine', 0.5, 0.07);
        break;
      case 'shield':
        tone(ctx, 880, 1320, 0.16, 'sine', 0.6);
        tone(ctx, 1320, 1760, 0.2, 'triangle', 0.45, 0.06);
        break;
      case 'stat-up':
        tone(ctx, 440, 660, 0.1, 'triangle', 0.55);
        tone(ctx, 660, 980, 0.14, 'triangle', 0.55, 0.08);
        break;
      case 'stat-down':
        tone(ctx, 580, 390, 0.11, 'triangle', 0.55);
        tone(ctx, 390, 220, 0.16, 'triangle', 0.55, 0.08);
        break;
      case 'mega':
        tone(ctx, 330, 660, 0.2, 'triangle', 0.75);
        tone(ctx, 495, 990, 0.25, 'triangle', 0.7, 0.1);
        tone(ctx, 660, 1320, 0.35, 'sine', 0.75, 0.2);
        noiseBurst(ctx, 0.35, 2400, 0.55, 0.12);
        break;
      case 'faint':
        tone(ctx, 420, 95, 0.42, 'sawtooth', 0.65);
        break;
      case 'switch':
        tone(ctx, 520, 880, 0.12, 'sine', 0.5);
        noiseBurst(ctx, 0.12, 1400, 0.4, 0.04);
        break;
      case 'heal':
        tone(ctx, 587, 784, 0.12, 'sine', 0.5);
        tone(ctx, 784, 1046, 0.18, 'sine', 0.5, 0.08);
        break;
    }
  } catch {
    // Ignore audio context restriction errors
  }
}
