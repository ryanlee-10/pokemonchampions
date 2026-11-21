import { useAppStore } from '../app/store';

let sharedCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let unlockBound = false;

function bindGestureUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;

  const removeListeners = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    unlockBound = false;
  };

  const unlock = () => {
    if (!sharedCtx) return;
    if (sharedCtx.state === 'suspended') {
      sharedCtx
        .resume()
        .then(() => {
          if (sharedCtx && sharedCtx.state === 'running') {
            removeListeners();
          }
        })
        .catch(() => {});
    } else if (sharedCtx.state === 'running') {
      removeListeners();
    }
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
}

function getRunningCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      sharedCtx = new AC();
      cachedNoiseBuffer = null;
    }

    if (sharedCtx.state === 'suspended') {
      bindGestureUnlock();
      sharedCtx.resume().catch(() => {});
      return null;
    }

    if (sharedCtx.state !== 'running') {
      return null;
    }

    return sharedCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

interface Cue {
  ctx: AudioContext;
  bus: AudioNode;
  t0: number;
  vol: number;
  reducedMotion: boolean;
  track: (source: AudioScheduledSourceNode, nodes: AudioNode[]) => void;
}

function safeDisconnect(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // Ignore disconnect errors on already-released nodes
  }
}

function createCue(): Cue | null {
  try {
    const { masterVolume, sfxVolume, reducedMotion } = useAppStore.getState().settings;
    if (masterVolume <= 0 || sfxVolume <= 0) return null;

    const linearVol = Math.max(0, Math.min(1, (masterVolume / 100) * (sfxVolume / 100)));
    const vol = linearVol * (reducedMotion ? 0.19 : 0.28);
    if (vol <= 0.0005) return null;

    const ctx = getRunningCtx();
    if (!ctx) return null;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.16, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(vol, ctx.currentTime);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    let pending = 0;
    const track = (source: AudioScheduledSourceNode, nodes: AudioNode[]) => {
      pending += 1;
      source.onended = () => {
        for (const n of nodes) {
          safeDisconnect(n);
        }
        pending -= 1;
        if (pending <= 0) {
          safeDisconnect(compressor);
          safeDisconnect(masterGain);
        }
      };
    };

    return {
      ctx,
      bus: compressor,
      t0: ctx.currentTime + 0.005,
      vol,
      reducedMotion,
      track,
    };
  } catch {
    return null;
  }
}

function clampFreq(hz: number): number {
  return Math.max(20, Math.min(18000, hz));
}

function clampGain(g: number): number {
  return Math.max(0.0001, g);
}

/**
 * Act I — Deep sub-bass sweep (55Hz -> 130Hz) + filtered stadium air swell (~1.0s).
 */
export function playIgnitionRiser(): void {
  const cue = createCue();
  if (!cue) return;

  try {
    const { ctx, bus, t0, reducedMotion, track } = cue;
    const dur = 1.02;

    // 1. Primary sub-bass sweep (55Hz -> 130Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(55, t0);
    subOsc.frequency.exponentialRampToValueAtTime(130, t0 + dur);

    subGain.gain.setValueAtTime(0.0001, t0);
    subGain.gain.exponentialRampToValueAtTime(0.75, t0 + 0.14);
    subGain.gain.linearRampToValueAtTime(0.95, t0 + dur * 0.86);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    subOsc.connect(subGain);
    subGain.connect(bus);
    track(subOsc, [subOsc, subGain]);
    subOsc.start(t0);
    subOsc.stop(t0 + dur + 0.03);

    // 2. Warm upper-harmonic octave rumble (110Hz -> 260Hz) for smaller speakers
    const harmOsc = ctx.createOscillator();
    const harmFilter = ctx.createBiquadFilter();
    const harmGain = ctx.createGain();
    harmOsc.type = 'triangle';
    harmOsc.frequency.setValueAtTime(110, t0);
    harmOsc.frequency.exponentialRampToValueAtTime(260, t0 + dur);

    harmFilter.type = 'lowpass';
    harmFilter.frequency.setValueAtTime(240, t0);
    harmFilter.frequency.exponentialRampToValueAtTime(reducedMotion ? 560 : 960, t0 + dur);

    harmGain.gain.setValueAtTime(0.0001, t0);
    harmGain.gain.exponentialRampToValueAtTime(0.28, t0 + 0.22);
    harmGain.gain.linearRampToValueAtTime(0.36, t0 + dur * 0.85);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    harmOsc.connect(harmFilter);
    harmFilter.connect(harmGain);
    harmGain.connect(bus);
    track(harmOsc, [harmOsc, harmFilter, harmGain]);
    harmOsc.start(t0);
    harmOsc.stop(t0 + dur + 0.03);

    // 3. Filtered stadium air swell
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = getNoiseBuffer(ctx);
    const airFilter = ctx.createBiquadFilter();
    const airGain = ctx.createGain();

    airFilter.type = 'bandpass';
    airFilter.Q.setValueAtTime(1.5, t0);
    airFilter.frequency.setValueAtTime(220, t0);
    airFilter.frequency.exponentialRampToValueAtTime(reducedMotion ? 1350 : 2600, t0 + dur * 0.92);

    airGain.gain.setValueAtTime(0.0001, t0);
    airGain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.35);
    airGain.gain.exponentialRampToValueAtTime(reducedMotion ? 0.38 : 0.62, t0 + dur * 0.86);
    airGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(bus);
    track(airSrc, [airSrc, airFilter, airGain]);
    airSrc.start(t0);
    airSrc.stop(t0 + dur + 0.03);
  } catch {
    // Gracefully ignore audio errors
  }
}

