import React, { useState } from 'react';
import type { ActivePokemonState } from '../types/pokemon';
import { HELD_ITEMS } from '../data/items';
import { TYPE_COLORS } from '../data/typeColors';
import { TypeBadge } from '../intro/TypeRing';
import { getSpriteUrls } from './types';
import './MegaEvolutionOverlay.css';

export type MegaVisualTheme =
  | 'z-mega'
  | 'flame-dragon'
  | 'prism-aura'
  | 'storm-tide'
  | 'shadow-strike';

export interface MegaEvolutionOverlayProps {
  mon: ActivePokemonState;
  isPlayerSide: boolean;
  animSpeedFactor: number;
  reducedMotion: boolean;
}

const MEGA_STONE_NAMES: Record<string, string> = Object.fromEntries(
  HELD_ITEMS.filter((item) => item.isMegaStone).map((item) => [item.id, item.name])
);

const FLAME_DRAGON_IDS = new Set([
  'charizard',
  'salamence',
  'baxcalibur',
  'chandelure',
  'drampa',
  'delphox',
  'scovillain',
  'garchomp',
]);

const PRISM_AURA_IDS = new Set([
  'gardevoir',
  'floette',
  'floette_eternal',
  'metagross',
  'lucario',
  'meowstic',
  'scizor',
]);

const STORM_TIDE_IDS = new Set([
  'gyarados',
  'swampert',
  'blastoise',
  'froslass',
  'raichu',
  'golisopod',
  'slowbro',
  'crabominable',
]);

const SHADOW_STRIKE_IDS = new Set([
  'gengar',
  'absol',
  'scrafty',
  'excadrill',
  'hawlucha',
  'aerodactyl',
  'staraptor',
  'venusaur',
  'greninja',
  'dragonite',
]);

function resolveMegaTheme(mon: ActivePokemonState): MegaVisualTheme {
  const megaName = (mon.nickname || '').trim();
  if (megaName.endsWith(' Z') || mon.item?.endsWith('_z')) {
    return 'z-mega';
  }
  const speciesId = (mon.species.id || '').toLowerCase();
  if (FLAME_DRAGON_IDS.has(speciesId)) return 'flame-dragon';
  if (PRISM_AURA_IDS.has(speciesId)) return 'prism-aura';
  if (STORM_TIDE_IDS.has(speciesId)) return 'storm-tide';
  if (SHADOW_STRIKE_IDS.has(speciesId)) return 'shadow-strike';

  const primaryType = mon.activeTypes?.[0] || mon.species.types[0] || 'Dragon';
  if (primaryType === 'Fire' || primaryType === 'Dragon') return 'flame-dragon';
  if (primaryType === 'Fairy' || primaryType === 'Psychic' || primaryType === 'Steel') return 'prism-aura';
  if (primaryType === 'Water' || primaryType === 'Ice' || primaryType === 'Electric') return 'storm-tide';
  return 'shadow-strike';
}

const THEME_ACCENTS: Record<MegaVisualTheme, { primary: string; secondary: string; highlight: string }> = {
  'z-mega': { primary: '#f43f5e', secondary: '#8b5cf6', highlight: '#facc15' },
  'flame-dragon': { primary: '#f97316', secondary: '#ef4444', highlight: '#fde047' },
  'prism-aura': { primary: '#38bdf8', secondary: '#e879f9', highlight: '#f0f9ff' },
  'storm-tide': { primary: '#0ea5e9', secondary: '#22d3ee', highlight: '#fef08a' },
  'shadow-strike': { primary: '#a855f7', secondary: '#6366f1', highlight: '#38bdf8' },
};

// Deterministic particle tables (zero Math.random during render)
const CONVERGE_RIBBONS = [
  { angle: 0, delay: 0, len: 210 },
  { angle: 36, delay: 0.02, len: 240 },
  { angle: 72, delay: 0.04, len: 195 },
  { angle: 108, delay: 0.01, len: 230 },
  { angle: 144, delay: 0.05, len: 215 },
  { angle: 180, delay: 0.02, len: 205 },
  { angle: 216, delay: 0.04, len: 235 },
  { angle: 252, delay: 0.01, len: 200 },
  { angle: 288, delay: 0.05, len: 225 },
  { angle: 324, delay: 0.03, len: 215 },
] as const;

