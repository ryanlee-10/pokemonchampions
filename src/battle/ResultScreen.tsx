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
import {
  BROADCAST_SPRING,
  GLIDE_EASE,
  INSTANT_TRANSITION,
  PUNCH_SPRING,
  SNAP_SPRING,
  STAGE_CONTAINER,
  STAGE_ITEM,
} from '../motion/presets';
import { AnimatedNumber } from '../motion/useAnimatedNumber';
import '../styles/result-screen.css';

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

const VICTORY_PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  x: `${((i * 37 + 11) % 94) + 3}vw`,
  scale: 0.45 + ((i * 19) % 8) * 0.1,
  duration: 4 + ((i * 13) % 7) * 0.45,
  delay: ((i * 23) % 10) * 0.2,
  tone: i % 2 === 0 ? 'is-gold' : 'is-emerald',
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
      className={`rs-squad-sprite ${fainted ? 'is-fainted' : ''}`}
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

  const outcomeThemeClass = isVictory
    ? 'rs-theme-victory'
    : isDraw
    ? 'rs-theme-draw'
    : 'rs-theme-defeat';

  const outcomeTitle = isVictory ? 'VICTORY!' : isDraw ? 'STALEMATE!' : 'DEFEAT';
  const outcomeSubtitle = isVictory
    ? 'Champions Stadium Conquered'
    : isDraw
    ? 'Honorable Draw on the Field'
    : 'Defeated in Battle — Rise Again';

  const renderSquadColumn = (
    title: string,
    team: ActivePokemonState[],
    koMap: Record<string, number> | undefined,
    sideClass: 'is-player' | 'is-opp'
  ) => (
    <div className="rs-squad-col">
      <div className="rs-squad-head">
        <span className={`rs-squad-title ${sideClass}`}>{title}</span>
        <span className="rs-squad-alive">
          {team.filter((p) => !p.isFainted && p.currentHp > 0).length}/{team.length} Alive
        </span>
      </div>
      <div
        className="rs-squad-grid"
        style={{ ['--squad-cols' as string]: Math.min(Math.max(team.length, 1), 4) }}
      >
        {team.map((mon) => {
          const fainted = mon.isFainted || mon.currentHp <= 0;
          const hpPct = mon.maxStats.hp > 0 ? Math.max(0, Math.round((mon.currentHp / mon.maxStats.hp) * 100)) : 0;
          const kos = koMap?.[mon.instanceId] ?? 0;
          const isMvp = mvpInfo?.mon.instanceId === mon.instanceId;
          const stateCls = fainted ? 'is-fainted' : isMvp ? 'is-mvp' : 'is-alive';
          const barCls = hpPct >= 50 ? 'ok' : hpPct >= 15 ? 'mid' : 'low';

          return (
            <div key={mon.instanceId} className={`rs-squad-mon ${stateCls}`}>
              {kos > 0 && <span className="rs-squad-ko">{kos} KO</span>}
              <SquadMiniSprite mon={mon} fainted={fainted} />
              <span className="rs-squad-name">{mon.nickname}</span>
              <div className="rs-squad-bar">
                <div
                  className={`rs-squad-bar-fill ${barCls}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className={`rs-squad-hp ${fainted ? 'is-fainted' : ''}`}>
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
    <div className={`rs-root ${outcomeThemeClass}`}>
      {/* Background radial glow & perspective arena floor */}
      <div className="rs-bg-glow" />
      <div className="rs-arena-grid" />

      {/* Floating particles */}
      {isVictory && !reducedMotion && (
        <div className="rs-particles-layer">
          {VICTORY_PARTICLES.map((p) => (
            <motion.div
              key={p.id}
              className={`rs-particle ${p.tone}`}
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
            />
          ))}
        </div>
      )}

      {/* Main Container */}
      <motion.div
        className="rs-card"
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? INSTANT_TRANSITION : BROADCAST_SPRING}
      >
        {/* Top Row: Badge + Title + Turn Pill */}
        <div className="rs-head">
          <motion.div
            className="rs-badge"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: -10, rotate: isVictory ? -10 : 6 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
            transition={reducedMotion ? INSTANT_TRANSITION : { ...PUNCH_SPRING, delay: 0.06 }}
          >
            {isVictory ? (
              <Trophy size={40} className="rs-badge-icon" />
            ) : isDraw ? (
              <Swords size={40} className="rs-badge-icon" />
            ) : (
              <ShieldAlert size={40} className="rs-badge-icon" />
            )}

            {isVictory && !reducedMotion && (
              <motion.div
                className="rs-badge-ring"
                animate={{ rotate: 360 }}
                transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
              />
            )}
          </motion.div>

          <motion.div
            className="rs-title-wrap"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, delay: 0.12, ease: GLIDE_EASE }}
          >
            <div className="rs-title-row">
              <h1 className="rs-title">{outcomeTitle}</h1>
              <span className="rs-turn-pill">
                <Clock size={12} /> {stats.turns} {stats.turns === 1 ? 'TURN' : 'TURNS'}
              </span>
            </div>
            <p className="rs-subtitle">{outcomeSubtitle}</p>
          </motion.div>
        </div>

        {/* Match MVP Spotlight Card */}
        {mvpInfo && (
          <motion.div
            className="rs-mvp-card"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={reducedMotion ? INSTANT_TRANSITION : { ...SNAP_SPRING, delay: 0.16 }}
          >
            <div className="rs-mvp-left">
              <div className="rs-mvp-avatar">
                <SquadMiniSprite mon={mvpInfo.mon} fainted={!mvpInfo.alive} />
              </div>
              <div className="rs-mvp-meta">
                <span className="rs-mvp-kicker">
                  <Crown size={13} /> MATCH MVP · {mvpInfo.sideLabel}
                </span>
                <div className="rs-mvp-name-row">
                  <span className="rs-mvp-name">{mvpInfo.mon.nickname}</span>
                  {mvpInfo.mon.isMegaEvolved && <span className="rs-mvp-mega">MEGA</span>}
                </div>
              </div>
            </div>

            <div className="rs-mvp-pills">
              <span className="rs-mvp-ko-pill">
                {mvpInfo.kos} {mvpInfo.kos === 1 ? 'KO' : 'KOs'}
              </span>
              <span className={`rs-mvp-status-pill ${mvpInfo.alive ? 'is-alive' : 'is-fainted'}`}>
                {mvpInfo.alive ? `SURVIVOR · ${mvpInfo.hpPct}% HP` : 'FALLEN HERO'}
              </span>
            </div>
          </motion.div>
        )}

        {/* Brought Squads Showcase */}
        {(playerTeam.length > 0 || opponentTeam.length > 0) && (
          <motion.div
            className="rs-squads-row"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, delay: 0.2, ease: GLIDE_EASE }}
          >
            {playerTeam.length > 0 && renderSquadColumn('Your Squad', playerTeam, stats.playerKOs, 'is-player')}
            {opponentTeam.length > 0 && renderSquadColumn(opponentName, opponentTeam, stats.opponentKOs, 'is-opp')}
          </motion.div>
        )}

        {/* Post-Match Details: Staggered Battle Stats Cards */}
        <motion.div
          className="rs-kpis"
          variants={reducedMotion ? undefined : STAGE_CONTAINER}
          initial={reducedMotion ? false : 'hidden'}
          animate="show"
        >
          {/* Turns Taken */}
          <motion.div
            className="rs-kpi-tile"
            variants={reducedMotion ? undefined : STAGE_ITEM}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <div className="rs-kpi-icon is-turns">
              <Clock size={18} />
            </div>
            <span className="rs-kpi-label">Turns Played</span>
            <span className="rs-kpi-val">
              <AnimatedNumber value={stats.turns} />
            </span>
          </motion.div>

          {/* Pokémon Fainted */}
          <motion.div
            className="rs-kpi-tile"
            variants={reducedMotion ? undefined : STAGE_ITEM}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <div className="rs-kpi-icon is-ko">
              <Skull size={18} />
            </div>
            <span className="rs-kpi-label">Pokémon Down</span>
            <span className="rs-kpi-val">
              <AnimatedNumber value={stats.playerFainted} />{' '}
              <small className="rs-kpi-sep">vs</small>{' '}
              <AnimatedNumber value={stats.opponentFainted} />
            </span>
          </motion.div>

          {/* Total Damage Dealt */}
          <motion.div
            className="rs-kpi-tile"
            variants={reducedMotion ? undefined : STAGE_ITEM}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <div className="rs-kpi-icon is-dmg">
              <Zap size={18} />
            </div>
            <span className="rs-kpi-label">Damage Dealt</span>
            <span className="rs-kpi-val">
              <AnimatedNumber value={stats.totalDamageDealt} />{' '}
              <small className="rs-kpi-unit">HP</small>
            </span>
          </motion.div>

          {/* Mega Evolutions Used */}
          <motion.div
            className="rs-kpi-tile"
            variants={reducedMotion ? undefined : STAGE_ITEM}
            whileHover={reducedMotion ? undefined : { y: -3 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <div className="rs-kpi-icon is-mega">
              <Sparkles size={18} />
            </div>
            <span className="rs-kpi-label">Mega Evolutions</span>
            <span className="rs-kpi-val">
              <AnimatedNumber value={megaCount} />
            </span>
          </motion.div>
        </motion.div>

        {/* Bottom Action Buttons */}
        <motion.div
          className="rs-actions"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.24, delay: 0.32, ease: GLIDE_EASE }}
        >
          {/* Rematch Button */}
          <motion.button
            type="button"
            className="rs-btn rs-btn-rematch"
            onClick={onRematch}
            whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <RotateCcw size={17} />
            <span>Rematch</span>
          </motion.button>

          {/* Copy Battle Log Button */}
          <motion.button
            type="button"
            className={`rs-btn rs-btn-copy ${copied ? 'is-copied' : ''}`}
            onClick={handleCopyLog}
            whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            {copied ? <Check size={17} /> : <Copy size={17} />}
            <span>{copied ? 'Copied Log!' : 'Copy Battle Log'}</span>
          </motion.button>

          {/* Back to Menu / Lobby Button */}
          <motion.button
            type="button"
            className="rs-btn rs-btn-exit"
            onClick={onExit}
            whileHover={reducedMotion ? undefined : { y: -2, scale: 1.02 }}
            whileTap={reducedMotion ? undefined : { scale: 0.98 }}
            transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
          >
            <ArrowLeft size={17} />
            <span>{isMultiplayer ? 'Back to Lobby' : 'Back to Menu'}</span>
          </motion.button>
        </motion.div>
      </motion.div>
    </div>
  );
};