/**
 * Act II — Sharp metallic anime cut-in whoosh + punchy transient pitched upward per index (0, 1, 2).
 */
export function playCutInSlam(index: 0 | 1 | 2): void {
  const cue = createCue();
  if (!cue) return;

  try {
    const { ctx, bus, t0, reducedMotion, track } = cue;
    const pitchScale = index === 2 ? 1.26 : index === 1 ? 1.122 : 1.0;

    // 1. Sharp metallic anime whoosh (high-Q sweeping bandpass noise)
    const whooshDur = 0.24;
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = getNoiseBuffer(ctx);
    const whooshFilter = ctx.createBiquadFilter();
    const whooshGain = ctx.createGain();

    whooshFilter.type = 'bandpass';
    whooshFilter.Q.setValueAtTime(reducedMotion ? 2.4 : 4.2, t0);
    whooshFilter.frequency.setValueAtTime(clampFreq(860 * pitchScale), t0);
    whooshFilter.frequency.exponentialRampToValueAtTime(
      clampFreq((reducedMotion ? 2400 : 4200) * pitchScale),
      t0 + 0.13
    );
    whooshFilter.frequency.exponentialRampToValueAtTime(clampFreq(1400 * pitchScale), t0 + whooshDur);

    whooshGain.gain.setValueAtTime(0.0001, t0);
    whooshGain.gain.exponentialRampToValueAtTime(reducedMotion ? 0.45 : 0.78, t0 + 0.018);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, t0 + whooshDur);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(bus);
    track(whooshSrc, [whooshSrc, whooshFilter, whooshGain]);
    whooshSrc.start(t0);
    whooshSrc.stop(t0 + whooshDur + 0.02);

    // 2. Punchy transient body slam
    const punchDur = 0.18;
    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(clampFreq(215 * pitchScale), t0);
    punchOsc.frequency.exponentialRampToValueAtTime(clampFreq(56 * pitchScale), t0 + punchDur);

    punchGain.gain.setValueAtTime(0.0001, t0);
    punchGain.gain.exponentialRampToValueAtTime(0.95, t0 + 0.006);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, t0 + punchDur);

    punchOsc.connect(punchGain);
    punchGain.connect(bus);
    track(punchOsc, [punchOsc, punchGain]);
    punchOsc.start(t0);
    punchOsc.stop(t0 + punchDur + 0.02);

    // 3. Metallic blade ring harmonic pair (pitched upward per cut-in)
    const ringFreqs: readonly [number, number] = [1180 * pitchScale, 1775 * pitchScale];
    const ringDur = 0.21;
    for (let i = 0; i < ringFreqs.length; i++) {
      const osc = ctx.createOscillator();
      const hp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(clampFreq(ringFreqs[i] * 1.04), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(ringFreqs[i]), t0 + ringDur);

      hp.type = 'highpass';
      hp.frequency.setValueAtTime(750, t0);

      const peak = (i === 0 ? 0.22 : 0.18) * (reducedMotion ? 0.65 : 1);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(clampGain(peak), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ringDur);

      osc.connect(hp);
      hp.connect(g);
      g.connect(bus);
      track(osc, [osc, hp, g]);
      osc.start(t0);
      osc.stop(t0 + ringDur + 0.02);
    }
  } catch {
    // Gracefully ignore audio errors
  }
}