const Z_SHARDS = [
  { angle: -150, dist: 210, size: 22, delay: 0 },
  { angle: -118, dist: 250, size: 16, delay: 0.02 },
  { angle: -82, dist: 190, size: 26, delay: 0.01 },
  { angle: -44, dist: 270, size: 20, delay: 0.03 },
  { angle: -12, dist: 230, size: 24, delay: 0.01 },
  { angle: 22, dist: 260, size: 18, delay: 0.02 },
  { angle: 56, dist: 215, size: 25, delay: 0 },
  { angle: 94, dist: 245, size: 17, delay: 0.03 },
  { angle: 128, dist: 200, size: 22, delay: 0.01 },
  { angle: 162, dist: 255, size: 19, delay: 0.02 },
  { angle: -175, dist: 280, size: 15, delay: 0.04 },
  { angle: 14, dist: 290, size: 16, delay: 0.04 },
] as const;

const FLAME_EMBERS = [
  { x: -165, rise: -185, size: 11, delay: 0 },
  { x: -130, rise: -230, size: 8, delay: 0.03 },
  { x: -95, rise: -175, size: 14, delay: 0.01 },
  { x: -62, rise: -250, size: 9, delay: 0.05 },
  { x: -30, rise: -205, size: 12, delay: 0.02 },
  { x: 0, rise: -265, size: 10, delay: 0.04 },
  { x: 34, rise: -210, size: 13, delay: 0.01 },
  { x: 68, rise: -245, size: 9, delay: 0.03 },
  { x: 102, rise: -180, size: 14, delay: 0.02 },
  { x: 138, rise: -235, size: 8, delay: 0.05 },
  { x: 172, rise: -190, size: 11, delay: 0 },
  { x: -115, rise: -145, size: 10, delay: 0.06 },
  { x: 52, rise: -160, size: 12, delay: 0.06 },
  { x: 120, rise: -155, size: 9, delay: 0.04 },
] as const;

const PRISM_SHARDS = [
  { angle: 0, dist: 230, size: 24, delay: 0 },
  { angle: 30, dist: 260, size: 16, delay: 0.02 },
  { angle: 60, dist: 215, size: 26, delay: 0.01 },
  { angle: 90, dist: 245, size: 18, delay: 0.03 },
  { angle: 120, dist: 220, size: 24, delay: 0 },
  { angle: 150, dist: 270, size: 15, delay: 0.02 },
  { angle: 180, dist: 230, size: 24, delay: 0.01 },
  { angle: 210, dist: 260, size: 16, delay: 0.03 },
  { angle: 240, dist: 215, size: 26, delay: 0 },
  { angle: 270, dist: 245, size: 18, delay: 0.02 },
  { angle: 300, dist: 225, size: 24, delay: 0.01 },
  { angle: 330, dist: 265, size: 16, delay: 0.03 },
] as const;

const STORM_BOLTS = [
  { angle: -155, delay: 0 },
  { angle: -110, delay: 0.03 },
  { angle: -65, delay: 0.01 },
  { angle: -20, delay: 0.04 },
  { angle: 25, delay: 0.02 },
  { angle: 70, delay: 0.05 },
  { angle: 115, delay: 0.01 },
  { angle: 160, delay: 0.03 },
] as const;

const SHADOW_SLASHES = [
  { angle: -34, offsetY: -36, delay: 0 },
  { angle: 26, offsetY: 18, delay: 0.03 },
  { angle: -14, offsetY: 44, delay: 0.05 },
  { angle: 48, offsetY: -22, delay: 0.02 },
  { angle: -56, offsetY: 8, delay: 0.04 },
  { angle: 8, offsetY: -48, delay: 0.06 },
] as const;

const SHADOW_STREAKS = [
  { angle: 12, dist: 240, delay: 0 },
  { angle: 48, dist: 220, delay: 0.02 },
  { angle: 84, dist: 255, delay: 0.01 },
  { angle: 120, dist: 230, delay: 0.03 },
  { angle: 156, dist: 245, delay: 0.01 },
  { angle: 192, dist: 225, delay: 0.02 },
  { angle: 228, dist: 260, delay: 0 },
  { angle: 264, dist: 235, delay: 0.03 },
  { angle: 300, dist: 245, delay: 0.01 },
  { angle: 336, dist: 220, delay: 0.02 },
] as const;

