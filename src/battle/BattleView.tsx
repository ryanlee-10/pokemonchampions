import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Info, Flag, Settings, ScrollText, Gauge, Sparkles } from 'lucide-react';
import '../styles/battleview.css';
import type { ActivePokemonState, BattleAction, BattleFieldConditions, Move } from '../types/pokemon';
import {
  computeEffectiveSpeed,
  getMoveRestriction,
  getProtectSuccessRate,
  canTargetDoublesAlly,
  PROTECT_MOVE_IDS,
  type LogMeta,
} from '../engine/battleEngine';
import { TypeBadge } from '../intro/TypeRing';
import { TYPE_COLORS } from '../data/typeColors';
import { PokeballIcon } from '../app/icons';
import { getSpriteUrls, STAT_LABEL } from './types';
import { SwitchScreen } from './SwitchScreen';
import { BattleInfoModal } from './BattleInfoModal';
import { BattleOptionsModal } from './BattleOptionsModal';
import { BattleSidebar } from './BattleSidebar';
import { BattleProjectile, type ProjectileState, type TargetCoord } from './BattleProjectile';
import { MegaEvolutionOverlay } from './MegaEvolutionOverlay';
import { WeatherLayer, TerrainLayer, FieldBadge } from './FieldEffects';
import { MOVES_DATABASE } from '../data/moves';
import { makesContact, isSoundMove, isSlicingMove, isPulseMove, isPunchMove } from '../data/moveFlags';
import { getTypeEffectiveness } from '../data/typeChart';
import { useAppStore, animSpeedFactor } from '../app/store';
import { playSfx } from '../audio/sfx';
import { GLIDE_EASE, INSTANT_TRANSITION, SNAP_SPRING } from '../motion/presets';

const ARENA_THEMES: Record<string, { name: string; file: string; glow: string }> = {
  'Cyber Arena': {
    name: 'Cyber Arena',
    file: '/bgs/cyber_arena.jpg',
    glow: '#00f2fe'
  },
  'Volcano Colosseum': {
    name: 'Volcano Colosseum',
    file: '/bgs/volcano_colosseum.jpg',
    glow: '#ff4b2b'
  },
  'Aurora Glacier': {
    name: 'Aurora Glacier',
    file: '/bgs/aurora_glacier.jpg',
    glow: '#00e5ff'
  },
  'Celestial Temple': {
    name: 'Celestial Temple',
    file: '/bgs/celestial_temple.jpg',
    glow: '#ffd200'
  },
  'Emerald Grove': {
    name: 'Emerald Grove',
    file: '/bgs/emerald_grove.jpg',
    glow: '#00ff88'
  }
};

const ALL_ARENA_KEYS = Object.keys(ARENA_THEMES);
const getDeterministicArena = (seed: string) => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash << 5) - hash + seed.charCodeAt(i);
  return ALL_ARENA_KEYS[Math.abs(hash) % ALL_ARENA_KEYS.length];
};

