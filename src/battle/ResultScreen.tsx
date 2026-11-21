import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Trophy,
  Swords,
  RotateCcw,
  ArrowLeft,
  Clock,
  Skull,
  Zap,
  ShieldAlert,
  Crown,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../app/store';
import type { ActivePokemonState } from '../types/pokemon';
import { getSpriteUrls } from './types';
import { GLIDE_EASE, SNAP_SPRING } from '../motion/presets';

export interface BattleStats {
  turns: number;
  playerFainted: number;
  opponentFainted: number;
  totalDamageDealt: number;
  playerKOs?: Record<string, number>;
  opponentKOs?: Record<string, number>;
  megaEvolutionsUsed?: number;
  battleLog?: string[];
}

export interface ResultScreenProps {
  winner: string;
  stats?: BattleStats;
  playerTeam?: ActivePokemonState[];
  opponentTeam?: ActivePokemonState[];
  opponentName?: string;
  isMultiplayer?: boolean;
  onRematch: () => void;
  onExit: () => void;
}

const CARD_SPRING = { type: 'spring' as const, stiffness: 320, damping: 32, mass: 0.9 };
const BADGE_SPRING = { type: 'spring' as const, stiffness: 340, damping: 28, mass: 0.85 };
const TILE_SPRING = { type: 'spring' as const, stiffness: 380, damping: 34, mass: 0.85 };

const VICTORY_PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x: `${((i * 37 + 11) % 94) + 3}vw`,
  scale: 0.45 + ((i * 19) % 8) * 0.1,
  duration: 4 + ((i * 13) % 7) * 0.45,
  delay: ((i * 23) % 10) * 0.2,
  color: i % 2 === 0 ? '#fbbf24' : '#34d399',
}));

const SquadMiniSprite: React.FC<{ mon: ActivePokemonState; fainted: boolean }> = ({ mon, fainted }) => {
  const urls = getSpriteUrls(mon.species.id, mon.isMegaEvolved ? mon.nickname : undefined);
  const [fallback, setFallback] = useState(false);
  return (
    <img
      src={fallback ? (mon.activeSpriteUrl || mon.species.spriteUrl) : urls.front}
      alt={mon.nickname}
      draggable={false}
      onError={() => setFallback(true)}
      style={{
        width: 44,
        height: 44,
        objectFit: 'contain',
        imageRendering: 'pixelated',
        filter: fainted
          ? 'grayscale(1) brightness(0.65)'
          : 'drop-shadow(0 3px 8px rgba(56, 189, 248, 0.35))',
      }}
    />
  );
};

