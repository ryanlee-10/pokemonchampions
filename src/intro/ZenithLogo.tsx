import React, { useId } from 'react';
import { motion } from 'motion/react';

export interface ZenithLogoProps {
  size?: number;
  /** Animate the outline being traced (intro). */
  trace?: boolean;
  traceDuration?: number;
  showText?: boolean;
  /** Renders an animated diagonal metallic light sheen sweep clipped to the emblem circle. */
  sheen?: boolean;
  /** Enhances the neon cyan-violet outer glow and core radiance during Act III/IV impact drop. */
  impactGlow?: boolean;
  className?: string;
}

const EASE_SHEEN: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Stylized Pokéball with "Pokémon Zenith" across the belt. */
export const ZenithLogo: React.FC<ZenithLogoProps> = ({
  size = 320,
  trace = false,
  traceDuration = 3,
  showText = true,
  sheen = false,
  impactGlow = false,
  className,
}) => {
  const rawId = useId();
  const uid = `zl-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const topGradId = `${uid}-top`;
  const botGradId = `${uid}-bot`;
  const lineGradId = `${uid}-line`;
  const coreGradId = `${uid}-core`;
  const auraGradId = `${uid}-aura`;
  const sheenGradId = `${uid}-sheen`;
  const clipTopId = `${uid}-clip-top`;
  const clipBotId = `${uid}-clip-bot`;
  const clipCircleId = `${uid}-clip-circle`;

  const stroke = trace
    ? {
        initial: { pathLength: 0, opacity: 0.4 },
        animate: { pathLength: 1, opacity: 1 },
        transition: { duration: traceDuration, ease: 'easeInOut' as const },
      }
    : {};

  const strokeFilter = impactGlow
    ? 'drop-shadow(0 0 12px rgba(103, 232, 249, 0.95)) drop-shadow(0 0 26px rgba(167, 139, 250, 0.85))'
    : 'drop-shadow(0 0 10px rgba(167, 139, 250, 0.8))';

  return (
    <svg
      viewBox="0 0 400 400"
      width={size}
      height={size}
      className={className}
      aria-label="Pokémon Zenith"
    >
      <defs>
        <linearGradient id={topGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff4d6d" />
          <stop offset="0.52" stopColor="#e11d74" />
          <stop offset="1" stopColor="#9d179e" />
        </linearGradient>
        <linearGradient id={botGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#e2e8f0" />
          <stop offset="1" stopColor="#a5b4fc" />
        </linearGradient>
        <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#67e8f9" />
          <stop offset="0.5" stopColor="#818cf8" />
          <stop offset="1" stopColor="#c084fc" />
        </linearGradient>
        <radialGradient id={coreGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffffff" stopOpacity={impactGlow ? '1' : '0.45'} />
          <stop offset="0.35" stopColor="#67e8f9" stopOpacity={impactGlow ? '0.92' : '0.32'} />
          <stop offset="0.72" stopColor="#7c6cff" stopOpacity={impactGlow ? '0.52' : '0.12'} />
          <stop offset="1" stopColor="#0b0b18" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0.58" stopColor="#67e8f9" stopOpacity="0.34" />
          <stop offset="0.78" stopColor="#7c6cff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#7c6cff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.32" stopColor="#e0f2fe" stopOpacity="0.16" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.78" />
          <stop offset="0.64" stopColor="#67e8f9" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipTopId}>
          <rect x="0" y="0" width="400" height="190" />
        </clipPath>
        <clipPath id={clipBotId}>
          <rect x="0" y="210" width="400" height="190" />
        </clipPath>
        <clipPath id={clipCircleId}>
          <circle cx="200" cy="200" r="170" />
        </clipPath>
      </defs>

      {impactGlow && (
        <circle cx="200" cy="200" r="196" fill={`url(#${auraGradId})`} pointerEvents="none" />
      )}

      {!trace && (
        <>
          <circle
            cx="200"
            cy="200"
            r="170"
            fill={`url(#${topGradId})`}
            clipPath={`url(#${clipTopId})`}
            opacity="0.94"
          />
          <circle
            cx="200"
            cy="200"
            r="170"
            fill={`url(#${botGradId})`}
            clipPath={`url(#${clipBotId})`}
            opacity="0.97"
          />
          {/* Subtle upper dome specular arc for metallic depth */}
          <path
            d="M 68 148 A 144 144 0 0 1 332 148"
            fill="none"
            stroke="rgba(255, 255, 255, 0.24)"
            strokeWidth="5"
            strokeLinecap="round"
            clipPath={`url(#${clipTopId})`}
            pointerEvents="none"
          />
          <rect x="30" y="184" width="340" height="32" fill="#0b0b18" clipPath={`url(#${clipCircleId})`} />
        </>
      )}

      <g
        style={{ filter: strokeFilter }}
        fill="none"
        stroke={`url(#${lineGradId})`}
        strokeWidth={impactGlow ? '7.5' : '7'}
        strokeLinecap="round"
      >
        <motion.circle cx="200" cy="200" r="170" {...stroke} />
        <motion.path d="M30 200 H150 M250 200 H370" {...stroke} />
        <motion.circle cx="200" cy="200" r="50" {...stroke} />
        {/* Zenith peak */}
        <motion.path d="M160 140 L200 96 L240 140" strokeWidth="5" {...stroke} />
      </g>

      {!trace && (
        <g>
          <circle
            cx="200"
            cy="200"
            r="34"
            fill="#0b0b18"
            stroke={`url(#${lineGradId})`}
            strokeWidth="5"
          />
          <circle
            cx="200"
            cy="200"
            r={impactGlow ? '31' : '24'}
            fill={`url(#${coreGradId})`}
            pointerEvents="none"
          />
          {impactGlow && (
            <circle
              cx="200"
              cy="200"
              r="14"
              fill="#e0f2fe"
              opacity="0.88"
              style={{ filter: 'drop-shadow(0 0 12px rgba(103, 232, 249, 1))' }}
              pointerEvents="none"
            />
          )}
        </g>
      )}

      {sheen && !trace && (
        <g clipPath={`url(#${clipCircleId})`} pointerEvents="none">
          <motion.g
            initial={{ x: -340 }}
            animate={{ x: 420 }}
            transition={{
              duration: 1.85,
              repeat: Infinity,
              repeatDelay: 2.2,
              ease: EASE_SHEEN,
            }}
          >
            <g transform="rotate(-26 200 200)">
              <rect x="130" y="-40" width="94" height="480" fill={`url(#${sheenGradId})`} />
              <rect
                x="236"
                y="-40"
                width="16"
                height="480"
                fill="rgba(255, 255, 255, 0.34)"
              />
            </g>
          </motion.g>
        </g>
      )}

      {showText && !trace && (
        <text
          x="200"
          y="208"
          textAnchor="middle"
          fontFamily="Outfit, sans-serif"
          fontWeight="800"
          fontSize="40"
          letterSpacing="3"
          fill="#fff"
          style={{ paintOrder: 'stroke' }}
          stroke="#0b0b18"
          strokeWidth="6"
        >
          POKÉMON ZENITH
        </text>
      )}
    </svg>
  );
};