export interface BattleViewProps {
  format: string;
  roomId: string;
  isHost: boolean;
  opponentName?: string;
  turn: number;
  myTeamState: ActivePokemonState[];
  opponentTeamState: ActivePokemonState[];
  myActiveIndices: number[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  battleLog: { text: string; meta?: LogMeta }[];
  activeLogMessage: { text: string; meta?: LogMeta } | null;
  selectedActorIndex: number;
  pendingActions: BattleAction[];
  targetModalMove: Move | null;
  isTurnProcessing: boolean;
  isWaitingForOpponentTurn: boolean;
  winner: string | null;
  onSelectMove: (move: Move) => void;
  onSelectSwitch: (teamIndex: number) => void;
  onTargetConfirm: (targetSlot: number, targetAlly?: boolean) => void;
  onUndoAction: () => void;
  onToggleMega: () => void;
  isMegaChecked: boolean;
  onExit: () => void;
  onConcede: () => void;
  onShowCalc: () => void;
  onCancelTarget: () => void;
  /** Called when the move timer hits 0 with choices still outstanding. */
  onTimeout: () => void;
}

const MOVE_TIME = 45;
const URGENT_AT = 10;

type Panel = 'MAIN' | 'FIGHT' | 'POKEMON';

const TACTICAL_SPRING = SNAP_SPRING;

const ALLY_HEAL_MOVE_IDS = new Set(['pollen_puff', 'heal_pulse', 'floral_healing', 'life_dew']);

function getMoveFlagBadges(move: Move): string[] {
  const flags: string[] = [];
  if (makesContact(move)) flags.push('Contact');
  if (isSoundMove(move)) flags.push('Sound');
  if (isSlicingMove(move)) flags.push('Slicing');
  if (isPulseMove(move)) flags.push('Pulse');
  if (isPunchMove(move)) flags.push('Punch');
  if (move.target === 'SpreadEnemies' || move.target === 'AllAdjacent') flags.push('Spread');
  return flags;
}

const SHORT_STAT: Record<string, string> = {
  attack: 'Atk',
  defense: 'Def',
  spAtk: 'SpA',
  spDef: 'SpD',
  speed: 'Spe',
  accuracy: 'Acc',
  evasion: 'Eva',
};

const StatStagePills: React.FC<{ mon: ActivePokemonState; reducedMotion: boolean }> = ({ mon, reducedMotion }) => {
  const entries = mon.statStages
    ? Object.entries(mon.statStages).filter(([, v]) => v !== 0)
    : [];
  return (
    <div className="bv-plate-stages">
      <AnimatePresence initial={false}>
        {entries.map(([k, v]) => (
          <motion.span
            key={k}
            className={`bv-stage-chip ${v > 0 ? 'up' : 'down'}`}
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.72 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
            transition={reducedMotion ? { duration: 0.01 } : SNAP_SPRING}
          >
            {v > 0 ? `+${v}` : v} {SHORT_STAT[k] || k}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
};

/** Strict HP Bar Thresholds: Green 50-100%, Yellow 15-49%, Red 0-14% */
const hpBand = (pct: number) => (pct >= 50 ? 'ok' : pct >= 15 ? 'mid' : 'low');
const pctOf = (p: ActivePokemonState) => Math.max(0, Math.round((p.currentHp / p.maxStats.hp) * 100));

/** Showdown animated sprite (front/back) with artwork fallback. */
const MonSprite: React.FC<{ mon: ActivePokemonState; back?: boolean; className?: string }> = ({ mon, back, className }) => {
  const urls = getSpriteUrls(mon.species.id, mon.isMegaEvolved ? mon.nickname : undefined);
  const preferred = back ? urls.back : urls.front;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === preferred;
  return (
    <img
      className={className}
      src={failed ? (mon.activeSpriteUrl || mon.species.spriteUrl) : preferred}
      alt={mon.nickname}
      draggable={false}
      onError={() => setFailedUrl(preferred)}
    />
  );
};

/** Row of tiny balls: filled green = still able to battle. */
const PartyBalls: React.FC<{ team: ActivePokemonState[] }> = ({ team }) => (
  <div className="bv-balls">
    {team.map((p) => (
      <span key={p.instanceId} className={`bv-ball ${p.currentHp > 0 && !p.isFainted ? 'alive' : 'down'}`} />
    ))}
  </div>
);

const FightGlyph = () => (
  <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden>
    <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M32 6l6 14 15-4-8 13 12 9-15 2 1 15-11-10-11 10 1-15-15-2 12-9-8-13 15 4z" />
      <circle cx="32" cy="32" r="6" />
    </g>
  </svg>
);

const StatChevronIcon: React.FC<{ dir: 'down' | 'up'; className?: string }> = ({ dir, className }) => (
  <svg
    viewBox="0 0 20 18"
    width="18"
    height="16"
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    {dir === 'down' ? (
      <>
        <path
          d="M3.5 3.5L10 9.5L16.5 3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.65"
        />
        <path
          d="M3.5 9.2L10 15.2L16.5 9.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    ) : (
      <>
        <path
          d="M3.5 14.5L10 8.5L16.5 14.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.65"
        />
        <path
          d="M3.5 8.8L10 2.8L16.5 8.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )}
  </svg>
);

const StatBadgeArrow: React.FC<{ dir: 'down' | 'up' }> = ({ dir }) => (
  <svg
    viewBox="0 0 12 12"
    width="11"
    height="11"
    className="bv-stat-badge-arrow"
    aria-hidden="true"
    focusable="false"
  >
    {dir === 'down' ? (
      <path d="M2 3.5L6 9L10 3.5H2Z" fill="currentColor" />
    ) : (
      <path d="M2 8.5L6 3L10 8.5H2Z" fill="currentColor" />
    )}
  </svg>
);

export const BattleView: React.FC<BattleViewProps> = (props) => {
  const {
    isHost, roomId, turn, opponentName,
    myTeamState, opponentTeamState, myActiveIndices, oppActiveIndices,
    fieldConditions, activeLogMessage, selectedActorIndex, pendingActions, targetModalMove,
    isTurnProcessing, isWaitingForOpponentTurn, winner, format,
    onSelectMove, onSelectSwitch, onTargetConfirm, onUndoAction, onExit, onConcede, onShowCalc, onCancelTarget,
    onToggleMega, isMegaChecked, onTimeout,
  } = props;

  const [panel, setPanel] = useState<Panel>('MAIN');
  const [infoOpen, setInfoOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [concedeOpen, setConcedeOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [timeLeft, setTimeLeft] = useState(MOVE_TIME);
  const [hoveredMoveId, setHoveredMoveId] = useState<string | null>(null);

  const settings = useAppStore((s) => s.settings);
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = settings.reducedMotion || Boolean(prefersReducedMotion);
  const arenaThemeSetting = settings.arenaTheme || 'Random';
  const effectiveTheme = arenaThemeSetting === 'Random' ? getDeterministicArena(roomId || 'champion') : arenaThemeSetting;
  const currentArena = ARENA_THEMES[effectiveTheme] || ARENA_THEMES['Cyber Arena'];

  // Stable cinematic battle camera with tactile impact screen shake
  const [projectileState, setProjectileState] = useState<ProjectileState | null>(null);
  const [megaOverlay, setMegaOverlay] = useState<{
    key: string;
    mon: ActivePokemonState;
    isPlayerSide: boolean;
    speedFactor: number;
    reducedMotion: boolean;
  } | null>(null);
  const megaOverlayTimerRef = useRef<number | null>(null);
  const [screenShake, setScreenShake] = useState(false);
  const [impactFlashId, setImpactFlashId] = useState<string | null>(null);
  const [faintedDoneIds, setFaintedDoneIds] = useState<Set<string>>(new Set());
  const [comboFx, setComboFx] = useState<{ key: string; targetId: string; current: number; total: number } | null>(null);
  const [subCue, setSubCue] = useState<{ key: string; targetId: string; kind: 'hit' | 'shatter' } | null>(null);
  const lastMoveTargetIdRef = useRef<string | null>(null);
  const lastDamageTargetIdRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (megaOverlayTimerRef.current !== null) {
      window.clearTimeout(megaOverlayTimerRef.current);
    }
  }, []);

  // Sync faintedDoneIds when log playback finishes (or when a Pokémon is revived)
  useEffect(() => {
    const allMons = [...myTeamState, ...opponentTeamState];
    if (!activeLogMessage) {
      setFaintedDoneIds((prev) => {
        const next = new Set(prev);
        allMons.forEach((m) => {
          if (m.currentHp <= 0 || m.isFainted) next.add(m.instanceId);
          else next.delete(m.instanceId);
        });
        return next;
      });
    } else {
      // If any mon was revived mid-turn, remove from faintedDoneIds immediately
      setFaintedDoneIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        allMons.forEach((m) => {
          if (m.currentHp > 0 && !m.isFainted && next.has(m.instanceId)) {
            next.delete(m.instanceId);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }
  }, [activeLogMessage, myTeamState, opponentTeamState]);

  // Opposing PokÃ©mon are "revealed" once they've been sent out at least once.
  const [revealedOppIds, setRevealedOppIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    setRevealedOppIds((prev) => {
      const next = new Set(prev);
      oppActiveIndices.forEach((i) => { const m = opponentTeamState[i]; if (m) next.add(m.instanceId); });
      return next.size === prev.size ? prev : next;
    });
  }, [oppActiveIndices, opponentTeamState]);

  const isInputActive = !isTurnProcessing && !isWaitingForOpponentTurn && !winner;
  const canChoose = isInputActive && !targetModalMove && !activeLogMessage;
  const alivePlayerIndices = myActiveIndices.filter((idx) => {
    const p = myTeamState[idx];
    return p && !p.isFainted && p.currentHp > 0;
  });
  const currentActorSlot = alivePlayerIndices[selectedActorIndex] ?? myActiveIndices[selectedActorIndex] ?? myActiveIndices[0];
  const currentActorPkmn = myTeamState[currentActorSlot];
  const timerRunning = isInputActive && !activeLogMessage;
  const mySide = roomId === 'LOCAL_SOLO' || isHost ? 1 : 2;

  // Fresh clock every turn; return to the main menu.
  useEffect(() => { setTimeLeft(MOVE_TIME); setPanel('MAIN'); }, [turn]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Resolve matching Mega form for current actor & enforce 1 Mega per team per battle
  const actorMegaForm = (() => {
    if (!currentActorPkmn || currentActorPkmn.isMegaEvolved || !currentActorPkmn.species.megaForm) return null;
    const teamAlreadyMega = myTeamState.some((p) => p.isMegaEvolved) || pendingActions.some((a) => a.megaEvolve);
    if (teamAlreadyMega) return null;
    const forms = Array.isArray(currentActorPkmn.species.megaForm) ? currentActorPkmn.species.megaForm : [currentActorPkmn.species.megaForm];
    return forms.find((mf) => mf.megaStoneId === currentActorPkmn.item) || null;
  })();

  useEffect(() => {
    if (timeLeft === 0 && timerRunning) {
      setPanel('MAIN');
      onTimeout();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, timerRunning]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Tab' || e.key === 'x' || e.key === 'X' || e.key === 'y' || e.key === 'Y') {
        if (e.key === 'Tab') e.preventDefault();
        setInfoOpen((o) => !o);
        return;
      }

      if (e.key === 'l' || e.key === 'L') {
        setSidebarOpen((o) => !o);
        return;
      }

      if (e.key === 'Escape') {
        if (concedeOpen) { setConcedeOpen(false); return; }
        if (optionsOpen) { setOptionsOpen(false); return; }
        if (infoOpen) { setInfoOpen(false); return; }
        if (sidebarOpen) { setSidebarOpen(false); return; }
        if (targetModalMove) { onCancelTarget(); return; }
        if (panel !== 'MAIN') { setPanel('MAIN'); return; }
        if (selectedActorIndex > 0) { onUndoAction(); }
        return;
      }

      if (!canChoose || !currentActorPkmn) return;

      if (e.key === 'm' || e.key === 'M') {
        if (actorMegaForm) {
          playSfx('select');
          onToggleMega();
        }
        return;
      }

      if (e.key === 's' || e.key === 'S') {
        if (panel === 'MAIN' || panel === 'POKEMON') {
          playSfx('select');
          setPanel((p) => (p === 'POKEMON' ? 'MAIN' : 'POKEMON'));
        }
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        playSfx('select');
        setPanel('FIGHT');
        return;
      }

      if (['1', '2', '3', '4'].includes(e.key) && (panel === 'FIGHT' || panel === 'MAIN')) {
        const idx = Number(e.key) - 1;
        const uniqueMoves = currentActorPkmn.moves
          .filter((item, i, arr) => arr.findIndex((x) => x.move.id === item.move.id) === i)
          .slice(0, 4);
        const picked = uniqueMoves[idx];
        if (!picked) return;
        const restriction = getMoveRestriction(currentActorPkmn, picked.move.id);
        if (!restriction.blocked) {
          playSfx('select');
          onSelectMove(picked.move);
        } else if (panel === 'MAIN') {
          setPanel('FIGHT');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    canChoose,
    currentActorPkmn,
    actorMegaForm,
    targetModalMove,
    panel,
    concedeOpen,
    optionsOpen,
    infoOpen,
    sidebarOpen,
    selectedActorIndex,
    onCancelTarget,
    onUndoAction,
    onToggleMega,
    onSelectMove,
  ]);

  const urgent = timerRunning && timeLeft <= URGENT_AT;

  const logText = (() => {
    if (activeLogMessage) return activeLogMessage.text;
    if (targetModalMove) return `Select a target for ${targetModalMove.name}!`;
    if (isTurnProcessing) return 'Processing turn...';
    if (isWaitingForOpponentTurn) return 'Waiting for opponent...';
    if (winner) return 'Battle Finished!';
    return null;
  })();

  const arenaTint = (() => {
    const w = fieldConditions.weather;
    const t = fieldConditions.terrain;
    if (w && w !== 'Clear') return `w-${w.toLowerCase()}`;
    if (t && t !== 'None') return `t-${t.toLowerCase()}`;
    return 'plain';
  })();

  const oppSlots = oppActiveIndices.map((idx) => ({ idx, mon: opponentTeamState[idx] })).filter((s) => s.mon);
  const mySlots = myActiveIndices.map((idx, i) => ({ idx, i, mon: myTeamState[idx] })).filter((s) => s.mon);

  const isDoubles = format === 'Doubles' || mySlots.length > 1 || oppSlots.length > 1;
  const isTrickRoomActive = (fieldConditions.trickRoom ?? 0) > 0;

  // Live Dynamic Speed-Order Strip entries sorted by effective Speed (inverted under Trick Room)
  const speedOrderEntries = useMemo(() => {
    const activeMy = myActiveIndices
      .map((idx, slotIdx) => ({ side: 'my' as const, slotIdx, mon: myTeamState[idx] }))
      .filter((e) => e.mon && !e.mon.isFainted && e.mon.currentHp > 0);
    const activeOpp = oppActiveIndices
      .map((idx, slotIdx) => ({ side: 'opp' as const, slotIdx, mon: opponentTeamState[idx] }))
      .filter((e) => e.mon && !e.mon.isFainted && e.mon.currentHp > 0);

    const allActive = [...activeMy, ...activeOpp];
    const cloudNineActive = allActive.some((e) => e.mon.ability === 'Cloud Nine');
    const actorId = currentActorPkmn?.instanceId;

    const scored = allActive.map((entry) => {
      const isTeam1 = entry.side === 'my' ? mySide === 1 : mySide !== 1;
      const megaAction: BattleAction | undefined =
        entry.side === 'my' && isMegaChecked && actorId && entry.mon.instanceId === actorId
          ? {
              playerId: isHost ? 'host' : 'guest',
              actorIndex: selectedActorIndex,
              type: 'MOVE',
              megaEvolve: true,
            }
          : undefined;
      const speed = computeEffectiveSpeed(
        entry.mon,
        fieldConditions,
        isTeam1,
        cloudNineActive,
        megaAction,
        entry.side === 'my' ? myTeamState : opponentTeamState
      );
      const hasTailwind = isTeam1
        ? Boolean(fieldConditions.tailwindTeam1 && fieldConditions.tailwindTeam1 > 0)
        : Boolean(fieldConditions.tailwindTeam2 && fieldConditions.tailwindTeam2 > 0);
      return {
        ...entry,
        speed,
        hasTailwind,
      };
    });

    return scored.sort((a, b) => {
      if (a.speed !== b.speed) {
        return isTrickRoomActive ? a.speed - b.speed : b.speed - a.speed;
      }
      if (a.side !== b.side) return a.side === 'my' ? -1 : 1;
      return a.slotIdx - b.slotIdx;
    });
  }, [
    myActiveIndices,
    oppActiveIndices,
    myTeamState,
    opponentTeamState,
    fieldConditions,
    mySide,
    isMegaChecked,
    currentActorPkmn?.instanceId,
    isHost,
    selectedActorIndex,
    isTrickRoomActive,
  ]);

  // Arena coordinates (sprite centres, % of viewport) for each active slot.
  const slotPos = (side: 'my' | 'opp', n: number, count: number) => {
    if (side === 'opp') return { x: count > 1 ? (n === 0 ? 54 : 72) : 63, y: 37 };
    return { x: count > 1 ? (n === 0 ? 24 : 46) : 36, y: 66 };
  };

  // Compute live move effectiveness Numeric multiplier against a single target mon
  const getMoveEffectivenessMult = (move: Move, defMon?: ActivePokemonState): number | null => {
    if (!defMon || move.category === 'Status' || move.power <= 0) return null;
    const activeAb = (isMegaChecked && actorMegaForm) ? actorMegaForm.megaAbility : currentActorPkmn?.ability;
    let mType = move.type;
    if (activeAb === 'Pixilate' && mType === 'Normal') mType = 'Fairy';
    else if (activeAb === 'Aerilate' && mType === 'Normal') mType = 'Flying';
    else if (activeAb === 'Liquid Voice' && isSoundMove(move)) mType = 'Water';
    else if (move.id === 'weather_ball' && fieldConditions.weather && fieldConditions.weather !== 'Clear') {
      if (fieldConditions.weather === 'Sun') mType = 'Fire';
      else if (fieldConditions.weather === 'Rain') mType = 'Water';
      else if (fieldConditions.weather === 'Sandstorm') mType = 'Rock';
      else if (fieldConditions.weather === 'Snow') mType = 'Ice';
    }
    const defTypes = defMon.activeTypes || defMon.species.types;
    if (mType === 'Ground' && (defMon.ability === 'Levitate' || defMon.item === 'air_balloon') && activeAb !== 'Mold Breaker') {
      return 0;
    }
    let eff = getTypeEffectiveness(mType, defTypes);
    if (move.id === 'freeze_dry' && defTypes.includes('Water')) eff *= 4;
    return eff;
  };

  // Compute live move effectiveness badge against a specific target mon
  const getMoveEffectivenessTag = (move: Move, defMon?: ActivePokemonState) => {
    const eff = getMoveEffectivenessMult(move, defMon);
    if (eff === null) return null;
    if (eff === 0) return { label: '0× IMMUNE', cls: 'immune' };
    if (eff >= 4) return { label: '4× SUPER', cls: 'super' };
    if (eff >= 2) return { label: '2× SUPER', cls: 'super' };
    if (eff < 1) return { label: `${eff}× RESIST`, cls: 'resist' };
    return null;
  };

  // Compute move card effectiveness badge across all living opponents (Doubles-aware)
  const getMoveCardEffectivenessTag = (move: Move) => {
    const livingOpps = oppSlots.filter((s) => s.mon.currentHp > 0).map((s) => s.mon);
    if (livingOpps.length === 0) return getMoveEffectivenessTag(move, oppSlots[0]?.mon);
    if (livingOpps.length === 1) return getMoveEffectivenessTag(move, livingOpps[0]);
    const mults = livingOpps.map((m) => getMoveEffectivenessMult(move, m)).filter((v): v is number => v !== null);
    if (mults.length === 0) return null;
    const maxEff = Math.max(...mults);
    if (maxEff === 0) return { label: '0× IMMUNE', cls: 'immune' };
    if (maxEff >= 4) return { label: '4× SUPER', cls: 'super' };
    if (maxEff >= 2) return { label: '2× SUPER', cls: 'super' };
    if (maxEff < 1) return { label: `${maxEff}× RESIST`, cls: 'resist' };
    return null;
  };

  const latestVfxContextRef = useRef({ mySlots, oppSlots, settings, reducedMotion });
  useEffect(() => {
    latestVfxContextRef.current = { mySlots, oppSlots, settings, reducedMotion };
  });

  // Attack VFX, Mega bursts, Multi-Hit Combos, Shield/Sub FX & Battle SFX synced to log replay
  useEffect(() => {
    if (!activeLogMessage) {
      setProjectileState(null);
      setScreenShake(false);
      setImpactFlashId(null);
      setComboFx(null);
      setSubCue(null);
      return;
    }

    const {
      mySlots: curMySlots,
      oppSlots: curOppSlots,
      settings: curSettings,
      reducedMotion: isReduced,
    } = latestVfxContextRef.current;
    const txt = activeLogMessage.text;
    const kind = activeLogMessage.meta?.kind;
    const spd = animSpeedFactor(curSettings);
    const triggerShake = (ms = 280) => {
      if (!curSettings.screenShake || isReduced) return;
      setScreenShake(true);
      return window.setTimeout(() => setScreenShake(false), ms);
    };

    const resolveMonSlotPos = (preferredId?: string, textHint?: string) => {
      const mIdx = curMySlots.findIndex((s) =>
        preferredId ? s.mon.instanceId === preferredId : Boolean(textHint && textHint.includes(s.mon.nickname))
      );
      if (mIdx >= 0) {
        return {
          mon: curMySlots[mIdx].mon,
          isMine: true,
          pos: slotPos('my', mIdx, curMySlots.length),
        };
      }
      const oIdx = curOppSlots.findIndex((s) =>
        preferredId ? s.mon.instanceId === preferredId : Boolean(textHint && textHint.includes(s.mon.nickname))
      );
      if (oIdx >= 0) {
        return {
          mon: curOppSlots[oIdx].mon,
          isMine: false,
          pos: slotPos('opp', oIdx, curOppSlots.length),
        };
      }
      return null;
    };

    if (kind === 'damage') {
      const dmgTarget = resolveMonSlotPos(activeLogMessage.meta?.id, txt);
      if (dmgTarget) lastDamageTargetIdRef.current = dmgTarget.mon.instanceId;
    }

    // Multi-Hit Combo Counter ("Hit N time(s)!")
    const multiHitMatch = /Hit (\d+) time\(s\)!/i.exec(txt);
    if (multiHitMatch) {
      const totalHits = Number(multiHitMatch[1]);
      if (totalHits >= 2) {
        const targetId =
          activeLogMessage.meta?.id ||
          lastDamageTargetIdRef.current ||
          lastMoveTargetIdRef.current ||
          curOppSlots.find((s) => s.mon.currentHp > 0)?.mon.instanceId ||
          null;
        if (targetId) {
          const comboKey = `combo-${targetId}-${totalHits}-${txt}`;
          if (isReduced) {
            setComboFx({ key: comboKey, targetId, current: totalHits, total: totalHits });
            const tClear = window.setTimeout(() => setComboFx(null), Math.round(760 * spd));
            return () => window.clearTimeout(tClear);
          }
          const timers: number[] = [];
          const startCount = 2;
          const steps = totalHits - startCount + 1;
          const stepDelay = Math.max(70, Math.round((460 / Math.max(1, steps)) * spd));
          for (let hit = startCount; hit <= totalHits; hit++) {
            const delay = (hit - startCount) * stepDelay;
            timers.push(
              window.setTimeout(() => {
                setComboFx({ key: comboKey, targetId, current: hit, total: totalHits });
                if (hit === totalHits) playSfx('hit');
              }, delay)
            );
          }
          timers.push(
            window.setTimeout(() => setComboFx(null), steps * stepDelay + Math.round(340 * spd))
          );
          return () => timers.forEach((t) => window.clearTimeout(t));
        }
      }
      return;
    }

    // Protect / Wide Guard Hexagonal Shield Block Ripple
    if (/protected itself!|Wide Guard protected/i.test(txt)) {
      const isWideGuard = /Wide Guard/i.test(txt);
      const blocked = resolveMonSlotPos(activeLogMessage.meta?.id, txt);
      if (blocked) {
        playSfx('shield');
        setProjectileState({
          phase: 'shield-block',
          direction: blocked.isMine ? 'to-my' : 'to-opp',
          moveId: isWideGuard ? 'wide_guard' : 'protect',
          moveType: 'Ice',
          moveName: isWideGuard ? 'WIDE GUARD!' : 'PROTECTED!',
          startX: blocked.pos.x,
          startY: blocked.pos.y,
        });
        const tClear = window.setTimeout(() => setProjectileState(null), Math.round(740 * spd));
        return () => window.clearTimeout(tClear);
      }
      return;
    }

    // Substitute Doll Hit / Shatter Cue
    const isSubShatter = /substitute.*faded/i.test(txt);
    const isSubHit = !isSubShatter && (/substitute took .*damage/i.test(txt) || /substitute blocked/i.test(txt));
    if (isSubShatter || isSubHit) {
      const subTarget = resolveMonSlotPos(activeLogMessage.meta?.id, txt);
      if (subTarget) {
        playSfx(isSubShatter ? 'hit-super' : 'hit-resist');
        setSubCue({
          key: `sub-${subTarget.mon.instanceId}-${txt}`,
          targetId: subTarget.mon.instanceId,
          kind: isSubShatter ? 'shatter' : 'hit',
        });
        setProjectileState({
          phase: isSubShatter ? 'sub-shatter' : 'sub-hit',
          direction: subTarget.isMine ? 'to-my' : 'to-opp',
          moveType: 'Grass',
          moveName: isSubShatter ? 'SUB SHATTERED!' : 'SUB BLOCKED!',
          startX: subTarget.pos.x,
          startY: subTarget.pos.y,
        });
        const tShake = isSubShatter ? triggerShake(260) : undefined;
        const tClear = window.setTimeout(() => {
          setProjectileState(null);
          setSubCue(null);
        }, Math.round(780 * spd));
        return () => {
          if (tShake) window.clearTimeout(tShake);
          window.clearTimeout(tClear);
        };
      }
      return;
    }

    if (kind === 'mega') {
      const mIdx = curMySlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      const oIdx = curOppSlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      const isMine = mIdx >= 0;
      const targetMon = isMine ? curMySlots[mIdx]?.mon : oIdx >= 0 ? curOppSlots[oIdx]?.mon : undefined;
      const pos = isMine ? slotPos('my', mIdx, curMySlots.length) : slotPos('opp', Math.max(0, oIdx), curOppSlots.length);
      playSfx('mega');
      setProjectileState({
        phase: 'mega',
        direction: isMine ? 'to-opp' : 'to-my',
        moveType: 'Dragon',
        moveName: 'Mega Evolution',
        startX: pos.x,
        startY: pos.y,
      });
      if (targetMon) {
        if (megaOverlayTimerRef.current !== null) {
          window.clearTimeout(megaOverlayTimerRef.current);
        }
        const overlayMs = curSettings.reducedMotion
          ? Math.max(240, Math.round(420 * spd))
          : Math.max(480, Math.round(1550 * spd));
        setMegaOverlay({
          key: `mega-${targetMon.instanceId}-${txt}`,
          mon: targetMon,
          isPlayerSide: isMine,
          speedFactor: spd,
          reducedMotion: curSettings.reducedMotion,
        });
        megaOverlayTimerRef.current = window.setTimeout(() => {
          setMegaOverlay(null);
          megaOverlayTimerRef.current = null;
        }, overlayMs + 60);
      }
      const tShake = triggerShake(340);
      const shatterAt = Math.round(620 * spd);
      let tShake2: number | undefined;
      let tShake2End: number | undefined;
      if (curSettings.screenShake && !curSettings.reducedMotion) {
        tShake2 = window.setTimeout(() => {
          setScreenShake(true);
          tShake2End = window.setTimeout(() => setScreenShake(false), 260);
        }, shatterAt);
      }
      const tClear = window.setTimeout(() => setProjectileState(null), Math.round(950 * spd));
      return () => {
        if (tShake) window.clearTimeout(tShake);
        if (tShake2) window.clearTimeout(tShake2);
        if (tShake2End) window.clearTimeout(tShake2End);
        window.clearTimeout(tClear);
      };
    }

    if (kind === 'switch') {
      const mIdx = curMySlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      const oIdx = curOppSlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      const isMine = mIdx >= 0;
      const pos = isMine ? slotPos('my', mIdx, curMySlots.length) : slotPos('opp', Math.max(0, oIdx), curOppSlots.length);
      playSfx('switch');
      setProjectileState({
        phase: 'switch',
        direction: isMine ? 'to-opp' : 'to-my',
        moveType: 'Electric',
        moveName: 'Send Out',
        startX: pos.x,
        startY: pos.y,
      });
      const tClear = window.setTimeout(() => setProjectileState(null), Math.round(720 * spd));
      return () => window.clearTimeout(tClear);
    }

    if (kind === 'stat') {
      playSfx(activeLogMessage.meta?.dir === 'down' ? 'stat-down' : 'stat-up');
      return;
    }

    if (kind === 'heal') {
      const mIdx = curMySlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      const oIdx = curOppSlots.findIndex((s) => s.mon.instanceId === activeLogMessage.meta?.id);
      if (mIdx >= 0 || oIdx >= 0) {
        const isMine = mIdx >= 0;
        const pos = isMine ? slotPos('my', mIdx, curMySlots.length) : slotPos('opp', Math.max(0, oIdx), curOppSlots.length);
        playSfx('heal');
        setProjectileState({
          phase: 'heal',
          direction: isMine ? 'to-opp' : 'to-my',
          moveType: 'Grass',
          moveName: 'Restore HP',
          startX: pos.x,
          startY: pos.y,
        });
        const tClear = window.setTimeout(() => setProjectileState(null), Math.round(780 * spd));
        return () => window.clearTimeout(tClear);
      }
      playSfx('heal');
      return;
    }

    if (kind === 'field') {
      const lower = txt.toLowerCase();
      let fieldKind = '';
      let label = '';
      if (lower.includes('rain began') || lower.includes('started to rain')) { fieldKind = 'rain'; label = 'HEAVY RAIN'; }
      else if (lower.includes('sunlight turned harsh')) { fieldKind = 'sun'; label = 'HARSH SUNLIGHT'; }
      else if (lower.includes('sandstorm kicked up') || lower.includes('sandstorm brewed')) { fieldKind = 'sand'; label = 'SANDSTORM'; }
      else if (lower.includes('started to snow')) { fieldKind = 'snow'; label = 'SNOWFALL'; }
      else if (lower.includes('electric current ran')) { fieldKind = 'electric'; label = 'ELECTRIC TERRAIN'; }
      else if (lower.includes('turned grassy')) { fieldKind = 'grassy'; label = 'GRASSY TERRAIN'; }
      else if (lower.includes('got weird')) { fieldKind = 'psychic'; label = 'PSYCHIC TERRAIN'; }
      else if (lower.includes('mist swirled')) { fieldKind = 'misty'; label = 'MISTY TERRAIN'; }
      if (fieldKind) {
        playSfx('status');
        setProjectileState({
          phase: 'field',
          direction: 'to-opp',
          moveType: 'Normal',
          moveName: label,
          fieldKind,
        });
        const tClear = window.setTimeout(() => setProjectileState(null), Math.round(820 * spd));
        return () => window.clearTimeout(tClear);
      }
      return;
    }

    if (kind === 'faint' || txt.includes(' fainted')) {
      playSfx('faint');
      const faintMon = [...curMySlots, ...curOppSlots]
        .map((s) => s.mon)
        .find((m) => (activeLogMessage.meta?.id ? m.instanceId === activeLogMessage.meta.id : txt.includes(`${m.nickname} fainted`)));
      if (faintMon) {
        const fid = faintMon.instanceId;
        const tHide = window.setTimeout(() => {
          setFaintedDoneIds((prev) => new Set(prev).add(fid));
        }, Math.round(920 * spd));
        return () => window.clearTimeout(tHide);
      }
      return;
    }

    const isMoveUsed = txt.includes(' used ') || kind === 'move';
    if (isMoveUsed) {
      const myIdx = curMySlots.findIndex((s) => (activeLogMessage.meta?.id ? s.mon.instanceId === activeLogMessage.meta.id : txt.startsWith(s.mon.nickname)));
      const oppIdx = curOppSlots.findIndex((s) => (activeLogMessage.meta?.id ? s.mon.instanceId === activeLogMessage.meta.id : txt.startsWith(s.mon.nickname)));
      const isMine = myIdx >= 0 && !(oppIdx >= 0 && txt.toLowerCase().includes('opposing'));

      const rawMoveName = txt.replace(/^.*? used /, '').replace(/!.*$/, '').trim();
      const metaMoveId = activeLogMessage.meta?.moveId;
      const moveObj = (metaMoveId ? MOVES_DATABASE[metaMoveId] : undefined)
        || Object.values(MOVES_DATABASE).find((m) => m.name.toLowerCase() === rawMoveName.toLowerCase());
      const moveId = moveObj?.id || metaMoveId || '';
      const moveType = activeLogMessage.meta?.moveType || moveObj?.type || 'Normal';
      const moveName = moveObj?.name || rawMoveName || 'Attack';
      const category = (moveObj?.category || activeLogMessage.meta?.category || 'Special') as ProjectileState['category'];
      const isStatusMove = category === 'Status';
      const isContact = moveObj ? makesContact(moveObj) : category === 'Physical';

      const start = isMine
        ? slotPos('my', Math.max(0, myIdx), curMySlots.length)
        : slotPos('opp', Math.max(0, oppIdx), curOppSlots.length);

      // Resolve exact target coords from meta.targetIds (handling Singles, Doubles, Spread, Allies & Self)
      const metaTargets = activeLogMessage.meta?.targetIds;
      let resolvedTargets: TargetCoord[] = [];
      let primaryTargetId: string | null = null;
      if (metaTargets && metaTargets.length > 0) {
        metaTargets.forEach((tid) => {
          const mSlot = curMySlots.findIndex((s) => s.mon.instanceId === tid);
          if (mSlot >= 0) {
            resolvedTargets.push(slotPos('my', mSlot, curMySlots.length));
            if (!primaryTargetId) primaryTargetId = tid;
            return;
          }
          const oSlot = curOppSlots.findIndex((s) => s.mon.instanceId === tid);
          if (oSlot >= 0) {
            resolvedTargets.push(slotPos('opp', oSlot, curOppSlots.length));
            if (!primaryTargetId) primaryTargetId = tid;
          }
        });
      }
      if (resolvedTargets.length === 0) {
        const targetList = isMine ? curOppSlots : curMySlots;
        const tIdx = Math.max(0, targetList.findIndex((s) => s.mon.currentHp > 0));
        resolvedTargets = [slotPos(isMine ? 'opp' : 'my', tIdx, targetList.length)];
        primaryTargetId = targetList[tIdx]?.mon.instanceId || null;
      }

      if (primaryTargetId) lastMoveTargetIdRef.current = primaryTargetId;

      const end = resolvedTargets[0];
      const base: ProjectileState = {
        phase: 'charge',
        direction: isMine ? 'to-opp' : 'to-my',
        moveId,
        moveType,
        moveName,
        category,
        isContact,
        startX: start.x,
        startY: start.y,
        endX: end.x,
        endY: end.y,
        targets: resolvedTargets,
      };

      setProjectileState(base);
      const timers: number[] = [];

      const isShield = PROTECT_MOVE_IDS.has(moveId);
      const isTargetedStatus = ['will_o_wisp', 'thunder_wave', 'toxic', 'sleep_powder', 'spore', 'hypnosis', 'yawn', 'taunt', 'encore', 'disable', 'strength_sap', 'parting_shot'].includes(moveId);

      if (isStatusMove && !isTargetedStatus) {
        playSfx(isShield ? 'shield' : 'status');
        timers.push(window.setTimeout(() => setProjectileState(null), Math.round(780 * spd)));
      } else if (isStatusMove && isTargetedStatus) {
        playSfx('charge');
        timers.push(window.setTimeout(() => {
          playSfx('launch');
          setProjectileState({ ...base, phase: 'flight' });
        }, Math.round(160 * spd)));
        timers.push(window.setTimeout(() => {
          playSfx('status');
          setProjectileState({ ...base, phase: 'impact' });
        }, Math.round(480 * spd)));
        timers.push(window.setTimeout(() => setProjectileState(null), Math.round(900 * spd)));
      } else {
        playSfx('charge');
        const flightAt = Math.round(150 * spd);
        const impactAt = Math.round((isContact ? 420 : 500) * spd);
        timers.push(window.setTimeout(() => {
          playSfx('launch');
          setProjectileState({ ...base, phase: 'flight' });
        }, flightAt));
        timers.push(window.setTimeout(() => {
          playSfx('hit');
          if (curSettings.screenShake && !curSettings.reducedMotion) setScreenShake(true);
          if (primaryTargetId) setImpactFlashId(primaryTargetId);
          setProjectileState({ ...base, phase: 'impact' });
        }, impactAt));
        timers.push(window.setTimeout(() => {
          setScreenShake(false);
          setImpactFlashId(null);
        }, impactAt + Math.round(320 * spd)));
        timers.push(window.setTimeout(() => setProjectileState(null), impactAt + Math.round(540 * spd)));
      }
      return () => timers.forEach((t) => window.clearTimeout(t));
    } else if (txt.includes('super effective') || txt.includes('extremely effective')) {
      playSfx('hit-super');
    } else if (txt.includes('not very effective')) {
      playSfx('hit-resist');
    }
  }, [activeLogMessage]);

  /** True while the current log line is this Pokémon's faint message (plays the KO animation). */
  const isFaintingNow = (mon: ActivePokemonState) =>
    !!activeLogMessage && (
      (activeLogMessage.meta?.kind === 'faint' && activeLogMessage.meta.id === mon.instanceId) ||
      (!activeLogMessage.meta?.id && activeLogMessage.text.includes(`${mon.nickname} fainted`))
    );

  const getStatLabel = (msgText?: string, metaStat?: string): string => {
    if (metaStat && STAT_LABEL[metaStat]) return STAT_LABEL[metaStat];
    if (metaStat) return metaStat;
    if (!msgText) return 'STAT';
    if (msgText.includes('Sp. Atk')) return 'Sp. Atk';
    if (msgText.includes('Sp. Def')) return 'Sp. Def';
    if (msgText.includes('Attack')) return 'Attack';
    if (msgText.includes('Defense')) return 'Defense';
    if (msgText.includes('Speed')) return 'Speed';
    if (msgText.includes('Accuracy')) return 'Accuracy';
    if (msgText.includes('Evasion')) return 'Evasiveness';
    return 'STAT';
  };

  const renderMonSlot = (side: 'my' | 'opp', idx: number, slotPosIdx: number, count: number, mon: ActivePokemonState) => {
    const fainting = isFaintingNow(mon);
    if (mon.currentHp <= 0 && !fainting && faintedDoneIds.has(mon.instanceId)) return null;
    const isActor = side === 'my' && canChoose && slotPosIdx === selectedActorIndex;
    const isAttacker = !!activeLogMessage && activeLogMessage.text.startsWith(mon.nickname) && activeLogMessage.text.includes(' used ');
    const hit = !fainting && (
      impactFlashId === mon.instanceId ||
      (!!activeLogMessage && (activeLogMessage.meta?.kind === 'damage' || / took .*damage|lost .*HP|was hit/.test(activeLogMessage.text)) && (activeLogMessage.meta?.id ? activeLogMessage.meta.id === mon.instanceId : activeLogMessage.text.includes(mon.nickname)))
    );
    const logMeta = activeLogMessage?.meta;
    const logText = activeLogMessage?.text ?? '';
    const logTextLower = logText.toLowerCase();
    const hasMetaId = Boolean(logMeta?.id);
    const statTargetMatches =
      Boolean(activeLogMessage) &&
      (hasMetaId ? logMeta?.id === mon.instanceId : logText.includes(mon.nickname));
    const isProtectiveOrNonStatText =
      logTextLower.includes('prevent') ||
      logTextLower.includes("won't go") ||
      logTextLower.includes('immune') ||
      logTextLower.includes('protected') ||
      logTextLower.includes('restored') ||
      logTextLower.includes('fell asleep') ||
      logTextLower.includes('fell for') ||
      logTextLower.includes('perish count') ||
      logTextLower.includes('helping hand');
    const canInferStatFromText =
      statTargetMatches &&
      !logMeta?.kind &&
      !isProtectiveOrNonStatText;

    const rawStatDrop =
      !fainting &&
      statTargetMatches &&
      (logMeta?.kind === 'stat'
        ? logMeta.dir === 'down'
        : canInferStatFromText &&
          (logTextLower.includes('dropped') ||
            logTextLower.includes('fell') ||
            logTextLower.includes('lowered')));
    const rawStatRaise =
      !fainting &&
      statTargetMatches &&
      (logMeta?.kind === 'stat'
        ? logMeta.dir === 'up'
        : canInferStatFromText &&
          (logTextLower.includes('rose') ||
            logTextLower.includes('raised') ||
            logTextLower.includes('boosted')));
    const statRaise = rawStatRaise;
    const statDrop = rawStatDrop && !statRaise;
    const statLabel = getStatLabel(activeLogMessage?.text, activeLogMessage?.meta?.stat);
    const statDelta =
      typeof logMeta?.amount === 'number' && logMeta.amount > 0
        ? logMeta.amount
        : logTextLower.includes('drastically')
          ? 3
          : logTextLower.includes('sharply')
            ? 2
            : logTextLower.includes('by 1 stage')
              ? 1
              : null;
    const x = side === 'opp'
      ? (count > 1 ? (slotPosIdx === 0 ? 54 : 72) : 63)
      : (count > 1 ? (slotPosIdx === 0 ? 24 : 46) : 36);
    const top = side === 'opp' ? '47%' : '80%';

    const isEntering = activeLogMessage?.meta?.kind === 'switch' && activeLogMessage.meta.id === mon.instanceId;
    const isMegaNow = activeLogMessage?.meta?.kind === 'mega' && activeLogMessage.meta.id === mon.instanceId;
    const isHealingNow = activeLogMessage?.meta?.kind === 'heal' && activeLogMessage.meta.id === mon.instanceId;
    const healAmt = isHealingNow ? activeLogMessage?.meta?.amount : undefined;
    const isDmgThisMon = activeLogMessage?.meta?.kind === 'damage' && (
      activeLogMessage.meta.id === mon.instanceId ||
      (!activeLogMessage.meta.id && activeLogMessage.text.startsWith(mon.nickname))
    );
    const dmgAmt = isDmgThisMon ? activeLogMessage?.meta?.amount : undefined;
    const dmgEff = isDmgThisMon ? activeLogMessage?.meta?.eff : undefined;
    const dmgCrit = isDmgThisMon ? activeLogMessage?.meta?.isCrit : undefined;
    const hitSuper = hit && ((dmgEff !== undefined && dmgEff >= 2) || !!dmgCrit);

    const allowAllyTarget = isDoubles && !!targetModalMove && canTargetDoublesAlly(targetModalMove.id);
    const allowEnemyTarget = !!targetModalMove && (targetModalMove.target === 'SingleEnemy' || !allowAllyTarget);
    const isTargetableEnemy = side === 'opp' && allowEnemyTarget && mon.currentHp > 0 && !fainting;
    const isTargetableAlly =
      side === 'my' &&
      allowAllyTarget &&
      mon.currentHp > 0 &&
      !fainting &&
      mon.instanceId !== currentActorPkmn?.instanceId;
    const isTargetable = isTargetableEnemy || isTargetableAlly;
    const isMegaZ = !!mon.isMegaEvolved && mon.nickname.endsWith(' Z');
    const activeCombo = comboFx && comboFx.targetId === mon.instanceId ? comboFx : null;
    const activeSubCue = subCue && subCue.targetId === mon.instanceId ? subCue : null;
    const showSubDoll = (mon.substituteHp ?? 0) > 0 || activeSubCue?.kind === 'shatter';

    return (
      <div
        key={`${side}-${idx}`}
        className={`bv-mon bv-mon-${side} ${fainting ? 'fainting' : ''} ${isEntering ? 'entering' : ''} ${isMegaNow ? 'mega-transforming' : ''} ${isActor && isDoubles ? 'actor' : ''} ${isAttacker ? 'attacking' : ''} ${hit ? 'hit' : ''} ${hitSuper ? 'hit-super' : ''} ${statDrop ? 'stat-drop' : ''} ${statRaise ? 'stat-raise' : ''} ${mon.isMegaEvolved ? 'mega-evolved' : ''} ${isMegaZ ? 'mega-z' : ''} ${isTargetable ? 'targetable' : ''} ${isTargetableAlly ? 'targetable-ally' : ''}`}
        style={{ left: `${x}%`, top }}
        onClick={
          isTargetable
            ? () => {
                playSfx('select');
                onTargetConfirm(slotPosIdx, isTargetableAlly);
              }
            : undefined
        }
        title={
          isTargetable
            ? `Click to target ${isTargetableAlly ? 'ally ' : ''}${mon.nickname} with ${targetModalMove?.name}`
            : undefined
        }
      >
        {isTargetable && <div className={`bv-target-reticle ${isTargetableAlly ? 'ally' : ''}`} aria-hidden />}
        {mon.isMegaEvolved && <div className="bv-mega-aura" aria-hidden />}
        <MonSprite mon={mon} back={side === 'my'} className="bv-sprite" />
        <div className="bv-shadow" />
        {mon.isProtecting && (
          <div className={`bv-protect-bubble ${mon.protectType || 'protect'}`} aria-hidden />
        )}
        {showSubDoll && (
          <div
            className={`bv-sub-doll ${activeSubCue ? `sub-${activeSubCue.kind}` : ''}`}
            title="Substitute Active"
            aria-hidden
          >
            🧸
          </div>
        )}
        {mon.status && !fainting && (
          <div className={`bv-status-fx st-${mon.status.toLowerCase()}`} aria-hidden>
            <span /><span /><span />
          </div>
        )}
        {activeCombo && (
          <div
            className="bv-combo-pop"
            key={`${activeCombo.key}-${activeCombo.current}`}
            aria-hidden
          >
            <span className="bv-combo-count">×{activeCombo.current}</span>
            <span className="bv-combo-sub">
              {activeCombo.current === activeCombo.total ? 'HITS!' : 'COMBO'}
            </span>
          </div>
        )}
        {isHealingNow && (
          <div className="bv-heal-pop" key={`${activeLogMessage?.text}-${healAmt ?? 'h'}`}>
            <span>{typeof healAmt === 'number' && healAmt > 0 ? `+${healAmt} HP` : '+HP'}</span>
          </div>
        )}
        {isDmgThisMon && typeof dmgAmt === 'number' && dmgAmt > 0 && (
          <div className={`bv-dmg-pop ${dmgEff && dmgEff >= 2 ? 'super' : dmgEff && dmgEff < 1 ? 'resist' : ''}`} key={`${activeLogMessage?.text}-${dmgAmt}`}>
            {dmgCrit && <span className="bv-dmg-crit">CRITICAL!</span>}
            <span className="bv-dmg-num">-{dmgAmt}</span>
            {dmgEff && dmgEff >= 2 ? (
              <span className="bv-dmg-eff">SUPER EFFECTIVE!</span>
            ) : dmgEff && dmgEff > 0 && dmgEff < 1 ? (
              <span className="bv-dmg-eff">NOT VERY EFFECTIVE</span>
            ) : null}
          </div>
        )}
        {(statDrop || statRaise) && (
          <div
            key={`stat-${statDrop ? 'down' : 'up'}-${activeLogMessage?.text}`}
            className={`bv-stat-fx ${statDrop ? 'down' : 'up'}`}
            aria-hidden="true"
          >
            <div className="bv-stat-arrows">
              <StatChevronIcon dir={statDrop ? 'down' : 'up'} className="bv-stat-chev" />
              <StatChevronIcon dir={statDrop ? 'down' : 'up'} className="bv-stat-chev" />
              <StatChevronIcon dir={statDrop ? 'down' : 'up'} className="bv-stat-chev" />
            </div>
            <div className="bv-stat-badge">
              <span>{statLabel}</span>
              {statDelta !== null && (
                <span className="bv-stat-delta">{statDrop ? `-${statDelta}` : `+${statDelta}`}</span>
              )}
              <StatBadgeArrow dir={statDrop ? 'down' : 'up'} />
            </div>
          </div>
        )}
      </div>
    );
  };

  const mySideTags: string[] = [];
  const oppSideTags: string[] = [];
  if (fieldConditions.tailwindTeam1) mySideTags.push(`💨 Tailwind ${fieldConditions.tailwindTeam1}t`);
  if (fieldConditions.reflectTeam1) mySideTags.push(`🧱 Reflect ${fieldConditions.reflectTeam1}t`);
  if (fieldConditions.lightScreenTeam1) mySideTags.push(`✨ Screen ${fieldConditions.lightScreenTeam1}t`);
  if (fieldConditions.auroraVeilTeam1) mySideTags.push(`❄️ Veil ${fieldConditions.auroraVeilTeam1}t`);
  if (fieldConditions.stealthRockTeam1) mySideTags.push(`🪨 Rocks`);
  if (fieldConditions.toxicSpikesTeam1) mySideTags.push(`☠️ T-Spikes×${fieldConditions.toxicSpikesTeam1}`);

  if (fieldConditions.tailwindTeam2) oppSideTags.push(`💨 Tailwind ${fieldConditions.tailwindTeam2}t`);
  if (fieldConditions.reflectTeam2) oppSideTags.push(`🧱 Reflect ${fieldConditions.reflectTeam2}t`);
  if (fieldConditions.lightScreenTeam2) oppSideTags.push(`✨ Screen ${fieldConditions.lightScreenTeam2}t`);
  if (fieldConditions.auroraVeilTeam2) oppSideTags.push(`❄️ Veil ${fieldConditions.auroraVeilTeam2}t`);
  if (fieldConditions.stealthRockTeam2) oppSideTags.push(`🪨 Rocks`);
  if (fieldConditions.toxicSpikesTeam2) oppSideTags.push(`☠️ T-Spikes×${fieldConditions.toxicSpikesTeam2}`);

  return (
    <div className={`bv-root ${arenaTint}`}>
      {/* ---------- Stable Stadium Arena Viewport ---------- */}
      <div className={`bv-camera-rig ${screenShake ? 'shake' : ''}`}>
        {/* Arena Stage */}
        <div className="bv-stage" aria-hidden>
          <div className="ar-backdrop" style={{ backgroundImage: `url(${currentArena.file})` }} />
          <div className="ar-overlay" />
          {oppSlots.map(({ idx }, n) => {
            const x = oppSlots.length > 1 ? (n === 0 ? 54 : 72) : 63;
            return (
              <div
                key={`pad-opp-${idx}`}
                className={`ar-pad ar-pad-opp ${oppSlots.length > 1 ? 'doubles' : ''}`}
                style={{ left: `${x}%`, '--glow': currentArena.glow } as React.CSSProperties}
              />
            );
          })}
          {mySlots.map(({ idx, i }) => {
            const x = mySlots.length > 1 ? (i === 0 ? 24 : 46) : 36;
            return (
              <div
                key={`pad-my-${idx}`}
                className={`ar-pad ar-pad-my ${mySlots.length > 1 ? 'doubles' : ''}`}
                style={{ left: `${x}%`, '--glow': currentArena.glow } as React.CSSProperties}
              />
            );
          })}
          <TerrainLayer terrain={fieldConditions.terrain} />
        </div>

        <WeatherLayer weather={fieldConditions.weather} />

        {/* Dynamic Type-Themed Move Projectile Visual Effect */}
        {projectileState && <BattleProjectile state={projectileState} />}

        {/* ---------- 2D Showdown Animated Sprites ---------- */}
        <div className="bv-field">
          {oppSlots.map(({ idx, mon }, n) => renderMonSlot('opp', idx, n, oppSlots.length, mon))}
          {mySlots.map(({ idx, i, mon }) => renderMonSlot('my', idx, i, mySlots.length, mon))}
        </div>
      </div>

      {/* ---------- Custom Mega Evolution Cinematic Overlay ---------- */}
      {megaOverlay && (
        <MegaEvolutionOverlay
          key={megaOverlay.key}
          mon={megaOverlay.mon}
          isPlayerSide={megaOverlay.isPlayerSide}
          animSpeedFactor={megaOverlay.speedFactor}
          reducedMotion={megaOverlay.reducedMotion}
        />
      )}

      {/* ---------- Top-Left Controls: Forfeit, Options, Calc, Info, Log ---------- */}
      <div className="bv-corner">
        <button className="bv-chip bv-chip-concede" onClick={() => setConcedeOpen(true)} title="Forfeit Battle">
          <Flag size={14} /> Forfeit
        </button>
        <button className="bv-chip" onClick={() => setOptionsOpen(true)} title="Battle Options">
          <Settings size={14} /> Options
        </button>
        <button className="bv-chip" onClick={onShowCalc} title="Damage Calculator">
          <Info size={14} /> Calc
        </button>
        <button className={`bv-chip ${infoOpen ? 'active' : ''}`} onClick={() => setInfoOpen((o) => !o)} title="Field & Stat Inspector (Tab)">
          <span>Info</span>
          <kbd className="bv-kbd-hint">Tab</kbd>
        </button>
        <button className={`bv-chip ${sidebarOpen ? 'active' : ''}`} onClick={() => setSidebarOpen((o) => !o)} title="Battle Log & Chat (L)">
          <ScrollText size={14} /> Log
          <kbd className="bv-kbd-hint">L</kbd>
        </button>
      </div>

      {/* ---------- Top-Center Live Dynamic Speed-Order Strip ---------- */}
      {speedOrderEntries.length > 0 && (
        <div className="bv-speed-strip-anchor" aria-label="Live Turn Speed Order">
          <div className={`bv-speed-strip ${isTrickRoomActive ? 'trick-room' : ''}`}>
            <span
              className={`bv-speed-strip-label ${isTrickRoomActive ? 'trick-room' : ''}`}
              title={isTrickRoomActive ? 'Trick Room Active: Slowest moves first' : 'Effective Speed Order (Fastest to Slowest)'}
            >
              {isTrickRoomActive ? <Sparkles size={12} /> : <Gauge size={12} />}
              <span>{isTrickRoomActive ? 'TRICK ROOM' : 'SPEED'}</span>
            </span>
            <div className="bv-speed-strip-items">
              {speedOrderEntries.map((entry, rankIdx) => (
                <motion.div
                  key={entry.mon.instanceId}
                  layout={!reducedMotion}
                  transition={reducedMotion ? INSTANT_TRANSITION : TACTICAL_SPRING}
                  className={`bv-speed-pill ${entry.side === 'my' ? 'my' : 'opp'} ${entry.hasTailwind ? 'tailwind' : ''}`}
                  title={`${entry.mon.nickname} · Effective Speed ${entry.speed}${entry.hasTailwind ? ' (Tailwind ×2)' : ''}`}
                >
                  <span className="bv-speed-rank">{rankIdx + 1}</span>
                  <img
                    className="bv-speed-icon"
                    src={getSpriteUrls(entry.mon.species.id, entry.mon.isMegaEvolved ? entry.mon.nickname : undefined).icon}
                    alt={entry.mon.nickname}
                    draggable={false}
                    onError={(e) => {
                      const img = e.currentTarget;
                      const fb = entry.mon.activeSpriteUrl || entry.mon.species.spriteUrl;
                      if (fb && img.src !== fb) img.src = fb;
                    }}
                  />
                  <span className="bv-speed-val">{entry.speed}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- Top-Left Sub-Row Match Clock & Field Badges ---------- */}
      <div className="bv-top-center">
        <div className={`bv-timer ${urgent ? 'urgent-pulse' : ''}`}>
          <span className="bv-turn-tag">TURN {turn + 1}</span>
          <span className="bv-timer-sep">·</span>
          <span>TIME</span>
          <b>{timeLeft}s</b>
        </div>
        <FieldBadge field={fieldConditions} />
      </div>

      {/* ---------- Opponent HUD (Top Right) ---------- */}
      <div className="bv-opp-hud">
        <div className="bv-opp-plates">
          {oppSlots.map(({ idx, mon }) => {
            const pct = pctOf(mon);
            return (
              <div key={`op-${idx}`} className={`bv-plate bv-plate-opp ${mon.currentHp <= 0 ? 'fainted' : ''}`}>
                <div className="bv-plate-avatar">
                  <img className="bv-plate-icon" src={getSpriteUrls(mon.species.id, mon.isMegaEvolved ? mon.nickname : undefined).icon} alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />
                </div>
                <div className="bv-plate-body">
                  <div className="bv-plate-top">
                    <span className="bv-plate-name">{mon.nickname}</span>
                    <div className="bv-plate-tags">
                      {mon.isMegaEvolved && (
                        <span
                          className={`bv-mega-tag ${mon.nickname.endsWith(' Z') ? 'mega-z' : ''}`}
                          title={mon.nickname.endsWith(' Z') ? 'Z-Mega Evolved' : 'Mega Evolved'}
                        >
                          {mon.nickname.endsWith(' Z') ? 'MEGA Z' : 'MEGA'}
                        </span>
                      )}
                      {mon.status && <span className={`bv-status-tag bv-status-${mon.status.toLowerCase()}`}>{mon.status.toUpperCase().slice(0, 3)}</span>}
                    </div>
                  </div>
                  <div className="bv-hp-row">
                    <div className="bv-hp">
                      <div className="bv-hp-trail" style={{ width: `${pct}%` }} />
                      <div className={`bv-hp-fill ${hpBand(pct)}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="bv-hp-pct">{pct}<small>%</small></span>
                  </div>
                  <StatStagePills mon={mon} reducedMotion={reducedMotion} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="bv-opp-balls"><PartyBalls team={opponentTeamState} /></div>
        {oppSideTags.length > 0 && (
          <div className="bv-side-tags">
            {oppSideTags.map((tag) => <span key={tag} className="bv-side-tag opp">{tag}</span>)}
          </div>
        )}
      </div>

      {/* Urgent Timer Pulse Center Alert */}
      {urgent && <div className="bv-urgent" key={timeLeft}>{timeLeft}</div>}

      {/* ---------- Battle Info Modal ---------- */}
      <BattleInfoModal
        isOpen={infoOpen}
        onClose={() => setInfoOpen(false)}
        mySlots={mySlots}
        oppSlots={oppSlots}
        fieldConditions={fieldConditions}
        timeLeft={timeLeft}
        turn={turn}
        mySide={mySide as 1 | 2}
      />

      {/* ---------- Options Slide-Out & Concede Confirmation Modal ---------- */}
      <BattleOptionsModal
        isOptionsOpen={optionsOpen}
        onCloseOptions={() => setOptionsOpen(false)}
        isConcedeOpen={concedeOpen}
        onOpenConcede={() => setConcedeOpen(true)}
        onCloseConcede={() => setConcedeOpen(false)}
        onConfirmConcede={onConcede}
        onShowCalc={onShowCalc}
        onExit={onExit}
      />

      {/* ---------- Collapsible Right Sidebar (Log & Chat) ---------- */}
      <BattleSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        turn={turn}
        battleLog={props.battleLog}
        isMultiplayer={roomId !== 'LOCAL_SOLO'}
        opponentName={opponentName}
      />

      {/* ---------- Player HUD (Bottom Left) ---------- */}
      <div className="bv-my-hud">
        {mySideTags.length > 0 && (
          <div className="bv-side-tags">
            {mySideTags.map((tag) => <span key={tag} className="bv-side-tag my">{tag}</span>)}
          </div>
        )}
        <PartyBalls team={myTeamState} />
        <div className="bv-my-plates">
          {mySlots.map(({ idx, mon }) => {
            const pct = pctOf(mon);
            const isActor = canChoose && mon && mon.instanceId === currentActorPkmn?.instanceId;
            return (
              <div key={`mp-${idx}`} className={`bv-plate bv-plate-my ${isActor ? 'actor' : ''} ${mon.currentHp <= 0 ? 'fainted' : ''}`}>
                <div className="bv-plate-avatar">
                  <img className="bv-plate-icon" src={getSpriteUrls(mon.species.id, mon.isMegaEvolved ? mon.nickname : undefined).icon} alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />
                </div>
                <div className="bv-plate-body">
                  <div className="bv-plate-top">
                    <span className="bv-plate-name">{mon.nickname}</span>
                    <div className="bv-plate-tags">
                      {mon.isMegaEvolved && (
                        <span
                          className={`bv-mega-tag ${mon.nickname.endsWith(' Z') ? 'mega-z' : ''}`}
                          title={mon.nickname.endsWith(' Z') ? 'Z-Mega Evolved' : 'Mega Evolved'}
                        >
                          {mon.nickname.endsWith(' Z') ? 'MEGA Z' : 'MEGA'}
                        </span>
                      )}
                      {mon.status && <span className={`bv-status-tag bv-status-${mon.status.toLowerCase()}`}>{mon.status.toUpperCase().slice(0, 3)}</span>}
                    </div>
                  </div>
                  <div className="bv-hp-row">
                    <div className="bv-hp">
                      <div className="bv-hp-trail" style={{ width: `${pct}%` }} />
                      <div className={`bv-hp-fill ${hpBand(pct)}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="bv-hp-pct">{pct}<small>%</small></span>
                  </div>
                  <div className="bv-plate-bottom-row">
                    <StatStagePills mon={mon} reducedMotion={reducedMotion} />
                    <div className="bv-hp-num"><b>{mon.currentHp}</b><span> / {mon.maxStats.hp}</span></div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------- Ability Announcement Side Bar (Real-Game Cut-In Style) ---------- */}
      {activeLogMessage?.meta?.kind === 'ability' ? (() => {
        const allFieldMons = [...mySlots, ...oppSlots].map((s) => s.mon);
        const metaId = activeLogMessage.meta?.id;
        const triggerMon =
          (metaId ? allFieldMons.find((m) => m.instanceId === metaId) : undefined) ||
          allFieldMons.find((m) => activeLogMessage.text.includes(m.nickname));
        const isMine = triggerMon
          ? mySlots.some((s) => s.mon.instanceId === triggerMon.instanceId)
          : !activeLogMessage.text.toLowerCase().includes('opposing');
        const abilityDisplayName =
          triggerMon?.ability ||
          activeLogMessage.text
            .replace(/^[^\s']+'s\s+/i, '')
            .replace(/!.*$/, '')
            .trim();
        const primaryType = (triggerMon?.activeTypes || triggerMon?.species.types || ['Normal'])[0];
        const typeColor = TYPE_COLORS[primaryType] || (isMine ? '#38bdf8' : '#fb7185');
        const spriteUrls = triggerMon
          ? getSpriteUrls(triggerMon.species.id, triggerMon.isMegaEvolved ? triggerMon.nickname : undefined)
          : null;
        return (
          <div
            className={`bv-ability-banner ${isMine ? 'mine' : 'theirs'}`}
            style={{ ['--ab-type' as string]: typeColor }}
            key={`${metaId || 'ab'}-${activeLogMessage.text}`}
          >
            <div className="bv-ability-sheen" aria-hidden />
            {triggerMon && spriteUrls && (
              <div className="bv-ability-portrait">
                <img
                  src={spriteUrls.front}
                  alt={triggerMon.nickname}
                  className="bv-ability-sprite"
                  onError={(e) => {
                    const img = e.currentTarget;
                    const fb = triggerMon.activeSpriteUrl || triggerMon.species.spriteUrl;
                    if (fb && img.src !== fb) img.src = fb;
                  }}
                />
              </div>
            )}
            <div className="bv-ability-text">
              <div className="bv-ability-meta">
                <span className="bv-ability-name">{triggerMon?.nickname || 'Pokémon'}</span>
                <span className="bv-ability-tag">ABILITY</span>
              </div>
              <span className="bv-ability-ability">{abilityDisplayName}</span>
            </div>
          </div>
        );
      })() : null}

      {/* ---------- Floating Action Text Pop-Up (Compact & Brief) ---------- */}
      {logText && activeLogMessage?.meta?.kind !== 'ability' && (
        <div className="bv-action-popup" key={logText}>
          <p>{logText}</p>
        </div>
      )}

      {/* ---------- Command Area (Bottom Right) ---------- */}
      {canChoose && currentActorPkmn && (
        <div className="bv-commands">
          <AnimatePresence mode="wait" initial={false}>
            {panel === 'MAIN' && (
              <motion.div
                key="panel-main"
                className="bv-main-panel"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.985 }}
                transition={{ duration: reducedMotion ? 0.01 : 0.2, ease: GLIDE_EASE }}
              >
                <div className="bv-cmd-top-row">
                  {actorMegaForm && (
                    <button
                      type="button"
                      aria-pressed={isMegaChecked}
                      onClick={() => { playSfx('select'); onToggleMega(); }}
                      className={`bv-mega-badge ${isMegaChecked ? 'on' : ''}`}
                    >
                      <span className="bv-mega-orb" aria-hidden>
                        <span className="bv-mega-orb-ring" />
                        <span className="bv-mega-icon">🧬</span>
                      </span>
                      <span>{isMegaChecked ? `Mega Ready (${actorMegaForm.megaName})` : 'Mega Evolve'}</span>
                      <kbd className="bv-kbd-hint">M</kbd>
                    </button>
                  )}
                  {selectedActorIndex > 0 && (
                    <button type="button" onClick={onUndoAction} className="bv-back-pill">
                      <ArrowLeft size={14} /> Back
                    </button>
                  )}
                </div>
                <div className="bv-cmd-bar">
                  <button type="button" className="bv-action-btn bv-act-fight" onClick={() => { playSfx('select'); setPanel('FIGHT'); }}>
                    <div className="bv-act-icon-wrap">
                      <FightGlyph />
                    </div>
                    <div className="bv-act-label">
                      <span className="bv-act-title">FIGHT</span>
                      <span className="bv-act-sub">4 Moves</span>
                    </div>
                    <kbd className="bv-kbd-hint bv-kbd-action">F</kbd>
                  </button>
                  <button type="button" className="bv-action-btn bv-act-poke" onClick={() => { playSfx('select'); setPanel('POKEMON'); }}>
                    <div className="bv-act-icon-wrap">
                      <PokeballIcon size={34} />
                    </div>
                    <div className="bv-act-label">
                      <span className="bv-act-title">POKÉMON</span>
                      <span className="bv-act-sub">Switch</span>
                    </div>
                    <kbd className="bv-kbd-hint bv-kbd-action">S</kbd>
                  </button>
                </div>
              </motion.div>
            )}

            {panel === 'FIGHT' && (() => {
              const uniqueMoves = currentActorPkmn.moves
                .filter((item, idx, arr) => arr.findIndex((x) => x.move.id === item.move.id) === idx)
                .slice(0, 4);
              const hoveredSlot = hoveredMoveId
                ? uniqueMoves.find((item) => item.move.id === hoveredMoveId) ?? null
                : null;
              const tooltipMove = hoveredSlot?.move ?? null;
              const tooltipFlags = tooltipMove ? getMoveFlagBadges(tooltipMove) : [];
              const tooltipRestriction = tooltipMove ? getMoveRestriction(currentActorPkmn, tooltipMove.id) : null;
              const tooltipProtectChain =
                tooltipMove &&
                !tooltipRestriction?.blocked &&
                PROTECT_MOVE_IDS.has(tooltipMove.id) &&
                (currentActorPkmn.consecutiveProtectCount ?? 0) > 0
                  ? Math.max(1, Math.round(getProtectSuccessRate(currentActorPkmn.consecutiveProtectCount) * 100))
                  : null;

              return (
              <motion.div
                key="panel-fight"
                className="bv-moves-panel"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.985 }}
                transition={{ duration: reducedMotion ? 0.01 : 0.2, ease: GLIDE_EASE }}
              >
                {/* Hover / Focus Tactical Move Tooltip */}
                <div className="bv-move-tooltip-anchor" aria-live="polite">
                  <AnimatePresence>
                    {tooltipMove && (
                      <motion.div
                        key={tooltipMove.id}
                        className="bv-move-tooltip"
                        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                        transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.14, ease: GLIDE_EASE }}
                        style={{ ['--tc' as string]: TYPE_COLORS[tooltipMove.type] || '#818cf8' }}
                      >
                        <div className="bv-tooltip-top">
                          <div className="bv-tooltip-title-row">
                            <TypeBadge type={tooltipMove.type} size={18} />
                            <span className="bv-tooltip-name">{tooltipMove.name}</span>
                            <span className={`bv-cat-pill ${tooltipMove.category.toLowerCase()}`}>
                              {tooltipMove.category.toUpperCase()}
                            </span>
                          </div>
                          <div className="bv-tooltip-metrics">
                            <span>PWR <b>{tooltipMove.power > 0 ? tooltipMove.power : '—'}</b></span>
                            <span>ACC <b>{tooltipMove.accuracy > 0 && tooltipMove.accuracy <= 100 ? `${tooltipMove.accuracy}%` : '∞'}</b></span>
                            {tooltipMove.priority && tooltipMove.priority !== 0 ? (
                              <span className={`bv-tooltip-prio ${tooltipMove.priority > 0 ? 'pos' : 'neg'}`}>
                                PRIO {tooltipMove.priority > 0 ? `+${tooltipMove.priority}` : tooltipMove.priority}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {tooltipFlags.length > 0 && (
                          <div className="bv-tooltip-flags">
                            {tooltipFlags.map((flag) => (
                              <span key={flag} className="bv-tooltip-flag">{flag}</span>
                            ))}
                          </div>
                        )}
                        <p className="bv-tooltip-desc">{tooltipMove.description}</p>
                        {tooltipRestriction?.blocked && (
                          <div className="bv-tooltip-note locked">
                            Blocked: {tooltipRestriction.label}
                          </div>
                        )}
                        {tooltipProtectChain !== null && (
                          <div className="bv-tooltip-note warn">
                            Consecutive Protect chain: {tooltipProtectChain}% success rate this turn
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="bv-moves-header">
                  <span className="bv-moves-title">Choose Attack</span>
                  <div className="bv-cmd-top-row">
                    {actorMegaForm && (
                      <button
                        type="button"
                        aria-pressed={isMegaChecked}
                        onClick={() => { playSfx('select'); onToggleMega(); }}
                        className={`bv-mega-badge ${isMegaChecked ? 'on' : ''}`}
                      >
                        <span className="bv-mega-orb" aria-hidden>
                          <span className="bv-mega-orb-ring" />
                          <span className="bv-mega-icon">🧬</span>
                        </span>
                        <span>{isMegaChecked ? 'Mega ON' : 'Mega'}</span>
                        <kbd className="bv-kbd-hint">M</kbd>
                      </button>
                    )}
                    <button type="button" className="bv-moves-close" onClick={() => setPanel('MAIN')}>
                      <ArrowLeft size={14} /> Back
                      <kbd className="bv-kbd-hint">Esc</kbd>
                    </button>
                  </div>
                </div>
                <div className="bv-moves-grid">
                  {uniqueMoves.map(({ move, currentPp }, mIdx) => {
                    const ppPct = Math.round((currentPp / move.maxPp) * 100);
                    const catIcon = move.category === 'Physical' ? 'PHYS' : move.category === 'Special' ? 'SPEC' : 'STAT';
                    const effTag = getMoveCardEffectivenessTag(move);
                    const restriction = getMoveRestriction(currentActorPkmn, move.id);
                    const isProtectChain =
                      !restriction.blocked &&
                      PROTECT_MOVE_IDS.has(move.id) &&
                      (currentActorPkmn.consecutiveProtectCount ?? 0) > 0;
                    const protectPct = isProtectChain
                      ? Math.max(1, Math.round(getProtectSuccessRate(currentActorPkmn.consecutiveProtectCount) * 100))
                      : null;

                    return (
                      <div
                        key={move.id}
                        className="bv-move-card-wrap"
                        onMouseEnter={() => setHoveredMoveId(move.id)}
                        onMouseLeave={() => setHoveredMoveId((prev) => (prev === move.id ? null : prev))}
                      >
                        <button
                          type="button"
                          className={`bv-move-card ${currentPp <= 0 ? 'no-pp' : ''} ${restriction.blocked ? 'is-locked' : ''}`}
                          disabled={restriction.blocked}
                          onFocus={() => setHoveredMoveId(move.id)}
                          onBlur={() => setHoveredMoveId((prev) => (prev === move.id ? null : prev))}
                          onClick={() => {
                            if (restriction.blocked) return;
                            onSelectMove(move);
                          }}
                          style={{ ['--tc' as string]: TYPE_COLORS[move.type] || '#888' }}
                        >
                          <div className="bv-move-card-top">
                            <div className="bv-move-type-group">
                              <span className="bv-key-hint">{mIdx + 1}</span>
                              <TypeBadge type={move.type} size={20} />
                            </div>
                            <div className="bv-move-pills-right">
                              {restriction.blocked && restriction.label ? (
                                <span className={`bv-lock-badge reason-${restriction.reason || 'locked'}`}>
                                  {restriction.label}
                                </span>
                              ) : protectPct !== null ? (
                                <span className="bv-protect-chain-badge">
                                  {protectPct}% CHAIN
                                </span>
                              ) : (
                                effTag && <span className={`bv-eff-pill ${effTag.cls}`}>{effTag.label}</span>
                              )}
                              <span className={`bv-cat-pill ${move.category.toLowerCase()}`}>{catIcon}</span>
                            </div>
                          </div>
                          <div className="bv-move-card-name">{move.name}</div>
                          <div className="bv-move-card-bottom">
                            <div className="bv-move-card-stats">
                              <span>PWR {move.power > 0 ? move.power : '—'}</span>
                              <span>ACC {move.accuracy > 0 && move.accuracy <= 100 ? `${move.accuracy}%` : '—'}</span>
                            </div>
                            <div className="bv-move-card-pp">
                              <b>{currentPp}</b>/{move.maxPp}
                            </div>
                          </div>
                          <div className="bv-move-pp-bar">
                            <div className="bv-move-pp-fill" style={{ width: `${ppPct}%` }} />
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
              );
            })()}
          </AnimatePresence>
        </div>
      )}

      {/* ---------- Switch / Summary Screen ---------- */}
      <AnimatePresence>
        {panel === 'POKEMON' && (
          <SwitchScreen
            myTeamState={myTeamState}
            myActiveIndices={myActiveIndices}
            opponentTeamState={opponentTeamState}
            revealedOppIds={revealedOppIds}
            opponentName={opponentName}
            timeLeft={timeLeft}
            canSwitch={canChoose}
            onSelectSwitch={(idx) => { setPanel('MAIN'); onSelectSwitch(idx); }}
            onBack={() => setPanel('MAIN')}
          />
        )}
      </AnimatePresence>

      {/* ---------- Custom Target Selection Element (Clean 2D Mini-Sprites + Doubles Ally Targeting) ---------- */}
      <AnimatePresence>
        {targetModalMove && (() => {
          const allowAlly = isDoubles && canTargetDoublesAlly(targetModalMove.id);
          const allowEnemies = targetModalMove.target === 'SingleEnemy' || !allowAlly;
          const allyBadgeText = ALLY_HEAL_MOVE_IDS.has(targetModalMove.id) ? 'ALLY · HEAL' : 'ALLY · SUPPORT';
          const allyTargets = allowAlly
            ? myActiveIndices
                .map((idx, slot) => ({ idx, slot, mon: myTeamState[idx] }))
                .filter(
                  (entry) =>
                    entry.mon &&
                    entry.mon.currentHp > 0 &&
                    !entry.mon.isFainted &&
                    entry.mon.instanceId !== currentActorPkmn?.instanceId
                )
            : [];

          return (
            <motion.div
              key="bv-targets-panel"
              className="bv-targets"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
              transition={{ duration: reducedMotion ? 0.01 : 0.2, ease: GLIDE_EASE }}
            >
              <div className="bv-targets-header">
                <span className="bv-targets-title">Target: {targetModalMove.name}</span>
                <button type="button" className="bv-moves-close" onClick={onCancelTarget}>
                  <ArrowLeft size={14} /> Back
                  <kbd className="bv-kbd-hint">Esc</kbd>
                </button>
              </div>
              {allowEnemies && oppActiveIndices.map((idx, slot) => {
                const m = opponentTeamState[idx];
                if (!m || m.currentHp <= 0) return null;
                const pct = pctOf(m);
                const band = hpBand(pct);
                const effTag = targetModalMove ? getMoveEffectivenessTag(targetModalMove, m) : null;
                return (
                  <button key={`t-${idx}`} type="button" className="bv-target" onClick={() => onTargetConfirm(slot, false)}>
                    <div className="bv-target-sprite-wrap">
                      <img src={getSpriteUrls(m.species.id, m.isMegaEvolved ? m.nickname : undefined).icon} alt={m.nickname} />
                    </div>
                    <div className="bv-target-info">
                      <div className="bv-target-top-row">
                        <div className="bv-target-name">{m.nickname}</div>
                        {effTag && <span className={`bv-eff-pill ${effTag.cls}`}>{effTag.label}</span>}
                      </div>
                      <div className="bv-target-hp-row">
                        <div className="bv-target-hp-bar">
                          <div className="bv-hp-trail" style={{ width: `${pct}%` }} />
                          <div className={`bv-hp-fill ${band}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="bv-target-hp-pct">{pct}%</span>
                      </div>
                    </div>
                  </button>
                );
              })}
              {allyTargets.map(({ idx, slot, mon: ally }) => {
                const pct = pctOf(ally);
                const band = hpBand(pct);
                return (
                  <button
                    key={`ally-t-${idx}`}
                    type="button"
                    className="bv-target ally-target"
                    onClick={() => onTargetConfirm(slot, true)}
                  >
                    <div className="bv-target-sprite-wrap ally">
                      <img src={getSpriteUrls(ally.species.id, ally.isMegaEvolved ? ally.nickname : undefined).icon} alt={ally.nickname} />
                    </div>
                    <div className="bv-target-info">
                      <div className="bv-target-top-row">
                        <div className="bv-target-name">{ally.nickname}</div>
                        <span className="bv-ally-pill">{allyBadgeText}</span>
                      </div>
                      <div className="bv-target-hp-row">
                        <div className="bv-target-hp-bar">
                          <div className="bv-hp-trail" style={{ width: `${pct}%` }} />
                          <div className={`bv-hp-fill ${band}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="bv-target-hp-pct">{pct}%</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
};
