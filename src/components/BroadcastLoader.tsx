import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useAppStore } from '../app/store';
import { GLIDE_EASE, INSTANT_TRANSITION, PHASE_WIPE } from '../motion/presets';
import '../styles/loaders.css';

export interface BroadcastLoaderProps {
  variant?: 'fullscreen' | 'inline' | 'banner';
  label: string;
  sublabel?: string;
  accentColor?: string;
  className?: string;
}

const ApertureEmblem: React.FC<{ small?: boolean }> = ({ small = false }) => (
  <div className={`bl-emblem ${small ? 'bl-emblem-sm' : ''}`} aria-hidden="true">
    <svg className="bl-emblem-svg" viewBox="0 0 100 100" fill="none">
      {/* Outer calibration tick ring */}
      <circle
        className="bl-ring-cw"
        cx="50"
        cy="50"
        r="44"
        stroke="currentColor"
        strokeOpacity="0.24"
        strokeWidth="2"
        strokeDasharray="6 6"
      />
      <circle
        className="bl-ring-cw"
        cx="50"
        cy="50"
        r="44"
        stroke="var(--bl-accent)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="42 234"
      />

      {/* Counter-rotating Poké-aperture inner arcs */}
      <g className="bl-ring-ccw">
        <path
          d="M 22 50 A 28 28 0 0 1 78 50"
          stroke="var(--bl-accent)"
          strokeOpacity="0.92"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M 78 50 A 28 28 0 0 1 22 50"
          stroke="#14171f"
          strokeOpacity="0.32"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="24 14 24"
        />
      </g>

      {/* Crisp split horizon lines */}
      <line x1="16" y1="50" x2="36" y2="50" stroke="#14171f" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="64" y1="50" x2="84" y2="50" stroke="#14171f" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />

      {/* Center aperture core */}
      <circle
        className="bl-core-reticle"
        cx="50"
        cy="50"
        r="9"
        fill="var(--surface-1, #ffffff)"
        stroke="var(--bl-accent)"
        strokeWidth="2.5"
      />
      <circle
        className="bl-core-reticle"
        cx="50"
        cy="50"
        r="3.5"
        fill="#14171f"
      />
    </svg>
  </div>
);

export const BroadcastLoader: React.FC<BroadcastLoaderProps> = ({
  variant = 'fullscreen',
  label,
  sublabel,
  accentColor,
  className = '',
}) => {
  const style = accentColor
    ? ({ '--bl-accent': accentColor } as React.CSSProperties)
    : undefined;

  if (variant === 'fullscreen') {
    return (
      <div
        className={`bl-root bl-fullscreen ${className}`}
        style={style}
        role="status"
        aria-live="polite"
        aria-label={label}
      >
        <div className="bl-stage-frame">
          <ApertureEmblem />
          <div className="bl-meta">
            <span className="bl-label">{label}</span>
            {sublabel && <span className="bl-sublabel">{sublabel}</span>}
            <div className="bl-sweep-track" aria-hidden="true">
              <div className="bl-sweep-bar" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bl-root bl-${variant} ${className}`}
      style={style}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <ApertureEmblem small />
      <div className="bl-meta">
        <span className="bl-label">{label}</span>
        {sublabel && <span className="bl-sublabel">{sublabel}</span>}
      </div>
      <span className="bl-signal-bars" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
    </div>
  );
};

export interface BroadcastPhaseWipeProps {
  phaseKey: string;
  children: React.ReactNode;
  className?: string;
}

export const BroadcastPhaseWipe: React.FC<BroadcastPhaseWipeProps> = ({
  phaseKey,
  children,
  className = '',
}) => {
  const osReduced = useReducedMotion();
  const storeReduced = useAppStore((s) => s.settings.reducedMotion);
  const reduced = Boolean(osReduced || storeReduced);

  return (
    <motion.div
      key={phaseKey}
      className={`bl-phase-stage ${className}`}
      variants={reduced ? undefined : PHASE_WIPE}
      initial={reduced ? { opacity: 0 } : 'hidden'}
      animate={reduced ? { opacity: 1 } : 'show'}
      exit={reduced ? { opacity: 0 } : 'exit'}
      transition={reduced ? INSTANT_TRANSITION : undefined}
    >
      {!reduced && (
        <motion.div
          className="bl-wipe-line"
          aria-hidden="true"
          initial={{ scaleX: 0, opacity: 0.95, transformOrigin: '0% 50%' }}
          animate={{ scaleX: 1, opacity: 0 }}
          transition={{ duration: 0.36, ease: GLIDE_EASE }}
        />
      )}
      {children}
    </motion.div>
  );
};