const MegaHelixEmblem: React.FC = () => (
  <svg viewBox="0 0 180 180" className="meo-helix-svg" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="meo-prism-grad-a" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#38bdf8" />
        <stop offset="35%" stopColor="#818cf8" />
        <stop offset="70%" stopColor="#f472b6" />
        <stop offset="100%" stopColor="#facc15" />
      </linearGradient>
      <linearGradient id="meo-prism-grad-b" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#34d399" />
        <stop offset="45%" stopColor="#38bdf8" />
        <stop offset="100%" stopColor="#e879f9" />
      </linearGradient>
    </defs>
    <circle cx="90" cy="90" r="76" fill="none" stroke="url(#meo-prism-grad-a)" strokeWidth="3.5" strokeDasharray="16 8" opacity="0.85" />
    <circle cx="90" cy="90" r="62" fill="none" stroke="url(#meo-prism-grad-b)" strokeWidth="2" opacity="0.7" />
    {/* Iconic DNA double-helix */}
    <path
      d="M54 32 C 118 52, 62 78, 126 98 C 62 118, 118 136, 54 150"
      fill="none"
      stroke="url(#meo-prism-grad-a)"
      strokeWidth="7"
      strokeLinecap="round"
    />
    <path
      d="M126 32 C 62 52, 118 78, 54 98 C 118 118, 62 136, 126 150"
      fill="none"
      stroke="url(#meo-prism-grad-b)"
      strokeWidth="7"
      strokeLinecap="round"
    />
    <line x1="72" y1="47" x2="108" y2="47" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
    <line x1="78" y1="68" x2="102" y2="68" stroke="#e0f2fe" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
    <line x1="70" y1="90" x2="110" y2="90" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
    <line x1="78" y1="112" x2="102" y2="112" stroke="#f5d0fe" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
    <line x1="72" y1="133" x2="108" y2="133" stroke="#fef08a" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
  </svg>
);

const ZMegaPrismEmblem: React.FC = () => (
  <svg viewBox="0 0 180 180" className="meo-zprism-svg" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="meo-z-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#facc15" />
        <stop offset="45%" stopColor="#f43f5e" />
        <stop offset="100%" stopColor="#8b5cf6" />
      </linearGradient>
      <linearGradient id="meo-z-core" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#fef9c3" />
        <stop offset="55%" stopColor="#facc15" />
        <stop offset="100%" stopColor="#f97316" />
      </linearGradient>
    </defs>
    <polygon
      points="90,10 154,48 168,118 118,168 48,154 12,90 48,26"
      fill="rgba(139, 92, 246, 0.22)"
      stroke="url(#meo-z-grad)"
      strokeWidth="4"
    />
    <polygon
      points="90,28 144,90 90,152 36,90"
      fill="rgba(244, 63, 94, 0.26)"
      stroke="#facc15"
      strokeWidth="3"
    />
    <path
      d="M62 56 H120 L64 124 H120"
      fill="none"
      stroke="url(#meo-z-core)"
      strokeWidth="10"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M62 56 H120 L64 124 H120"
      fill="none"
      stroke="#ffffff"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.9"
    />
  </svg>
);