/**
 * Act III — Massive synth power-chord impact + sub-bass boom + crystalline high shimmer.
 */
export function playCrestDrop(): void {
  const cue = createCue();
  if (!cue) return;

  try {
    const { ctx, bus, t0, reducedMotion, track } = cue;

    // 1. Sub-bass boom (118Hz -> 42Hz -> 36.7Hz D1)
    const boomDur = 1.25;
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(118, t0);
    boomOsc.frequency.exponentialRampToValueAtTime(42, t0 + 0.28);
    boomOsc.frequency.exponentialRampToValueAtTime(36.7, t0 + boomDur);

    boomGain.gain.setValueAtTime(0.0001, t0);
    boomGain.gain.exponentialRampToValueAtTime(1.0, t0 + 0.012);
    boomGain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.45);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, t0 + boomDur);

    boomOsc.connect(boomGain);
    boomGain.connect(bus);
    track(boomOsc, [boomOsc, boomGain]);
    boomOsc.start(t0);
    boomOsc.stop(t0 + boomDur + 0.03);

    // 2. Impact transient burst
    const hitDur = 0.3;
    const hitSrc = ctx.createBufferSource();
    hitSrc.buffer = getNoiseBuffer(ctx);
    const hitFilter = ctx.createBiquadFilter();
    const hitGain = ctx.createGain();

    hitFilter.type = 'lowpass';
    hitFilter.frequency.setValueAtTime(reducedMotion ? 900 : 1800, t0);
    hitFilter.frequency.exponentialRampToValueAtTime(260, t0 + hitDur);

    hitGain.gain.setValueAtTime(0.0001, t0);
    hitGain.gain.exponentialRampToValueAtTime(reducedMotion ? 0.45 : 0.75, t0 + 0.008);
    hitGain.gain.exponentialRampToValueAtTime(0.0001, t0 + hitDur);

    hitSrc.connect(hitFilter);
    hitFilter.connect(hitGain);
    hitGain.connect(bus);
    track(hitSrc, [hitSrc, hitFilter, hitGain]);
    hitSrc.start(t0);
    hitSrc.stop(t0 + hitDur + 0.02);

    // 3. Massive synth power-chord (D2, A2, D3, A3, D4 with slight stadium detune)
    const chordVoices: readonly { hz: number; detune: number; gain: number; type: OscillatorType }[] = [
      { hz: 73.42, detune: -4, gain: 0.28, type: 'sawtooth' },
      { hz: 110.0, detune: 5, gain: 0.24, type: 'sawtooth' },
      { hz: 146.83, detune: -6, gain: 0.24, type: 'sawtooth' },
      { hz: 220.0, detune: 6, gain: 0.2, type: 'triangle' },
      { hz: 293.66, detune: 3, gain: 0.18, type: 'sawtooth' },
    ];
    const chordDur = 1.35;

    for (const v of chordVoices) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = reducedMotion ? 'triangle' : v.type;
      osc.frequency.setValueAtTime(clampFreq(v.hz), t0);
      osc.detune.setValueAtTime(v.detune, t0);

      lp.type = 'lowpass';
      lp.Q.setValueAtTime(1.4, t0);
      lp.frequency.setValueAtTime(340, t0);
      lp.frequency.exponentialRampToValueAtTime(reducedMotion ? 1600 : 3400, t0 + 0.065);
      lp.frequency.exponentialRampToValueAtTime(760, t0 + chordDur);

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(clampGain(v.gain), t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(clampGain(v.gain * 0.55), t0 + 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + chordDur);

      osc.connect(lp);
      lp.connect(g);
      g.connect(bus);
      track(osc, [osc, lp, g]);
      osc.start(t0);
      osc.stop(t0 + chordDur + 0.03);
    }

    // 4. Crystalline high shimmer (staggered D5 / A5 / D6 / F#6 sparkle)
    const shimmerNotes: readonly { hz: number; delay: number; peak: number }[] = [
      { hz: 587.33, delay: 0.03, peak: 0.14 },
      { hz: 880.0, delay: 0.075, peak: 0.12 },
      { hz: 1174.66, delay: 0.12, peak: 0.11 },
      { hz: 1479.98, delay: 0.17, peak: 0.085 },
    ];

    for (const note of shimmerNotes) {
      const start = t0 + note.delay;
      const dur = 1.15;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(clampFreq(note.hz), start);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(note.hz * 1.004), start + dur);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(clampGain(note.peak), start + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(g);
      g.connect(bus);
      track(osc, [osc, g]);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    }
  } catch {
    // Gracefully ignore audio errors
  }
}

