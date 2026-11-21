import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ZenithLogo } from './ZenithLogo';
import './LaunchSplash.css';

export interface LaunchSplashProps {
  reducedMotion?: boolean;
  onComplete: () => void;
}

interface BootStage {
  threshold: number;
  code: string;
  label: string;
}

interface PrismSpark {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  color: string;
}

const BOOT_STAGES: readonly BootStage[] = [
  { threshold: 0, code: 'SYS.01', label: 'INITIALIZING STADIUM CORE' },
  { threshold: 28, code: 'REG.MC', label: 'SYNCING REG M-C ROSTER' },
  { threshold: 62, code: 'ENG.66', label: 'CALIBRATING 66-SP ENGINE' },
  { threshold: 92, code: 'LIVE.OK', label: 'ARENA ONLINE' },
];

const TOTAL_SEGMENTS = 24;
const PROGRESS_SEGMENTS: readonly number[] = Array.from({ length: TOTAL_SEGMENTS }, (_, i) => i);

const SPARK_COLORS = ['#67e8f9', '#a78bfa', '#38bdf8', '#ff4d8d', '#e0f2fe'] as const;

/** Deterministic precomputed prism sparks (zero Math.random() calls in render). */
const PRISM_SPARKS: readonly PrismSpark[] = Array.from({ length: 24 }, (_, i) => {
  const leftPct = 4 + ((i * 37 + 11) % 92);
  const sizePx = 3 + (i % 4);
  const durationSec = 1.65 + ((i * 29) % 14) * 0.11;
  const delaySec = ((i * 19) % 18) * 0.085;
  const driftPx = (((i * 23) % 11) - 5) * 9;
  const color = SPARK_COLORS[i % SPARK_COLORS.length];
  return { id: i, leftPct, sizePx, durationSec, delaySec, driftPx, color };
});

/** Precomputed calibrated orbital telemetry ticks around the 300x300 emblem SVG. */
const ORBIT_TICKS: readonly { id: number; x1: number; y1: number; x2: number; y2: number; major: boolean }[] =
  Array.from({ length: 36 }, (_, i) => {
    const angle = (i * 10 * Math.PI) / 180;
    const major = i % 3 === 0;
    const rInner = major ? 131 : 135;
    const rOuter = 142;
    const cx = 150;
    const cy = 150;
    return {
      id: i,
      x1: Number((cx + Math.cos(angle) * rInner).toFixed(2)),
      y1: Number((cy + Math.sin(angle) * rInner).toFixed(2)),
      x2: Number((cx + Math.cos(angle) * rOuter).toFixed(2)),
      y2: Number((cy + Math.sin(angle) * rOuter).toFixed(2)),
      major,
    };
  });

const NORMAL_TOTAL_MS = 1850;
const NORMAL_CHARGE_MS = 1540;
const REDUCED_TOTAL_MS = 450;
const REDUCED_CHARGE_MS = 320;

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_SHUTTER: [number, number, number, number] = [0.76, 0, 0.24, 1];

function getActiveStage(pct: number): BootStage {
  let active = BOOT_STAGES[0];
  for (const stage of BOOT_STAGES) {
    if (pct >= stage.threshold) active = stage;
  }
  return active;
}

/**
 * AAA esports-grade app launch loading screen.
 * Auto-plays on boot (~1.85s normal / ~0.45s reduced motion), supports Skip via click/Space/Enter,
 * and parts with a split-shutter + luminous iris-out reveal over the already-mounted Main Menu.
 */