export const MegaEvolutionOverlay: React.FC<MegaEvolutionOverlayProps> = ({
  mon,
  isPlayerSide,
  animSpeedFactor,
  reducedMotion,
}) => {
  const theme = resolveMegaTheme(mon);
  const isZMega = theme === 'z-mega';
  const types = mon.activeTypes && mon.activeTypes.length > 0 ? mon.activeTypes : mon.species.types;
  const accent = THEME_ACCENTS[theme];
  const primaryColor = isZMega ? accent.primary : TYPE_COLORS[types[0]] || accent.primary;
  const secondaryColor = isZMega
    ? accent.secondary
    : types[1]
      ? TYPE_COLORS[types[1]] || accent.secondary
      : accent.secondary;
  const highlightColor = accent.highlight;

  const stoneName =
    (mon.item && MEGA_STONE_NAMES[mon.item]) ||
    HELD_ITEMS.find((i) => i.id === mon.item)?.name ||
    (isZMega ? 'Z-Mega Stone' : 'Mega Stone');

  const spriteUrls = getSpriteUrls(mon.species.id, mon.nickname);
  const preferredSrc = spriteUrls.front;
  const fallbackSrc = mon.activeSpriteUrl || mon.species.spriteUrl;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const spriteSrc = failedSrc === preferredSrc ? fallbackSrc : preferredSrc;

  const totalMs = reducedMotion
    ? Math.max(240, Math.round(420 * animSpeedFactor))
    : Math.max(480, Math.round(1550 * animSpeedFactor));

  const displayName = mon.nickname.toLowerCase().startsWith('mega')
    ? mon.nickname
    : `Mega ${mon.species.name}`;

  const rootStyle = {
    '--meo-dur': `${totalMs}ms`,
    '--meo-c1': primaryColor,
    '--meo-c2': secondaryColor,
    '--meo-c3': highlightColor,
  } as React.CSSProperties;

  return (
    <div
      className={`meo-root meo-theme-${theme} ${isPlayerSide ? 'meo-side-player' : 'meo-side-opp'} ${reducedMotion ? 'meo-reduced' : ''}`}
      style={rootStyle}
      aria-hidden="true"
    >
      {/* Stadium Darkening Wash + Side Spotlight */}
      <div className="meo-backdrop" />
      <div className="meo-vignette" />

      {/* Beat 1: Key Stone Resonance */}
      <div className="meo-stone-banner">
        <span className="meo-stone-orb" />
        <span className="meo-stone-label">
          {isPlayerSide ? 'KEY STONE RESONANCE' : 'OPPOSING KEY STONE'}
        </span>
        <span className="meo-stone-divider" />
        <strong className="meo-stone-name">{stoneName}</strong>
      </div>

      <div className="meo-center-stage">
        {/* Converging Energy Ribbons */}
        {!reducedMotion && (
          <div className="meo-ribbons">
            {CONVERGE_RIBBONS.map((r) => (
              <span
                key={r.angle}
                className="meo-ribbon"
                style={
                  {
                    '--ang': `${r.angle}deg`,
                    '--len': `${r.len}px`,
                    '--d': r.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/* Spinning Mega Helix or Z-Mega Prism + Energy Cocoon */}
        <div className="meo-resonance-core">
          <div className="meo-cocoon-glow" />
          <div className="meo-cocoon-shell" />
          <div className="meo-emblem-wrap">
            {isZMega ? <ZMegaPrismEmblem /> : <MegaHelixEmblem />}
          </div>
          <svg viewBox="0 0 200 200" className="meo-cracks-svg" aria-hidden="true" focusable="false">
            <path d="M100 100 L68 42 L44 26" />
            <path d="M100 100 L144 54 L174 36" />
            <path d="M100 100 L156 122 L182 146" />
            <path d="M100 100 L72 152 L48 178" />
            <path d="M100 100 L38 106 L16 92" />
            <path d="M100 100 L118 32 L134 14" />
          </svg>
        </div>

        {/* Beat 2: Cocoon Shatter Flash + Custom Theme Signature Burst */}
        <div className="meo-shatter-flash" />

        {!reducedMotion && theme === 'z-mega' && (
          <div className="meo-burst meo-burst-zmega">
            <svg viewBox="0 0 600 360" className="meo-z-rift-svg" aria-hidden="true" focusable="false">
              <defs>
                <linearGradient id="meo-z-rift-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#facc15" />
                  <stop offset="48%" stopColor="#f43f5e" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
              <path
                className="meo-z-rift-outer"
                d="M110 64 L490 64 L130 296 L496 296"
                fill="none"
                stroke="url(#meo-z-rift-grad)"
                strokeWidth="22"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                className="meo-z-rift-core"
                d="M110 64 L490 64 L130 296 L496 296"
                fill="none"
                stroke="#ffffff"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="meo-z-wave meo-z-wave-1" />
            <span className="meo-z-wave meo-z-wave-2" />
            <span className="meo-z-wave meo-z-wave-3" />
            {Z_SHARDS.map((s) => (
              <span
                key={`${s.angle}-${s.dist}`}
                className="meo-z-shard"
                style={
                  {
                    '--ang': `${s.angle}deg`,
                    '--dist': `${s.dist}px`,
                    '--sz': `${s.size}px`,
                    '--d': s.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {!reducedMotion && theme === 'flame-dragon' && (
          <div className="meo-burst meo-burst-flame">
            <span className="meo-flame-vortex meo-flame-vortex-1" />
            <span className="meo-flame-vortex meo-flame-vortex-2" />
            <span className="meo-flame-vortex meo-flame-vortex-3" />
            {FLAME_EMBERS.map((e, i) => (
              <span
                key={i}
                className="meo-flame-ember"
                style={
                  {
                    '--ex': `${e.x}px`,
                    '--ey': `${e.rise}px`,
                    '--sz': `${e.size}px`,
                    '--d': e.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {!reducedMotion && theme === 'prism-aura' && (
          <div className="meo-burst meo-burst-prism">
            <svg viewBox="0 0 260 260" className="meo-prism-star-svg" aria-hidden="true" focusable="false">
              <polygon
                points="130,8 152,100 252,130 152,160 130,252 108,160 8,130 108,100"
                fill="none"
                stroke="var(--meo-c3)"
                strokeWidth="3"
              />
              <polygon
                points="130,34 146,108 226,130 146,152 130,226 114,152 34,130 114,108"
                fill="rgba(255, 255, 255, 0.14)"
                stroke="var(--meo-c1)"
                strokeWidth="2.5"
              />
            </svg>
            <span className="meo-prism-ring meo-prism-ring-1" />
            <span className="meo-prism-ring meo-prism-ring-2" />
            {PRISM_SHARDS.map((s) => (
              <span
                key={s.angle}
                className="meo-prism-shard"
                style={
                  {
                    '--ang': `${s.angle}deg`,
                    '--dist': `${s.dist}px`,
                    '--sz': `${s.size}px`,
                    '--d': s.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {!reducedMotion && theme === 'storm-tide' && (
          <div className="meo-burst meo-burst-storm">
            <span className="meo-storm-spiral meo-storm-spiral-1" />
            <span className="meo-storm-spiral meo-storm-spiral-2" />
            <span className="meo-storm-spiral meo-storm-spiral-3" />
            {STORM_BOLTS.map((b) => (
              <svg
                key={b.angle}
                viewBox="0 0 140 28"
                className="meo-storm-bolt"
                style={{ '--ang': `${b.angle}deg`, '--d': b.delay } as React.CSSProperties}
                aria-hidden="true"
                focusable="false"
              >
                <polyline
                  points="4,14 34,4 58,22 92,6 116,19 136,12"
                  fill="none"
                  stroke="var(--meo-c3)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ))}
          </div>
        )}

        {!reducedMotion && theme === 'shadow-strike' && (
          <div className="meo-burst meo-burst-shadow">
            <span className="meo-shadow-wave meo-shadow-wave-1" />
            <span className="meo-shadow-wave meo-shadow-wave-2" />
            {SHADOW_SLASHES.map((s, i) => (
              <span
                key={i}
                className="meo-shadow-slash"
                style={
                  {
                    '--ang': `${s.angle}deg`,
                    '--oy': `${s.offsetY}px`,
                    '--d': s.delay,
                  } as React.CSSProperties
                }
              />
            ))}
            {SHADOW_STREAKS.map((st) => (
              <span
                key={st.angle}
                className="meo-shadow-streak"
                style={
                  {
                    '--ang': `${st.angle}deg`,
                    '--dist': `${st.dist}px`,
                    '--d': st.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/* Beat 3: Mega Hero Reveal */}
        <div className="meo-hero-stage">
          <div className="meo-hero-aura" />
          <div className="meo-hero-sprite-wrap">
            <img
              src={spriteSrc}
              alt={displayName}
              className="meo-hero-sprite"
              draggable={false}
              onError={() => setFailedSrc(preferredSrc)}
            />
          </div>

          <div className="meo-hero-card">
            <div className="meo-nameplate">
              <div className="meo-nameplate-inner">
                <span className="meo-mega-kicker">
                  {isZMega ? 'Z-MEGA EVOLUTION' : 'MEGA EVOLUTION'}
                </span>
                <div className="meo-name-row">
                  <span className="meo-mon-name">{displayName}</span>
                  <span className="meo-type-badges">
                    {types.map((t) => (
                      <TypeBadge key={t} type={t} size={24} />
                    ))}
                  </span>
                </div>
              </div>
            </div>
            {mon.ability && (
              <div className="meo-ability-pill">
                <span className="meo-ability-tag">ABILITY</span>
                <strong className="meo-ability-val">{mon.ability}</strong>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