export const ResultScreen: React.FC<ResultScreenProps> = ({
  winner,
  stats = { turns: 1, playerFainted: 0, opponentFainted: 0, totalDamageDealt: 0 },
  playerTeam = [],
  opponentTeam = [],
  opponentName = 'Opponent',
  isMultiplayer = false,
  onRematch,
  onExit,
}) => {
  const storeReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = storeReducedMotion || Boolean(systemReducedMotion);

  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
  }, []);

  const isVictory = winner === 'Player';
  const isDraw = winner === 'Draw';

  const mvpInfo = useMemo(() => {
    const preferPlayer = isVictory || isDraw || opponentTeam.length === 0;
    const pool = preferPlayer ? playerTeam : opponentTeam;
    if (pool.length === 0) return null;
    const koMap = preferPlayer ? (stats.playerKOs || {}) : (stats.opponentKOs || {});

    let best = pool[0];
    let bestScore = -Infinity;
    for (const mon of pool) {
      const alive = !mon.isFainted && mon.currentHp > 0;
      const kos = koMap[mon.instanceId] ?? 0;
      const hpPct = mon.maxStats.hp > 0 ? Math.round((mon.currentHp / mon.maxStats.hp) * 100) : 0;
      const score = kos * 1000 + (alive ? 260 : 0) + hpPct + (mon.isMegaEvolved ? 35 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mon;
      }
    }
    const kos = koMap[best.instanceId] ?? 0;
    const alive = !best.isFainted && best.currentHp > 0;
    const hpPct = best.maxStats.hp > 0 ? Math.max(0, Math.round((best.currentHp / best.maxStats.hp) * 100)) : 0;
    return {
      mon: best,
      kos,
      alive,
      hpPct,
      sideLabel: preferPlayer ? 'YOUR SQUAD' : opponentName.toUpperCase(),
    };
  }, [isVictory, isDraw, playerTeam, opponentTeam, stats.playerKOs, stats.opponentKOs, opponentName]);

  const handleCopyLog = async () => {
    const lines = stats.battleLog && stats.battleLog.length > 0
      ? stats.battleLog
      : [`Match Result: ${winner} (${stats.turns} turns)`];
    const header = [
      `=== Pokémon Champions Battle Log ===`,
      `Result: ${isVictory ? 'Victory' : isDraw ? 'Draw' : 'Defeat'} | Turns: ${stats.turns} | KOs: ${stats.opponentFainted}–${stats.playerFainted}`,
      mvpInfo ? `Match MVP: ${mvpInfo.mon.nickname} (${mvpInfo.kos} KO${mvpInfo.kos === 1 ? '' : 's'})` : null,
      '------------------------------------',
    ].filter(Boolean).join('\n');
    const payload = `${header}\n${lines.join('\n')}`;

    let ok = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(payload);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = payload;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2200);
    }
  };

  const statsGridVariants = {
    hidden: {},
    show: {
      transition: {
        staggerChildren: reducedMotion ? 0 : 0.065,
        delayChildren: reducedMotion ? 0 : 0.2,
      },
    },
  };

  const statTileVariants = {
    hidden: reducedMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.95 },
    show: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: reducedMotion ? { duration: 0.01 } : TILE_SPRING,
    },
  };

  const themeColors = isVictory
    ? {
        primary: '#f59e0b',
        secondary: '#10b981',
        bgGlow: 'radial-gradient(ellipse at 50% 30%, rgba(245, 158, 11, 0.28) 0%, rgba(16, 185, 129, 0.15) 45%, transparent 75%)',
        accentBorder: 'rgba(245, 158, 11, 0.45)',
        badgeGradient: 'linear-gradient(135deg, #fbbf24 0%, #d97706 50%, #b45309 100%)',
        title: 'VICTORY!',
        subtitle: 'Champions Stadium Conquered',
      }
    : isDraw
    ? {
        primary: '#38bdf8',
        secondary: '#818cf8',
        bgGlow: 'radial-gradient(ellipse at 50% 30%, rgba(56, 189, 248, 0.25) 0%, rgba(129, 140, 248, 0.15) 45%, transparent 75%)',
        accentBorder: 'rgba(56, 189, 248, 0.45)',
        badgeGradient: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
        title: 'STALEMATE!',
        subtitle: 'Honorable Draw on the Field',
      }
    : {
        primary: '#f43f5e',
        secondary: '#9333ea',
        bgGlow: 'radial-gradient(ellipse at 50% 30%, rgba(244, 63, 94, 0.28) 0%, rgba(147, 51, 234, 0.15) 45%, transparent 75%)',
        accentBorder: 'rgba(244, 63, 94, 0.45)',
        badgeGradient: 'linear-gradient(135deg, #f43f5e 0%, #be123c 50%, #881337 100%)',
        title: 'DEFEAT',
        subtitle: 'Defeated in Battle — Rise Again',
      };

  const renderSquadColumn = (
    title: string,
    team: ActivePokemonState[],
    koMap: Record<string, number> | undefined,
    accent: string
  ) => (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        background: 'rgba(255, 255, 255, 0.035)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '18px',
        padding: '0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
        }}
      >
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: accent,
          }}
        >
          {title}
        </span>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.55)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {team.filter((p) => !p.isFainted && p.currentHp > 0).length}/{team.length} Alive
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(Math.max(team.length, 1), 4)}, minmax(0, 1fr))`,
          gap: '0.5rem',
        }}
      >
        {team.map((mon) => {
          const fainted = mon.isFainted || mon.currentHp <= 0;
          const hpPct = mon.maxStats.hp > 0 ? Math.max(0, Math.round((mon.currentHp / mon.maxStats.hp) * 100)) : 0;
          const kos = koMap?.[mon.instanceId] ?? 0;
          const isMvp = mvpInfo?.mon.instanceId === mon.instanceId;
          return (
            <div
              key={mon.instanceId}
              style={{
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.28rem',
                padding: '0.5rem 0.35rem',
                borderRadius: '14px',
                background: fainted
                  ? 'rgba(15, 23, 42, 0.55)'
                  : isMvp
                  ? 'linear-gradient(160deg, rgba(245, 158, 11, 0.18), rgba(15, 23, 42, 0.78))'
                  : 'linear-gradient(160deg, rgba(30, 41, 59, 0.62), rgba(15, 23, 42, 0.72))',
                border: fainted
                  ? '1px solid rgba(255, 255, 255, 0.08)'
                  : isMvp
                  ? '1px solid rgba(251, 191, 36, 0.65)'
                  : '1px solid rgba(52, 211, 153, 0.38)',
                boxShadow: fainted
                  ? 'none'
                  : isMvp
                  ? '0 0 18px rgba(245, 158, 11, 0.28)'
                  : '0 0 14px rgba(16, 185, 129, 0.14)',
                opacity: fainted ? 0.52 : 1,
              }}
            >
              {kos > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    padding: '1px 5px',
                    borderRadius: '999px',
                    fontSize: '0.6rem',
                    fontWeight: 900,
                    background: 'rgba(251, 191, 36, 0.22)',
                    border: '1px solid rgba(251, 191, 36, 0.6)',
                    color: '#fde68a',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {kos} KO
                </span>
              )}
              <SquadMiniSprite mon={mon} fainted={fainted} />
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: fainted ? 'rgba(255,255,255,0.5)' : '#f8fafc',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {mon.nickname}
              </span>
              <div
                style={{
                  width: '100%',
                  height: 4,
                  borderRadius: '999px',
                  background: 'rgba(0, 0, 0, 0.55)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${hpPct}%`,
                    height: '100%',
                    borderRadius: '999px',
                    background:
                      hpPct >= 50 ? '#34d399' : hpPct >= 15 ? '#facc15' : '#f43f5e',
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: '0.6rem',
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  color: fainted ? '#fda4af' : '#a7f3d0',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fainted ? 'FAINTED' : `${hpPct}% HP`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  const megaCount = stats.megaEvolutionsUsed ?? [...playerTeam, ...opponentTeam].filter((p) => p.isMegaEvolved).length;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        background: '#04040c',
        color: '#fff',
        fontFamily: "var(--font-display, 'Outfit', sans-serif)",
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Background radial glow & perspective arena floor */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: themeColors.bgGlow,
          pointerEvents: 'none',
          transition: 'background 1s ease',
        }}
      />

      <div
        style={{
          position: 'absolute',
          left: '-20%',
          right: '-20%',
          bottom: '-15%',
          height: '60%',
          transformOrigin: '50% 0',
          transform: 'rotateX(68deg)',
          backgroundImage:
            'linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
          maskImage: 'linear-gradient(180deg, transparent 0%, #000 30%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 30%, transparent 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Floating particles */}
      {isVictory && !reducedMotion && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {VICTORY_PARTICLES.map((p) => (
            <motion.div
              key={p.id}
              initial={{
                x: p.x,
                y: '105vh',
                scale: p.scale,
                opacity: 0,
              }}
              animate={{
                y: '-10vh',
                opacity: [0, 0.9, 0],
                rotate: [0, 360],
              }}
              transition={{
                duration: p.duration,
                repeat: Infinity,
                delay: p.delay,
                ease: 'easeInOut',
              }}
              style={{
                position: 'absolute',
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: p.color,
                boxShadow: '0 0 12px currentColor',
              }}
            />
          ))}
        </div>
      )}

      {/* Main Container */}
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.93, y: 22 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0.01 } : CARD_SPRING}
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          maxWidth: '840px',
          width: '96%',
          maxHeight: '94vh',
          overflowY: 'auto',
          padding: '1.75rem 1.75rem 1.6rem',
          borderRadius: '30px',
          background: 'rgba(10, 11, 26, 0.88)',
          border: `1.5px solid ${themeColors.accentBorder}`,
          backdropFilter: 'blur(20px)',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.8), 0 0 40px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Top Row: Badge + Title + Turn Pill */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1.25rem',
            flexWrap: 'wrap',
            marginBottom: '1.15rem',
            width: '100%',
          }}
        >
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: -10, rotate: isVictory ? -10 : 6 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
            transition={reducedMotion ? { duration: 0.01 } : { ...BADGE_SPRING, delay: 0.06 }}
            style={{
              position: 'relative',
              width: '78px',
              height: '78px',
              borderRadius: '50%',
              background: themeColors.badgeGradient,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: `0 0 36px ${themeColors.primary}88, inset 0 2px 8px rgba(255,255,255,0.6)`,
              flexShrink: 0,
            }}
          >
            {isVictory ? (
              <Trophy size={40} color="#ffffff" style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.5))' }} />
            ) : isDraw ? (
              <Swords size={40} color="#ffffff" style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.5))' }} />
            ) : (
              <ShieldAlert size={40} color="#ffffff" style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.5))' }} />
            )}

            {isVictory && (
              <motion.div
                animate={reducedMotion ? undefined : { rotate: 360 }}
                transition={reducedMotion ? undefined : { duration: 12, repeat: Infinity, ease: 'linear' }}
                style={{
                  position: 'absolute',
                  inset: -9,
                  borderRadius: '50%',
                  border: '2px dashed rgba(245, 158, 11, 0.45)',
                  pointerEvents: 'none',
                }}
              />
            )}
          </motion.div>

          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.25, delay: reducedMotion ? 0 : 0.12, ease: GLIDE_EASE }}
            style={{ textAlign: 'left' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h1
                style={{
                  fontSize: 'clamp(2.1rem, 4.2vw, 3.1rem)',
                  fontWeight: 900,
                  fontStyle: 'italic',
                  letterSpacing: '0.04em',
                  margin: 0,
                  lineHeight: 1,
                  background: themeColors.badgeGradient,
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                {themeColors.title}
              </h1>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.28rem 0.7rem',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.15)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#bae6fd',
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <Clock size={12} /> {stats.turns} {stats.turns === 1 ? 'TURN' : 'TURNS'}
              </span>
            </div>
            <p
              style={{
                fontSize: '0.84rem',
                fontWeight: 600,
                color: 'rgba(255, 255, 255, 0.65)',
                margin: '0.35rem 0 0',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              {themeColors.subtitle}
            </p>
          </motion.div>
        </div>

        {/* Match MVP Spotlight Card */}
        {mvpInfo && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={reducedMotion ? { duration: 0.01 } : { ...TILE_SPRING, delay: 0.16 }}
            style={{
              width: '100%',
              marginBottom: '1rem',
              padding: '0.85rem 1.15rem',
              borderRadius: '20px',
              background:
                'linear-gradient(125deg, rgba(245, 158, 11, 0.16) 0%, rgba(15, 23, 42, 0.85) 55%, rgba(56, 189, 248, 0.12) 100%)',
              border: '1px solid rgba(251, 191, 36, 0.45)',
              boxShadow: '0 10px 26px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: '16px',
                  background: 'radial-gradient(circle, rgba(251, 191, 36, 0.28), rgba(15, 23, 42, 0.85))',
                  border: '1.5px solid rgba(251, 191, 36, 0.65)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <SquadMiniSprite mon={mvpInfo.mon} fainted={!mvpInfo.alive} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.68rem',
                    fontWeight: 900,
                    letterSpacing: '0.14em',
                    color: '#fbbf24',
                    textTransform: 'uppercase',
                  }}
                >
                  <Crown size={13} /> MATCH MVP · {mvpInfo.sideLabel}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '1.25rem', fontWeight: 900, color: '#fff' }}>
                    {mvpInfo.mon.nickname}
                  </span>
                  {mvpInfo.mon.isMegaEvolved && (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: '6px',
                        fontSize: '0.62rem',
                        fontWeight: 900,
                        letterSpacing: '0.08em',
                        background: 'linear-gradient(90deg, #0ea5e9, #a855f7)',
                        color: '#fff',
                      }}
                    >
                      MEGA
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '999px',
                  background: 'rgba(251, 191, 36, 0.16)',
                  border: '1px solid rgba(251, 191, 36, 0.5)',
                  color: '#fde68a',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {mvpInfo.kos} {mvpInfo.kos === 1 ? 'KO' : 'KOs'}
              </span>
              <span
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '999px',
                  background: mvpInfo.alive ? 'rgba(16, 185, 129, 0.16)' : 'rgba(244, 63, 94, 0.16)',
                  border: mvpInfo.alive
                    ? '1px solid rgba(52, 211, 153, 0.5)'
                    : '1px solid rgba(251, 113, 133, 0.5)',
                  color: mvpInfo.alive ? '#a7f3d0' : '#fecdd3',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {mvpInfo.alive ? `SURVIVOR · ${mvpInfo.hpPct}% HP` : 'FALLEN HERO'}
              </span>
            </div>
          </motion.div>
        )}

        {/* Brought Squads Showcase */}
        {(playerTeam.length > 0 || opponentTeam.length > 0) && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.24, delay: reducedMotion ? 0 : 0.2, ease: GLIDE_EASE }}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.8rem',
              width: '100%',
              marginBottom: '1rem',
            }}
          >
            {playerTeam.length > 0 && renderSquadColumn('Your Squad', playerTeam, stats.playerKOs, '#38bdf8')}
            {opponentTeam.length > 0 && renderSquadColumn(opponentName, opponentTeam, stats.opponentKOs, '#fb7185')}
          </motion.div>
        )}

        {/* Post-Match Details: Staggered Battle Stats Cards */}
        <motion.div
          variants={statsGridVariants}
          initial="hidden"
          animate="show"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '0.75rem',
            width: '100%',
            marginBottom: '1.25rem',
          }}
        >
          {/* Turns Taken */}
          <motion.div
            variants={statTileVariants}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={SNAP_SPRING}
            style={{
              background: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '0.8rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.15)',
                color: '#38bdf8',
                display: 'grid',
                placeItems: 'center',
                marginBottom: '0.35rem',
              }}
            >
              <Clock size={18} />
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Turns Played
            </span>
            <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fff', fontStyle: 'italic', marginTop: '0.15rem', fontVariantNumeric: 'tabular-nums' }}>
              {stats.turns}
            </span>
          </motion.div>

          {/* Pokémon Fainted */}
          <motion.div
            variants={statTileVariants}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={SNAP_SPRING}
            style={{
              background: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '0.8rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                background: 'rgba(244, 63, 94, 0.15)',
                color: '#f43f5e',
                display: 'grid',
                placeItems: 'center',
                marginBottom: '0.35rem',
              }}
            >
              <Skull size={18} />
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Pokémon Down
            </span>
            <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fff', fontStyle: 'italic', marginTop: '0.15rem', fontVariantNumeric: 'tabular-nums' }}>
              {stats.playerFainted} <small style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.4)' }}>vs</small> {stats.opponentFainted}
            </span>
          </motion.div>

          {/* Total Damage Dealt */}
          <motion.div
            variants={statTileVariants}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={SNAP_SPRING}
            style={{
              background: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '0.8rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#10b981',
                display: 'grid',
                placeItems: 'center',
                marginBottom: '0.35rem',
              }}
            >
              <Zap size={18} />
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Damage Dealt
            </span>
            <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fff', fontStyle: 'italic', marginTop: '0.15rem', fontVariantNumeric: 'tabular-nums' }}>
              {stats.totalDamageDealt} <small style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)' }}>HP</small>
            </span>
          </motion.div>

          {/* Mega Evolutions Used */}
          <motion.div
            variants={statTileVariants}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={SNAP_SPRING}
            style={{
              background: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '0.8rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                background: 'rgba(168, 85, 247, 0.16)',
                color: '#c084fc',
                display: 'grid',
                placeItems: 'center',
                marginBottom: '0.35rem',
              }}
            >
              <Sparkles size={18} />
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Mega Evolutions
            </span>
            <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fff', fontStyle: 'italic', marginTop: '0.15rem', fontVariantNumeric: 'tabular-nums' }}>
              {megaCount}
            </span>
          </motion.div>
        </motion.div>

        {/* Bottom Action Buttons */}
        <motion.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0.01 : 0.26, delay: reducedMotion ? 0 : 0.34, ease: GLIDE_EASE }}
          style={{
            display: 'flex',
            gap: '0.75rem',
            width: '100%',
            justifyContent: 'center',
            flexWrap: 'wrap',
          }}
        >
          {/* Rematch Button */}
          <motion.button
            type="button"
            onClick={onRematch}
            whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={SNAP_SPRING}
            style={{
              flex: '1 1 180px',
              padding: '0.9rem 1.25rem',
              borderRadius: '16px',
              background: themeColors.badgeGradient,
              color: '#fff',
              border: 'none',
              fontWeight: 800,
              fontSize: '0.92rem',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.55rem',
              boxShadow: `0 8px 24px ${themeColors.primary}55`,
            }}
          >
            <RotateCcw size={17} />
            <span>Rematch</span>
          </motion.button>

          {/* Copy Battle Log Button */}
          <motion.button
            type="button"
            onClick={handleCopyLog}
            whileHover={
              reducedMotion
                ? undefined
                : {
                    y: -2,
                    scale: 1.02,
                    backgroundColor: copied ? 'rgba(16, 185, 129, 0.28)' : 'rgba(56, 189, 248, 0.2)',
                  }
            }
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={SNAP_SPRING}
            style={{
              flex: '1 1 180px',
              padding: '0.9rem 1.25rem',
              borderRadius: '16px',
              background: copied ? 'rgba(16, 185, 129, 0.22)' : 'rgba(56, 189, 248, 0.12)',
              color: copied ? '#a7f3d0' : '#e0f2fe',
              border: copied
                ? '1.5px solid rgba(52, 211, 153, 0.7)'
                : '1.5px solid rgba(56, 189, 248, 0.45)',
              fontWeight: 800,
              fontSize: '0.92rem',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.55rem',
              backdropFilter: 'blur(8px)',
            }}
          >
            {copied ? <Check size={17} /> : <Copy size={17} />}
            <span>{copied ? 'Copied Log!' : 'Copy Battle Log'}</span>
          </motion.button>

          {/* Back to Menu / Lobby Button */}
          <motion.button
            type="button"
            onClick={onExit}
            whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02, backgroundColor: 'rgba(255, 255, 255, 0.14)', borderColor: '#ffffff' }}
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={SNAP_SPRING}
            style={{
              flex: '1 1 180px',
              padding: '0.9rem 1.25rem',
              borderRadius: '16px',
              background: 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: '1.5px solid rgba(255, 255, 255, 0.2)',
              fontWeight: 800,
              fontSize: '0.92rem',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.55rem',
              backdropFilter: 'blur(8px)',
            }}
          >
            <ArrowLeft size={17} />
            <span>{isMultiplayer ? 'Back to Lobby' : 'Back to Menu'}</span>
          </motion.button>
        </motion.div>
      </motion.div>
    </div>
  );
};