export const LaunchSplash: React.FC<LaunchSplashProps> = ({ reducedMotion = false, onComplete }) => {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);
  const finishedRef = useRef(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setProgress(100);
    setExiting(true);
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    const totalMs = reducedMotion ? REDUCED_TOTAL_MS : NORMAL_TOTAL_MS;
    const chargeMs = reducedMotion ? REDUCED_CHARGE_MS : NORMAL_CHARGE_MS;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = now - start;
      const rawT = Math.min(1, elapsed / chargeMs);
      // Fast kinetic surge -> sharp telemetry cadence -> smooth lock-in at 100%
      const eased = 1 - Math.pow(1 - rawT, 2.35);
      const nextPct = Math.min(100, Math.round(eased * 100));
      setProgress((prev) => (prev === nextPct ? prev : nextPct));

      if (elapsed >= totalMs) {
        finish();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    // Safety fallback so background-tab rAF throttling can never stall launch
    const fallbackTimer = window.setTimeout(finish, totalMs + 120);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fallbackTimer);
    };
  }, [finish, reducedMotion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finish]);

  const stage = getActiveStage(progress);
  const isOnline = progress >= 92;
  const litSegments = Math.round((progress / 100) * TOTAL_SEGMENTS);
  const exitDuration = reducedMotion ? 0.18 : 0.44;

  return (
    <motion.div
      className={`ls-root ${exiting ? 'is-exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={`Loading Pokémon Zenith: ${progress}% — ${stage.label}`}
      onClick={finish}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0.999, transition: { duration: exitDuration } }}
    >
      {/* Top & Bottom Obsidian Stadium Blast Shutters */}
      <motion.div
        className="ls-shutter ls-shutter-top"
        aria-hidden="true"
        initial={{ y: '0%', opacity: 1 }}
        animate={{ y: '0%', opacity: 1 }}
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0.18, ease: 'easeOut' } }
            : { y: '-105%', transition: { duration: 0.44, ease: EASE_SHUTTER } }
        }
      />
      <motion.div
        className="ls-shutter ls-shutter-bottom"
        aria-hidden="true"
        initial={{ y: '0%', opacity: 1 }}
        animate={{ y: '0%', opacity: 1 }}
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0.18, ease: 'easeOut' } }
            : { y: '105%', transition: { duration: 0.44, ease: EASE_SHUTTER } }
        }
      />

      {/* Luminous Split Seam & Iris-Out Flash on Exit */}
      {!reducedMotion && (
        <>
          <motion.div
            className="ls-seam-flash"
            aria-hidden="true"
            initial={{ opacity: 0, scaleX: 0.15 }}
            animate={{ opacity: isOnline ? 0.45 : 0, scaleX: isOnline ? 0.85 : 0.15 }}
            exit={{
              opacity: [0.35, 1, 0],
              scaleX: [0.65, 1.18, 1.35],
              transition: { duration: 0.36, ease: EASE_OUT_EXPO },
            }}
          />
          <motion.div
            className="ls-iris-flash"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.35 }}
            animate={{ opacity: 0, scale: 0.45 }}
            exit={{
              opacity: [0, 0.82, 0],
              scale: [0.45, 2.3, 3.15],
              transition: { duration: 0.42, ease: EASE_OUT_EXPO },
            }}
          />
        </>
      )}

      {/* Main Kinetic Stage */}
      <motion.div
        className="ls-stage"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: reducedMotion ? 0.12 : 0.28, ease: EASE_OUT_EXPO } }}
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0.15, ease: 'easeOut' } }
            : { opacity: 0, scale: 1.09, transition: { duration: 0.25, ease: EASE_OUT_EXPO } }
        }
      >
        {/* Diagonal Kinetic Plasma Beams */}
        <div className="ls-beams" aria-hidden="true">
          <div className="ls-beam ls-beam-1" />
          <div className="ls-beam ls-beam-2" />
          <div className="ls-beam ls-beam-3" />
          <div className="ls-beam ls-beam-4" />
        </div>

        {/* Perspective Arena Grid Floor + Horizon Beam */}
        <div className="ls-horizon-glow" aria-hidden="true" />
        <div className="ls-grid-wrap" aria-hidden="true">
          <div className="ls-grid-plane" />
        </div>

        {/* Deterministic Rising Prism Sparks */}
        {!reducedMotion && (
          <div className="ls-sparks" aria-hidden="true">
            {PRISM_SPARKS.map((spark) => (
              <span
                key={spark.id}
                className="ls-spark"
                style={
                  {
                    left: `${spark.leftPct}%`,
                    width: `${spark.sizePx}px`,
                    height: `${spark.sizePx}px`,
                    '--spark-color': spark.color,
                    '--spark-dur': `${spark.durationSec}s`,
                    '--spark-delay': `${spark.delaySec}s`,
                    '--spark-drift': `${spark.driftPx}px`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/* Broadcast HUD Corners + Skip Control */}
        <div className="ls-hud">
          <div className="ls-corner ls-corner-tl">
            <span className="ls-beacon" aria-hidden="true" />
            <span>ZENITH // OS 2.4</span>
          </div>
          <div className="ls-corner ls-corner-tr">
            <span>REGULATION SET M-C · 66-SP</span>
          </div>
          <div className="ls-corner ls-corner-bl">
            <span>STADIUM LINK · 60HZ SYNC</span>
          </div>
          <div className="ls-corner ls-corner-br">
            <button
              type="button"
              className="ls-skip-btn"
              onClick={(e) => {
                e.stopPropagation();
                finish();
              }}
            >
              <span>Skip</span>
              <span className="ls-skip-key">SPACE</span>
              <span aria-hidden="true">›</span>
            </button>
          </div>
        </div>

        {/* Centerpiece Emblem, Chrome Title & Telemetry HUD */}
        <div className="ls-center">
          <motion.div
            className="ls-emblem-wrap"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.78 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reducedMotion ? 0.12 : 0.45, ease: EASE_OUT_EXPO }}
          >
            <div className={`ls-core-aura ${isOnline ? 'is-online' : ''}`} aria-hidden="true" />
            <div className="ls-prism-diamond" aria-hidden="true" />

            {/* Dual Counter-Rotating Orbital Telemetry Rings */}
            <svg className="ls-orbit-svg" viewBox="0 0 300 300" aria-hidden="true">
              <defs>
                <linearGradient id="ls-ring-cyan" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#67e8f9" />
                  <stop offset="50%" stopColor="#7c6cff" />
                  <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.2" />
                </linearGradient>
                <linearGradient id="ls-ring-hot" x1="1" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ff4d8d" />
                  <stop offset="55%" stopColor="#a78bfa" />
                  <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.18" />
                </linearGradient>
              </defs>

              {/* Outer clockwise telemetry ring */}
              <g className="ls-orbit-outer">
                <circle
                  cx="150"
                  cy="150"
                  r="142"
                  fill="none"
                  stroke="rgba(103, 232, 249, 0.18)"
                  strokeWidth="1"
                />
                <circle
                  cx="150"
                  cy="150"
                  r="138"
                  fill="none"
                  stroke="url(#ls-ring-cyan)"
                  strokeWidth="2.5"
                  strokeDasharray="68 24 18 24 92 32"
                  strokeLinecap="round"
                />
                {ORBIT_TICKS.map((tick) => (
                  <line
                    key={tick.id}
                    x1={tick.x1}
                    y1={tick.y1}
                    x2={tick.x2}
                    y2={tick.y2}
                    stroke={tick.major ? 'rgba(103, 232, 249, 0.8)' : 'rgba(148, 163, 184, 0.32)'}
                    strokeWidth={tick.major ? 1.8 : 1}
                  />
                ))}
                {/* Cardinal lock-on nodes */}
                <circle cx="150" cy="8" r="3.5" fill="#67e8f9" />
                <circle cx="292" cy="150" r="3" fill="#a78bfa" />
                <circle cx="150" cy="292" r="3.5" fill="#67e8f9" />
                <circle cx="8" cy="150" r="3" fill="#ff4d8d" />
              </g>

              {/* Inner counter-clockwise orbital ring */}
              <g className="ls-orbit-inner">
                <circle
                  cx="150"
                  cy="150"
                  r="112"
                  fill="none"
                  stroke="rgba(124, 108, 255, 0.2)"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                <circle
                  cx="150"
                  cy="150"
                  r="106"
                  fill="none"
                  stroke="url(#ls-ring-hot)"
                  strokeWidth="3"
                  strokeDasharray="54 38 26 42 74 36"
                  strokeLinecap="round"
                />
                <circle cx="150" cy="44" r="3.2" fill="#ffffff" />
                <circle cx="150" cy="256" r="3.2" fill="#ff4d8d" />
              </g>
            </svg>

            <motion.div
              className="ls-logo-shell"
              initial={reducedMotion ? { opacity: 1 } : { scale: 0.72, opacity: 0 }}
              animate={{ scale: isOnline ? 1.04 : 1, opacity: 1 }}
              transition={{ duration: reducedMotion ? 0.12 : 0.42, ease: EASE_OUT_EXPO }}
            >
              <ZenithLogo size={172} showText={false} className="ls-logo-svg" />
            </motion.div>
          </motion.div>

          {/* Metallic / Chrome Title Reveal */}
          <motion.div
            className="ls-title-block"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.12 : 0.38, delay: reducedMotion ? 0 : 0.1, ease: EASE_OUT_EXPO }}
          >
            <div className="ls-kicker">
              <span className="ls-kicker-line" aria-hidden="true" />
              <span>CHAMPIONS STADIUM · REGULATION SET M-C</span>
              <span className="ls-kicker-line right" aria-hidden="true" />
            </div>
            <div className="ls-title-wrap">
              <h1 className="ls-title">POKÉMON ZENITH</h1>
              {!reducedMotion && <div className="ls-title-sheen" aria-hidden="true" />}
            </div>
          </motion.div>

          {/* Live Boot Telemetry Readout + Segmented Neon Progress Bar */}
          <motion.div
            className="ls-telemetry"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.12 : 0.36, delay: reducedMotion ? 0 : 0.18, ease: EASE_OUT_EXPO }}
          >
            <div className="ls-telemetry-head">
              <div className="ls-status-group">
                <span className={`ls-stage-code ${isOnline ? 'is-online' : ''}`}>{stage.code}</span>
                <span className={`ls-status-label ${isOnline ? 'is-online' : ''}`}>{stage.label}</span>
              </div>
              <span className="ls-percent">{String(progress).padStart(2, '0')}%</span>
            </div>

            <div className="ls-bar-track" aria-hidden="true">
              {PROGRESS_SEGMENTS.map((idx) => {
                const isLit = idx < litSegments;
                const isTip = isLit && idx === litSegments - 1 && !isOnline;
                const cls = isOnline
                  ? 'ls-bar-seg online'
                  : isTip
                    ? 'ls-bar-seg lit tip'
                    : isLit
                      ? 'ls-bar-seg lit'
                      : 'ls-bar-seg';
                return <span key={idx} className={cls} />;
              })}
            </div>

            <div className="ls-telemetry-foot">
              <span>LV.50 STANDARDIZED · ITEM CLAUSE</span>
              <span>{isOnline ? 'READY FOR DEPLOYMENT' : 'MEGA MATRIX · SYNCING'}</span>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </motion.div>
  );
};
