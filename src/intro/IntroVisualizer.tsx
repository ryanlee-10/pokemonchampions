import React, { useEffect, useRef } from 'react';
import { audioManager } from '../audio/audioManager';

export interface IntroVisualizerProps {
  size?: number;
  energy?: number;
  pulse?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

const BAR_COUNT = 64;
const HALF_BARS = BAR_COUNT / 2;

interface BarGeometry {
  cos: number;
  sin: number;
  bandIndex: number;
  bassWeight: number;
  midWeight: number;
  strokeColor: string;
  glowColor: string;
  innerColor: string;
  tipColor: string;
}

/** Precomputed 64-bar symmetric radial geometry (zero allocations or Math.random() in render). */
const BAR_GEOMETRY: readonly BarGeometry[] = Array.from({ length: BAR_COUNT }, (_, i) => {
  const angle = (i / BAR_COUNT) * Math.PI * 2 - Math.PI / 2;
  const bandIndex = i < HALF_BARS ? i : BAR_COUNT - 1 - i;
  const norm = bandIndex / (HALF_BARS - 1);
  // Symmetric Champions palette: electric cyan (190) -> cobalt (215) -> neon violet (260) -> plasma magenta (325)
  const hue = Math.round(190 + norm * 135);
  return {
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    bandIndex,
    bassWeight: Math.exp(-bandIndex / 8.5),
    midWeight: Math.exp(-Math.pow((bandIndex - 14) / 7.5, 2)),
    strokeColor: `hsl(${hue} 96% 68%)`,
    glowColor: `hsl(${hue} 96% 58%)`,
    innerColor: `hsla(${hue}, 95%, 72%, 0.36)`,
    tipColor: `hsl(${hue} 100% 86%)`,
  };
});

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function drawStaticRing(ctx: CanvasRenderingContext2D, size: number, energy: number) {
  const cx = size / 2;
  const cy = size / 2;
  const baseR = size * 0.305;
  const maxLen = size * 0.125;
  const barWidth = Math.max(2.2, size * 0.0068);
  const level = clamp01(energy);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle orbital hairline ring
  ctx.beginPath();
  ctx.arc(0, 0, baseR - size * 0.016, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineWidth = barWidth;

  for (let i = 0; i < BAR_COUNT; i++) {
    const g = BAR_GEOMETRY[i];
    const contour = 0.55 + 0.45 * Math.cos((g.bandIndex / (HALF_BARS - 1)) * Math.PI);
    const amp = 0.08 + contour * (0.14 + level * 0.14);
    const len = size * 0.012 + amp * maxLen;

    ctx.strokeStyle = g.strokeColor;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.moveTo(g.cos * baseR, g.sin * baseR);
    ctx.lineTo(g.cos * (baseR + len), g.sin * (baseR + len));
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * High-DPI 64-bar radial audio & stadium-energy visualizer ring.
 * Reads `audioManager.getBands(32)` mirrored symmetrically, with a deterministic
 * synthetic stadium beat fallback when audio is silent.
 */
export const IntroVisualizer: React.FC<IntroVisualizerProps> = ({
  size = 520,
  energy = 0.6,
  pulse = false,
  reducedMotion = false,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const energyRef = useRef(clamp01(energy));
  const prevPulseRef = useRef(false);
  const pulseBoostRef = useRef(0);
  const shockwaveRef = useRef(0);

  useEffect(() => {
    energyRef.current = clamp01(energy);
  }, [energy]);

  useEffect(() => {
    if (pulse && !prevPulseRef.current) {
      pulseBoostRef.current = 1;
      shockwaveRef.current = 0.01;
    }
    prevPulseRef.current = pulse;
  }, [pulse]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (reducedMotion) {
      drawStaticRing(ctx, size, energyRef.current);
      return;
    }

    const smooth = new Float32Array(BAR_COUNT);
    const peaks = new Float32Array(BAR_COUNT);
    const cx = size / 2;
    const cy = size / 2;
    const baseR = size * 0.305;
    const maxLen = size * 0.125;
    const minLen = size * 0.01;
    const barWidth = Math.max(2.2, size * 0.0068);
    const innerRingR = baseR - size * 0.017;
    const shockMaxR = size * 0.475;

    let rafId = 0;
    let lastNow = performance.now();
    let elapsed = 0;

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      elapsed += dt;

      // Decay pulse boost & shockwave smoothly independent of refresh rate
      if (pulseBoostRef.current > 0.001) {
        pulseBoostRef.current *= Math.exp(-dt * 3.5);
      } else {
        pulseBoostRef.current = 0;
      }

      if (shockwaveRef.current > 0) {
        shockwaveRef.current += dt * 1.85;
        if (shockwaveRef.current >= 1) shockwaveRef.current = 0;
      }

      const currentEnergy = energyRef.current;
      const boost = pulseBoostRef.current;
      const bands = audioManager.getBands(HALF_BARS);

      let maxBand = 0;
      for (let k = 0; k < bands.length; k++) {
        if (bands[k] > maxBand) maxBand = bands[k];
      }
      const isSilent = maxBand < 0.008;

      // 128 BPM deterministic stadium pulse cadence for silent fallback
      const beatPos = (elapsed * 128) / 60;
      const beatFrac = beatPos - Math.floor(beatPos);
      const offBeatFrac = (beatPos + 0.5) - Math.floor(beatPos + 0.5);
      const kick = Math.pow(Math.max(0, 1 - beatFrac * 2.35), 2.1);
      const offBeat = Math.pow(Math.max(0, 1 - offBeatFrac * 3.1), 2) * 0.42;

      const attackRate = 1 - Math.exp(-dt * 24);
      const releaseRate = 1 - Math.exp(-dt * 10);
      const peakGravity = dt * 0.52;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(cx, cy);

      // Subtle inner telemetry orbit & rotating dashed accent arc
      ctx.beginPath();
      ctx.arc(0, 0, innerRingR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.18 + boost * 0.34).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.save();
      ctx.rotate(elapsed * 0.28);
      ctx.setLineDash([size * 0.08, size * 0.05, size * 0.025, size * 0.05]);
      ctx.beginPath();
      ctx.arc(0, 0, innerRingR - size * 0.012, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(167, 139, 250, ${(0.22 + boost * 0.3).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // Expanding pulse shockwave ring
      if (shockwaveRef.current > 0) {
        const p = shockwaveRef.current;
        const eased = 1 - Math.pow(1 - p, 2.4);
        const r = baseR + (shockMaxR - baseR) * eased;
        const alpha = (1 - p) * 0.72;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(103, 232, 249, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, (1 - p) * 4.5);
        ctx.shadowColor = 'rgba(103, 232, 249, 0.85)';
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.lineCap = 'round';

      for (let i = 0; i < BAR_COUNT; i++) {
        const g = BAR_GEOMETRY[i];
        const bi = g.bandIndex;

        // Sleek harmonic stadium wave + beat envelope
        const wave =
          0.5 +
          0.3 * Math.sin(elapsed * 2.9 + bi * 0.38) +
          0.2 * Math.cos(elapsed * 4.4 - bi * 0.25);
        const synthBase =
          0.11 +
          wave * 0.24 +
          kick * (0.46 * g.bassWeight + 0.2 * g.midWeight) +
          offBeat * (0.16 + 0.22 * g.midWeight);
        const synthVal = synthBase * (0.28 + currentEnergy * 0.72);

        const audioVal = bands[bi] * (0.55 + currentEnergy * 0.65);
        const pulseFlare = boost * (0.42 + 0.38 * g.bassWeight + 0.2 * Math.cos(bi * 0.35));
        const target = Math.min(1.15, (isSilent ? synthVal : Math.max(synthVal * 0.42, audioVal)) + pulseFlare);

        const lerpRate = target > smooth[i] ? attackRate : releaseRate;
        smooth[i] += (target - smooth[i]) * lerpRate;

        if (smooth[i] > peaks[i]) {
          peaks[i] = smooth[i];
        } else {
          peaks[i] = Math.max(smooth[i], peaks[i] - peakGravity);
        }

        const amp = smooth[i];
        const len = minLen + amp * maxLen;
        const innerLen = size * 0.006 + amp * size * 0.022;

        // Subtle inward mirror tick
        ctx.strokeStyle = g.innerColor;
        ctx.lineWidth = Math.max(1.5, barWidth * 0.56);
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.moveTo(g.cos * (baseR - innerLen), g.sin * (baseR - innerLen));
        ctx.lineTo(g.cos * (baseR - 2), g.sin * (baseR - 2));
        ctx.stroke();

        // Main luminous radial bar
        ctx.strokeStyle = g.strokeColor;
        ctx.lineWidth = barWidth;
        ctx.shadowColor = g.glowColor;
        ctx.shadowBlur = 6 + amp * 10 + boost * 8;
        ctx.beginPath();
        ctx.moveTo(g.cos * baseR, g.sin * baseR);
        ctx.lineTo(g.cos * (baseR + len), g.sin * (baseR + len));
        ctx.stroke();

        // Crisp peak-hold sparkle dot
        const peakR = baseR + minLen + peaks[i] * maxLen + barWidth * 1.15;
        ctx.fillStyle = g.tipColor;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(g.cos * peakR, g.sin * peakR, Math.max(1.1, barWidth * 0.36), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [size, reducedMotion]);

  // Keep reducedMotion static ring synced when energy updates
  useEffect(() => {
    if (!reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticRing(ctx, size, energy);
  }, [energy, reducedMotion, size]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        maxWidth: '100%',
        aspectRatio: '1 / 1',
        display: 'block',
        pointerEvents: 'none',
      }}
    />
  );
};