/**
 * Act IV -> Menu — Crisp stadium gate unlock + rising harmonic enter chime.
 */
export function playShutterEnter(): void {
  const cue = createCue();
  if (!cue) return;

  try {
    const { ctx, bus, t0, reducedMotion, track } = cue;

    // 1. Crisp mechanical stadium gate unlock latch
    const latchDur = 0.055;
    const latchSrc = ctx.createBufferSource();
    latchSrc.buffer = getNoiseBuffer(ctx);
    const latchFilter = ctx.createBiquadFilter();
    const latchGain = ctx.createGain();

    latchFilter.type = 'bandpass';
    latchFilter.Q.setValueAtTime(2.6, t0);
    latchFilter.frequency.setValueAtTime(2300, t0);

    latchGain.gain.setValueAtTime(0.0001, t0);
    latchGain.gain.exponentialRampToValueAtTime(0.55, t0 + 0.004);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, t0 + latchDur);

    latchSrc.connect(latchFilter);
    latchFilter.connect(latchGain);
    latchGain.connect(bus);
    track(latchSrc, [latchSrc, latchFilter, latchGain]);
    latchSrc.start(t0);
    latchSrc.stop(t0 + latchDur + 0.02);

    const tickOsc = ctx.createOscillator();
    const tickGain = ctx.createGain();
    tickOsc.type = 'triangle';
    tickOsc.frequency.setValueAtTime(920, t0);
    tickOsc.frequency.exponentialRampToValueAtTime(440, t0 + 0.045);

    tickGain.gain.setValueAtTime(0.0001, t0);
    tickGain.gain.exponentialRampToValueAtTime(0.32, t0 + 0.004);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048);

    tickOsc.connect(tickGain);
    tickGain.connect(bus);
    track(tickOsc, [tickOsc, tickGain]);
    tickOsc.start(t0);
    tickOsc.stop(t0 + 0.06);

    // 2. Smooth shutter slide air release
    const slideStart = t0 + 0.025;
    const slideDur = 0.28;
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = getNoiseBuffer(ctx);
    const slideFilter = ctx.createBiquadFilter();
    const slideGain = ctx.createGain();

    slideFilter.type = 'bandpass';
    slideFilter.Q.setValueAtTime(1.4, slideStart);
    slideFilter.frequency.setValueAtTime(620, slideStart);
    slideFilter.frequency.exponentialRampToValueAtTime(
      reducedMotion ? 1300 : 2100,
      slideStart + 0.12
    );
    slideFilter.frequency.exponentialRampToValueAtTime(480, slideStart + slideDur);

    slideGain.gain.setValueAtTime(0.0001, slideStart);
    slideGain.gain.exponentialRampToValueAtTime(0.32, slideStart + 0.045);
    slideGain.gain.exponentialRampToValueAtTime(0.0001, slideStart + slideDur);

    slideSrc.connect(slideFilter);
    slideFilter.connect(slideGain);
    slideGain.connect(bus);
    track(slideSrc, [slideSrc, slideFilter, slideGain]);
    slideSrc.start(slideStart);
    slideSrc.stop(slideStart + slideDur + 0.02);

    // 3. Rising harmonic enter chime (D5 -> A5 -> D6 + warm D4 support)
    const chimeNotes: readonly { hz: number; delay: number; dur: number; peak: number; type: OscillatorType }[] = [
      { hz: 587.33, delay: 0.045, dur: 0.42, peak: 0.22, type: 'triangle' },
      { hz: 880.0, delay: 0.12, dur: 0.48, peak: 0.22, type: 'triangle' },
      { hz: 1174.66, delay: 0.2, dur: 0.65, peak: 0.24, type: 'sine' },
      { hz: 293.66, delay: 0.2, dur: 0.58, peak: 0.22, type: 'sine' },
    ];

    for (const note of chimeNotes) {
      const start = t0 + note.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = note.type;
      osc.frequency.setValueAtTime(clampFreq(note.hz), start);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(clampGain(note.peak), start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      osc.connect(g);
      g.connect(bus);
      track(osc, [osc, g]);
      osc.start(start);
      osc.stop(start + note.dur + 0.03);
    }
  } catch {
    // Gracefully ignore audio errors
  }
}
