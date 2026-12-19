import { useState, useEffect, useRef } from 'react';
import type {
  ActivePokemonState,
  BattleAction,
  BattleFieldConditions,
  BattleFormat,
  CustomPokemon,
  Move
} from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';
import { calculateAllStats } from '../engine/statCalc';
import {
  resolveTurnCore,
  checkEntranceAbilities,
  resolveLeadEntranceAbilities,
  applyEntranceHazards,
  canTargetDoublesAlly,
  getMoveRestriction,
} from '../engine/battleEngine';
import type { LogMeta, TurnSnapshot, MonSnapshot, TurnLogEntry } from '../engine/battleEngine';
import { peerManager } from '../network/peerManager';
import type { NetworkMessage } from '../network/peerManager';
import { generateRandomCpuTeam } from '../utils/showdownParser';
import { sanitizePokemonMoves } from '../utils/sanitizePokemon';
import { BattleCalculator } from './BattleCalculator';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { TeamPreview } from '../battle/TeamPreview';
import { MatchIntro } from '../battle/MatchIntro';
import { BattleView } from '../battle/BattleView';
import { ResultScreen } from '../battle/ResultScreen';
import { BroadcastPhaseWipe } from './BroadcastLoader';
import { INSTANT_TRANSITION, MODAL_BACKDROP, MODAL_PANEL } from '../motion/presets';
import { useAppStore, animSpeedFactor } from '../app/store';
import type { CpuDifficulty } from '../app/store';
import { CPU_ARCHETYPES, buildCpuTeam, chooseCpuTurnActions, chooseCpuReplacement } from '../engine/cpuAi';


interface BattleScreenProps {
  format: BattleFormat;
  playerTeam: CustomPokemon[];
  isHost: boolean;
  roomId: string;
  onExit: () => void;
  onRematch: () => void;
  opponentTeam?: CustomPokemon[];
  opponentName?: string;
}

function pickRandomIndex(length: number): number {
  return length > 1 ? Math.floor(Math.random() * length) : 0;
}

/**
 * Reorders only non-active CPU bench slots so the best replacement chosen by
 * `chooseCpuReplacement` occupies the first living bench index (picked first by `resolveTurnCore`).
 */
function prioritizeCpuBench(
  cpuTeam: ActivePokemonState[],
  cpuActiveIndices: number[],
  playerTeam: ActivePokemonState[],
  playerActiveIndices: number[],
  difficulty: CpuDifficulty
): ActivePokemonState[] {
  const firstLivingBenchIdx = cpuTeam.findIndex(
    (p, i) => !cpuActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0
  );
  if (firstLivingBenchIdx === -1) return cpuTeam;

  const preferredIdx = chooseCpuReplacement({
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    difficulty,
  });
  if (
    preferredIdx === -1 ||
    preferredIdx === firstLivingBenchIdx ||
    cpuActiveIndices.includes(preferredIdx)
  ) {
    return cpuTeam;
  }

  const reordered = [...cpuTeam];
  const tmp = reordered[firstLivingBenchIdx];
  reordered[firstLivingBenchIdx] = reordered[preferredIdx];
  reordered[preferredIdx] = tmp;
  return reordered;
}

export const BattleScreen: React.FC<BattleScreenProps> = ({
  format,
  playerTeam,
  isHost,
  roomId,
  onExit,
  onRematch,
  opponentName
}) => {
  // Convert custom team to initial active state with strict move sanitization (max 4, no duplicates)
  const initializeTeamState = (team: CustomPokemon[], prefix = '', activeCount = 2): ActivePokemonState[] => {
    return team.map((rawP, index) => {
      const p = sanitizePokemonMoves(rawP);
      const spec = POKEMON_ROSTER.find((s) => s.id === p.speciesId)!;
      const stats = calculateAllStats(p, spec);
      return {
        instanceId: prefix + p.id,
        species: spec,
        nickname: p.nickname || spec.name,
        level: p.level || 50,
        item: p.item,
        ability: p.ability,
        maxStats: stats,
        currentHp: stats.hp,
        originalEvs: p.evs,
        originalNature: p.nature,
        statStages: { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 },
        moves: p.moves.slice(0, 4).map((mId) => {
          const moveObj = MOVES_DATABASE[mId] || MOVES_DATABASE['protect'];
          return {
            move: moveObj,
            currentPp: moveObj.maxPp || moveObj.pp
          };
        }),
        isFainted: false,
        turnsOnField: index < activeCount ? 1 : 0,
        activeSpriteUrl: spec.spriteUrl
      };
    });
  };

  const requiredPicks = format === 'Singles' ? 3 : 4;
  const [phase, setPhase] = useState<'PREVIEW' | 'INTRO' | 'BATTLE'>('PREVIEW');
  const [selectedPickIds, setSelectedPickIds] = useState<string[]>([]);


  const handleTogglePick = (id: string) => {
    if (selectedPickIds.includes(id)) {
      setSelectedPickIds(selectedPickIds.filter((pId) => pId !== id));
    } else {
      if (selectedPickIds.length < requiredPicks) {
        setSelectedPickIds([...selectedPickIds, id]);
      }
    }
  };

  const [myTeamState, setMyTeamState] = useState<ActivePokemonState[]>(() =>
    initializeTeamState(
      playerTeam.length > 0 ? playerTeam.slice(0, requiredPicks) : generateRandomCpuTeam().slice(0, requiredPicks),
      'my_',
      format === 'Singles' ? 1 : 2
    )
  );

  const [opponentTeamState, setOpponentTeamState] = useState<ActivePokemonState[]>(() =>
    initializeTeamState(
      buildCpuTeam(useAppStore.getState().cpuArchetype).slice(0, requiredPicks),
      'opp_',
      format === 'Singles' ? 1 : 2
    )
  );

  // Active slots indices: Singles uses 1 slot (0), Doubles uses 2 slots (0, 1)
  const [myActiveIndices, setMyActiveIndices] = useState<number[]>(
    format === 'Singles' ? [0] : [0, 1]
  );
  const [oppActiveIndices, setOppActiveIndices] = useState<number[]>(
    format === 'Singles' ? [0] : [0, 1]
  );
  const [fieldConditions, setFieldConditions] = useState<BattleFieldConditions>({});

  // Synchronization refs for multiplayer
  const logsHold = useRef<boolean>(false);
  const introCompletedRef = useRef<boolean>(false);
  const osReducedMotion = useReducedMotion();
  const settingReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const reducedMotion = Boolean(osReducedMotion || settingReducedMotion);
  const mySubmittedMonsRef = useRef<CustomPokemon[] | null>(null);
  const oppSubmittedMonsRef = useRef<CustomPokemon[] | null>(null);
  const hostPendingActionsRef = useRef<BattleAction[] | null>(null);
  const guestPendingActionsRef = useRef<BattleAction[] | null>(null);

  const myTeamStateRef = useRef(myTeamState);
  const opponentTeamStateRef = useRef(opponentTeamState);
  const fieldConditionsRef = useRef<BattleFieldConditions>({});
  const myActiveIndicesRef = useRef(myActiveIndices);
  const oppActiveIndicesRef = useRef(oppActiveIndices);


  useEffect(() => {
    myTeamStateRef.current = myTeamState;
    opponentTeamStateRef.current = opponentTeamState;
    fieldConditionsRef.current = fieldConditions;
    myActiveIndicesRef.current = myActiveIndices;
    oppActiveIndicesRef.current = oppActiveIndices;
  }, [myTeamState, opponentTeamState, fieldConditions, myActiveIndices, oppActiveIndices]);

  const [isWaitingForOpponentTeam, setIsWaitingForOpponentTeam] = useState<boolean>(false);
  const [isWaitingForOpponentTurn, setIsWaitingForOpponentTurn] = useState<boolean>(false);

  const startBattleWithTeams = (myMons: CustomPokemon[], oppMons: CustomPokemon[]) => {
    const myPrefix = 'my_';
    const oppPrefix = 'opp_';
    const myActive = format === 'Singles' ? [0] : [0, 1];
    const oppActive = format === 'Singles' ? [0] : [0, 1];
    const initMyTeam = initializeTeamState(myMons, myPrefix, myActive.length);
    const rawOppTeam = initializeTeamState(oppMons, oppPrefix, oppActive.length);
    const initOppTeam =
      roomId === 'LOCAL_SOLO'
        ? prioritizeCpuBench(
            rawOppTeam,
            oppActive,
            initMyTeam,
            myActive,
            useAppStore.getState().cpuDifficulty
          )
        : rawOppTeam;

    setMyTeamState(initMyTeam);
    setOpponentTeamState(initOppTeam);
    setMyActiveIndices(myActive);
    setOppActiveIndices(oppActive);
    setIsWaitingForOpponentTeam(false);

    // Reset battlefield conditions, match stats, and hold logs during loading screen
    setFieldConditions({});
    fieldConditionsRef.current = {};
    setTotalDamageDealt(0);
    setPlayerKOs({});
    setOpponentKOs({});
    setMegaEvolutionsUsed(0);
    logsHold.current = true;
    logQueue.current = [];
    setActiveLogMessage(null);
    introCompletedRef.current = false;

    // Transition to short loading screen
    setPhase('INTRO');
  };

  const handleLoadingComplete = () => {
    if (introCompletedRef.current) return;
    introCompletedRef.current = true;
    setPhase('BATTLE');
    triggerEntranceAbilities();
  };

  const triggerEntranceAbilities = () => {
    logsHold.current = true;
    logQueue.current = [];
    setActiveLogMessage(null);

    setFieldConditions({});
    fieldConditionsRef.current = {};

    let currentField: BattleFieldConditions = {};
    const myLeads = myActiveIndices.map((i) => myTeamStateRef.current[i]).filter(Boolean);
    const oppLeads = oppActiveIndices.map((i) => opponentTeamStateRef.current[i]).filter(Boolean);

    // Simulate entrance abilities with cloned leads so initial battlefield view starts clean
    const hostLeads = isHost ? myLeads : oppLeads;
    const guestLeads = isHost ? oppLeads : myLeads;
    const hostLeadsCloned = hostLeads.map((p) => ({ ...p, statStages: { ...p.statStages } }));
    const guestLeadsCloned = guestLeads.map((p) => ({ ...p, statStages: { ...p.statStages } }));

    currentField = resolveLeadEntranceAbilities(hostLeadsCloned, guestLeadsCloned, currentField, addLog);

    const updatedMyLeads = isHost ? hostLeadsCloned : guestLeadsCloned;
    const updatedOppLeads = isHost ? guestLeadsCloned : hostLeadsCloned;

    setMyTeamState((prev) =>
      prev.map((p) => {
        const lead = updatedMyLeads.find((l) => l.instanceId === p.instanceId);
        return lead
          ? {
              ...p,
              statStages: { ...lead.statStages },
              itemConsumed: lead.itemConsumed,
              ability: lead.ability,
              currentHp: lead.currentHp,
            }
          : p;
      })
    );
    setOpponentTeamState((prev) =>
      prev.map((p) => {
        const lead = updatedOppLeads.find((l) => l.instanceId === p.instanceId);
        return lead
          ? {
              ...p,
              statStages: { ...lead.statStages },
              itemConsumed: lead.itemConsumed,
              ability: lead.ability,
              currentHp: lead.currentHp,
            }
          : p;
      })
    );
    setFieldConditions(currentField);
    fieldConditionsRef.current = currentField;

    addLog(`Battle started in ${format} format! Choose your moves.`);

    // Give 350ms for BattleView to mount cleanly before starting entrance animations & banners
    window.setTimeout(() => {
      logsHold.current = false;
      processLogQueue();
    }, 350);
  };

  const handleConfirmTeamSelection = (forcedPickIds?: string[]) => {
    const finalPicks = forcedPickIds || selectedPickIds;
    if (finalPicks.length < requiredPicks) return;

    if (forcedPickIds) setSelectedPickIds(forcedPickIds);

    const fullPlayerTeam = playerTeam.length > 0 ? playerTeam : generateRandomCpuTeam();
    const chosenPlayerMons = finalPicks
      .map((id) => fullPlayerTeam.find((p) => p.id === id))
      .filter(Boolean) as CustomPokemon[];

    mySubmittedMonsRef.current = chosenPlayerMons;

    if (roomId === 'LOCAL_SOLO') {
      const fullCpuTeam = buildCpuTeam(useAppStore.getState().cpuArchetype);
      const chosenCpuMons = fullCpuTeam.slice(0, requiredPicks);
      startBattleWithTeams(chosenPlayerMons, chosenCpuMons);
    } else {
      peerManager.sendMessage('TEAM_SUBMIT', { team: chosenPlayerMons });
      if (oppSubmittedMonsRef.current) {
        startBattleWithTeams(chosenPlayerMons, oppSubmittedMonsRef.current);
      } else {
        setIsWaitingForOpponentTeam(true);
      }
    }
  };

  interface FaintedSlotReplacement {
    activeSlotIndex: number;
    faintedMonName: string;
  }
  const [pendingReplacements, setPendingReplacements] = useState<FaintedSlotReplacement[]>([]);
  const [showBattleCalc, setShowBattleCalc] = useState<boolean>(false);

  // Selection state for current turn
  const [selectedActorIndex, setSelectedActorIndex] = useState<number>(0);
  const [pendingActions, setPendingActions] = useState<BattleAction[]>([]);
  const [targetModalMove, setTargetModalMove] = useState<Move | null>(null);
  const [battleLog, setBattleLog] = useState<{ text: string; meta?: LogMeta }[]>([
    { text: `Battle started in ${format} format! Choose your moves.` }
  ]);
  const [activeLogMessage, setActiveLogMessage] = useState<{ text: string; meta?: LogMeta } | null>(null);

  /**
   * Queue entry. `snap` + `asHost` replays the battlefield state captured when the log was emitted
   * (so HP drops / faints / switches play out one-by-one in speed order). `apply` runs a callback
   * when reached (used to commit the authoritative end-of-turn state after playback).
   */
  type QueuedLog = { text?: string; meta?: LogMeta; snap?: TurnSnapshot; asHost?: boolean; apply?: () => void };
  const logQueue = useRef<QueuedLog[]>([]);
  const isPlayingLogs = useRef<boolean>(false);

  const mergeSnapshot = (team: ActivePokemonState[], snaps: MonSnapshot[]) =>
    team.map((p, i) => (snaps[i] ? { ...p, ...snaps[i] } : p));

  const applySnapshot = (snap: TurnSnapshot, asHost: boolean) => {
    const mine = asHost ? snap.host : snap.guest;
    const theirs = asHost ? snap.guest : snap.host;
    setMyTeamState((prev) => mergeSnapshot(prev, mine));
    setOpponentTeamState((prev) => mergeSnapshot(prev, theirs));
    setMyActiveIndices([...(asHost ? snap.hostActive : snap.guestActive)]);
    setOppActiveIndices([...(asHost ? snap.guestActive : snap.hostActive)]);
  };

  const processLogQueue = async () => {
    if (isPlayingLogs.current || logsHold.current || logQueue.current.length === 0) return;
    isPlayingLogs.current = true;
    while (logQueue.current.length > 0) {
      if (logsHold.current) break;
      const nextLog = logQueue.current.shift();
      if (!nextLog) continue;

      if (nextLog.apply) nextLog.apply();
      if (nextLog.text === undefined) continue; // pure state-commit entry, no delay

      // Replay battlefield state at this exact moment of the turn
      if (nextLog.snap) applySnapshot(nextLog.snap, nextLog.asHost ?? true);

      // Dynamically apply field conditions (Weather & Terrain)
      if (nextLog.meta?.field) {
        setFieldConditions(nextLog.meta.field);
        fieldConditionsRef.current = nextLog.meta.field;
      }

      const entry = { text: nextLog.text, meta: nextLog.meta };
      setActiveLogMessage(entry);
      setBattleLog((prev) => [...prev, entry]);
      const spd = animSpeedFactor(useAppStore.getState().settings);
      const isFaint = nextLog.meta?.kind === 'faint' || / fainted!/.test(nextLog.text);
      const isMove = nextLog.meta?.kind === 'move';
      const isMega = nextLog.meta?.kind === 'mega';
      const baseMs = isFaint ? 1600 : isMega ? 1150 : isMove ? 1100 : 880;
      await new Promise((r) => setTimeout(r, Math.max(80, Math.round(baseMs * spd))));
    }
    setActiveLogMessage(null);
    isPlayingLogs.current = false;
  };

  const enqueue = (entry: QueuedLog) => {
    logQueue.current.push(entry);
    if (!logsHold.current) {
      processLogQueue();
    }
  };

  const addLog = (text: string, meta?: LogMeta) => enqueue({ text, meta });

  const [isTurnProcessing, setIsTurnProcessing] = useState<boolean>(false);
  const [winner, setWinner] = useState<string | null>(null);
  const recordedMatchRef = useRef<boolean>(false);

  const [isMegaChecked, setIsMegaChecked] = useState<boolean>(false);
  const [turn, setTurn] = useState<number>(0);

  useEffect(() => {
    if (!winner || recordedMatchRef.current) return;
    recordedMatchRef.current = true;
    useAppStore.getState().recordMatch(
      {
        mode: roomId === 'LOCAL_SOLO' ? 'CPU' : 'Multiplayer',
        format,
        result: winner === 'Player' ? 'Win' : 'Loss',
        turns: Math.max(1, turn),
      },
      myTeamState.map((p) => p.species.id)
    );
  }, [winner, roomId, format, turn, myTeamState]);



  const handleSelectMove = (move: Move) => {
    const hasLivingAlly = alivePlayerActiveIndices.length > 1;
    const allyTargetable = canTargetDoublesAlly(move.id);
    // In Doubles, open target picker modal for SingleEnemy moves OR ally-targetable moves when an ally is alive
    if (format === 'Doubles' && (move.target === 'SingleEnemy' || (allyTargetable && hasLivingAlly))) {
      setTargetModalMove(move);
      return;
    }

    // Default target: first opponent active slot (or ally if purely Ally-targeted)
    submitAction({
      playerId: isHost ? 'host' : 'guest',
      actorIndex: selectedActorIndex,
      type: 'MOVE',
      moveId: move.id,
      targetSlot: 0,
      targetAlly: move.target === 'Ally' ? true : undefined,
      megaEvolve: isMegaChecked
    });
    setIsMegaChecked(false);
  };

  const handleTargetConfirm = (targetSlot: number, targetAlly?: boolean) => {
    if (!targetModalMove) return;
    submitAction({
      playerId: isHost ? 'host' : 'guest',
      actorIndex: selectedActorIndex,
      type: 'MOVE',
      moveId: targetModalMove.id,
      targetSlot,
      targetAlly: targetAlly ? true : undefined,
      megaEvolve: isMegaChecked
    });
    setTargetModalMove(null);
    setIsMegaChecked(false);
  };

  const alivePlayerActiveIndices = myActiveIndices.filter((idx) => {
    const p = myTeamState[idx];
    return p && !p.isFainted && p.currentHp > 0;
  });
  const aliveOppActiveIndices = oppActiveIndices.filter((idx) => {
    const p = opponentTeamState[idx];
    return p && !p.isFainted && p.currentHp > 0;
  });




  const handleSelectSwitch = (teamIndex: number) => {
    submitAction({
      playerId: isHost ? 'host' : 'guest',
      actorIndex: selectedActorIndex,
      type: 'SWITCH',
      switchToTeamIndex: teamIndex
    });
  };

  const submitAction = (action: BattleAction) => {
    finalizeActions([...pendingActions, action]);
  };

  /** Move timer expired: auto-pick a random usable move for every undecided Pokémon. */
  const handleTimeout = () => {
    setTargetModalMove(null);
    const filled = [...pendingActions];
    for (let slot = filled.length; slot < alivePlayerActiveIndices.length; slot++) {
      const mon = myTeamState[myActiveIndices[slot]];
      if (!mon) continue;
      const usable = mon.moves.filter((m) => !getMoveRestriction(mon, m.move.id).blocked);
      const pool = usable.length > 0 ? usable : mon.moves;
      const pick = pool[pickRandomIndex(pool.length)];
      const targetSlot = aliveOppActiveIndices.length > 0
        ? Math.max(0, oppActiveIndices.indexOf(aliveOppActiveIndices[pickRandomIndex(aliveOppActiveIndices.length)]))
        : 0;
      filled.push({
        playerId: isHost ? 'host' : 'guest',
        actorIndex: slot,
        type: 'MOVE',
        moveId: pick.move.id,
        targetSlot,
      });
    }
    setIsMegaChecked(false);
    finalizeActions(filled);
  };

  const finalizeActions = (updated: BattleAction[]) => {
    setPendingActions(updated);

    // Check if all active living slots have actions selected
    if (updated.length >= alivePlayerActiveIndices.length) {
      if (roomId === 'LOCAL_SOLO') {
        const { cpuDifficulty } = useAppStore.getState();
        const aiActions = chooseCpuTurnActions({
          cpuTeam: opponentTeamStateRef.current,
          cpuActiveIndices: oppActiveIndicesRef.current,
          playerTeam: myTeamStateRef.current,
          playerActiveIndices: myActiveIndicesRef.current,
          fieldConditions: fieldConditionsRef.current,
          format,
          difficulty: cpuDifficulty,
        });

        resolveSoloTurn(updated, aiActions);
      } else {
        // Multiplayer turn submission
        setIsWaitingForOpponentTurn(true);
        if (!isHost) {
          // Guest: send to Host
          peerManager.sendMessage('TURN_ACTION', { actions: updated });
          addLog('Submitted turn choices! Waiting for host to resolve...');
        } else {
          // Host: store Host actions
          hostPendingActionsRef.current = updated;
          if (guestPendingActionsRef.current) {
            executeAuthoritativeTurn(updated, guestPendingActionsRef.current);
          } else {
            addLog('Submitted turn choices! Waiting for opponent...');
          }
        }
      }
    } else {
      setSelectedActorIndex((prev) => prev + 1);
    }
  };


  const handleUndoAction = () => {
    if (pendingActions.length > 0 || selectedActorIndex > 0) {
      setPendingActions((prev) => prev.slice(0, -1));
      setSelectedActorIndex((prev) => Math.max(0, prev - 1));
      addLog('Undid previous action selection.');
    }
  };



  const [totalDamageDealt, setTotalDamageDealt] = useState<number>(0);
  const [playerKOs, setPlayerKOs] = useState<Record<string, number>>({});
  const [opponentKOs, setOpponentKOs] = useState<Record<string, number>>({});
  const [megaEvolutionsUsed, setMegaEvolutionsUsed] = useState<number>(0);

  const trackTurnLogStats = (
    logs: (TurnLogEntry | { text: string; meta?: LogMeta } | string)[],
    myTeam: ActivePokemonState[],
    oppTeam: ActivePokemonState[]
  ) => {
    const myIds = new Set(myTeam.map((m) => m.instanceId));
    const oppIds = new Set(oppTeam.map((m) => m.instanceId));
    let lastMyActorId: string | null = null;
    let lastOppActorId: string | null = null;
    const myKoDelta: Record<string, number> = {};
    const oppKoDelta: Record<string, number> = {};
    let megaDelta = 0;

    for (const raw of logs) {
      const text = typeof raw === 'string' ? raw : raw.text;
      const meta = typeof raw === 'string' ? undefined : raw.meta;
      if (!text) continue;

      if (meta?.kind === 'mega' || text.includes('Mega Evolved into')) {
        megaDelta += 1;
      }

      if (meta?.kind === 'move' || text.includes(' used ')) {
        const actorId =
          meta?.id ||
          myTeam.find((m) => text.startsWith(m.nickname))?.instanceId ||
          oppTeam.find((m) => text.startsWith(m.nickname))?.instanceId;
        if (actorId) {
          if (myIds.has(actorId)) lastMyActorId = actorId;
          else if (oppIds.has(actorId)) lastOppActorId = actorId;
        }
      }

      if (meta?.kind === 'faint' || text.includes(' fainted')) {
        const faintId =
          meta?.id ||
          myTeam.find((m) => text.includes(`${m.nickname} fainted`))?.instanceId ||
          oppTeam.find((m) => text.includes(`${m.nickname} fainted`))?.instanceId;
        if (faintId) {
          if (oppIds.has(faintId) && lastMyActorId) {
            myKoDelta[lastMyActorId] = (myKoDelta[lastMyActorId] || 0) + 1;
          } else if (myIds.has(faintId) && lastOppActorId) {
            oppKoDelta[lastOppActorId] = (oppKoDelta[lastOppActorId] || 0) + 1;
          }
        }
      }
    }

    if (Object.keys(myKoDelta).length > 0) {
      setPlayerKOs((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(myKoDelta)) next[k] = (next[k] || 0) + v;
        return next;
      });
    }
    if (Object.keys(oppKoDelta).length > 0) {
      setOpponentKOs((prev) => {
        const next = { ...prev };
        for (const [k, v] of Object.entries(oppKoDelta)) next[k] = (next[k] || 0) + v;
        return next;
      });
    }
    if (megaDelta > 0) {
      setMegaEvolutionsUsed((prev) => prev + megaDelta);
    }
  };

  const executeAuthoritativeTurn = (hostActs: BattleAction[], guestActs: BattleAction[]) => {
    setTurn((t) => t + 1);
    setIsTurnProcessing(true);
    const turnResult = resolveTurnCore(
      hostActs,
      guestActs,
      myTeamStateRef.current,
      opponentTeamStateRef.current,
      fieldConditionsRef.current,
      [...myActiveIndicesRef.current],
      [...oppActiveIndicesRef.current],
      format
    );

    // Track damage dealt & per-mon KOs / Mega Evolutions
    const prevOppHp = opponentTeamStateRef.current.reduce((sum, p) => sum + p.currentHp, 0);
    const nextOppHp = turnResult.nextGuestTeam.reduce((sum, p) => sum + p.currentHp, 0);
    setTotalDamageDealt((prev) => prev + Math.max(0, prevOppHp - nextOppHp));
    trackTurnLogStats(turnResult.turnLogs, turnResult.nextHostTeam, turnResult.nextGuestTeam);

    // Send Authoritative GAME_STATE_UPDATE to Guest
    peerManager.sendMessage('GAME_STATE_UPDATE', {
      hostTeam: turnResult.nextHostTeam,
      guestTeam: turnResult.nextGuestTeam,
      fieldConditions: turnResult.activeField,
      logs: turnResult.turnLogs,
      winner: turnResult.winner,
      hostActiveIndices: turnResult.nextHostActive,
      guestActiveIndices: turnResult.nextGuestActive
    });

    hostPendingActionsRef.current = null;
    guestPendingActionsRef.current = null;

    // Replay the turn step-by-step, then commit the authoritative state
    turnResult.turnLogs.forEach((l) => enqueue({ text: l.text, meta: l.meta, snap: l.snap, asHost: true }));
    enqueue({
      apply: () => {
        setMyTeamState(turnResult.nextHostTeam);
        setOpponentTeamState(turnResult.nextGuestTeam);
        setFieldConditions(turnResult.activeField);
        fieldConditionsRef.current = turnResult.activeField;
        setMyActiveIndices(turnResult.nextHostActive);
        setOppActiveIndices(turnResult.nextGuestActive);
        if (turnResult.winner) setWinner(turnResult.winner);
        setPendingActions([]);
        setSelectedActorIndex(0);
        setIsWaitingForOpponentTurn(false);
        setIsTurnProcessing(false);
      }
    });
  };

  const handleIncomingGameStateUpdate = (payload: any) => {
    setTurn((t) => t + 1);
    setIsTurnProcessing(true);

    // Track damage dealt to opponent (host in this case)
    const prevOppHp = opponentTeamStateRef.current.reduce((sum, p) => sum + p.currentHp, 0);
    const nextOppHp = payload.hostTeam.reduce((sum: number, p: any) => sum + p.currentHp, 0);
    setTotalDamageDealt((prev) => prev + Math.max(0, prevOppHp - nextOppHp));
    if (payload.logs && Array.isArray(payload.logs)) {
      trackTurnLogStats(payload.logs, payload.guestTeam, payload.hostTeam);
    }

    if (payload.logs && Array.isArray(payload.logs)) {
      payload.logs.forEach((l: any) => {
        if (typeof l === 'string') enqueue({ text: l });
        else enqueue({ text: l.text, meta: l.meta, snap: l.snap, asHost: false });
      });
    }

    enqueue({
      apply: () => {
        setMyTeamState(payload.guestTeam);
        setOpponentTeamState(payload.hostTeam);
        setFieldConditions(payload.fieldConditions);
        fieldConditionsRef.current = payload.fieldConditions;
        setMyActiveIndices(payload.guestActiveIndices);
        setOppActiveIndices(payload.hostActiveIndices);
        if (payload.winner) {
          if (payload.winner === 'Player') setWinner('Opponent');
          else if (payload.winner === 'Opponent') setWinner('Player');
          else setWinner(payload.winner);
        }
        setPendingActions([]);
        setSelectedActorIndex(0);
        setIsWaitingForOpponentTurn(false);
        setIsTurnProcessing(false);
      }
    });
  };

  const handleNetworkMsgRef = useRef<(msg: NetworkMessage) => void>(() => {});

  useEffect(() => {
    handleNetworkMsgRef.current = (msg: NetworkMessage) => {
      if (msg.type === 'TEAM_SUBMIT') {
        const oppMons: CustomPokemon[] = msg.payload.team;
        oppSubmittedMonsRef.current = oppMons;
        if (mySubmittedMonsRef.current) {
          startBattleWithTeams(mySubmittedMonsRef.current, oppMons);
        }
      } else if (msg.type === 'TURN_ACTION') {
        if (isHost) {
          guestPendingActionsRef.current = msg.payload.actions;
          if (hostPendingActionsRef.current) {
            executeAuthoritativeTurn(hostPendingActionsRef.current, msg.payload.actions);
          } else {
            addLog('⚡ Opponent has locked in their moves!');
          }
        }
      } else if (msg.type === 'GAME_STATE_UPDATE') {
        handleIncomingGameStateUpdate(msg.payload);
      } else if (msg.type === 'FORFEIT') {
        addLog('Opponent forfeited the match!');
        setWinner('Player');
      }
    };
  });

  useEffect(() => {
    if (roomId === 'LOCAL_SOLO') return;

    const handleMsg = (msg: NetworkMessage) => {
      handleNetworkMsgRef.current(msg);
    };

    peerManager.setMessageCallback(handleMsg);

    return () => {
      peerManager.setMessageCallback(undefined);
    };
  }, [roomId]);

  const resolveSoloTurn = (myActs: BattleAction[], aiActs: BattleAction[]) => {
    setTurn((t) => t + 1);
    setIsTurnProcessing(true);
    const { cpuDifficulty } = useAppStore.getState();
    const turnResult = resolveTurnCore(
      myActs,
      aiActs,
      myTeamStateRef.current,
      opponentTeamStateRef.current,
      fieldConditionsRef.current,
      [...myActiveIndicesRef.current],
      [...oppActiveIndicesRef.current],
      format
    );

    // Handle any still-fainted active CPU slot (e.g., KO on entry hazards) via smart CPU replacement
    if (!turnResult.winner) {
      const nextOppTeam = turnResult.nextGuestTeam;
      const nextOppActive = [...turnResult.nextGuestActive];
      let activeField = turnResult.activeField;
      const pushExtraLog = (text: string, meta?: LogMeta) => {
        turnResult.turnLogs.push({ text, meta });
      };

      for (let slotNum = 0; slotNum < nextOppActive.length; slotNum++) {
        const oppMon = nextOppTeam[nextOppActive[slotNum]];
        if (oppMon && (oppMon.isFainted || oppMon.currentHp <= 0)) {
          const replacementIdx = chooseCpuReplacement({
            cpuTeam: nextOppTeam,
            cpuActiveIndices: nextOppActive,
            playerTeam: turnResult.nextHostTeam,
            playerActiveIndices: turnResult.nextHostActive,
            difficulty: cpuDifficulty,
          });
          if (replacementIdx !== -1) {
            nextOppActive[slotNum] = replacementIdx;
            const sentMon = nextOppTeam[replacementIdx];
            sentMon.turnsOnField = 1;
            pushExtraLog(`⚡ Opponent sent out ${sentMon.nickname}!`, { kind: 'switch', id: sentMon.instanceId });
            activeField = applyEntranceHazards(sentMon, activeField, false, pushExtraLog);
            if (!sentMon.isFainted && sentMon.currentHp > 0) {
              const hostFoes = turnResult.nextHostActive
                .map((i) => turnResult.nextHostTeam[i])
                .filter((f) => f && !f.isFainted && f.currentHp > 0);
              const allies = nextOppActive
                .map((i) => nextOppTeam[i])
                .filter((a) => a && !a.isFainted && a.currentHp > 0);
              activeField = checkEntranceAbilities(sentMon, activeField, pushExtraLog, hostFoes, allies);
            }
          }
        }
      }

      turnResult.nextGuestActive = nextOppActive;
      turnResult.activeField = activeField;
      if (nextOppTeam.every((p) => p.isFainted || p.currentHp <= 0)) {
        turnResult.winner = turnResult.nextHostTeam.every((p) => p.isFainted || p.currentHp <= 0)
          ? 'Draw'
          : 'Player';
      }
    }

    // Track damage dealt & per-mon KOs / Mega Evolutions
    const prevOppHp = opponentTeamStateRef.current.reduce((sum, p) => sum + p.currentHp, 0);
    const nextOppHp = turnResult.nextGuestTeam.reduce((sum, p) => sum + p.currentHp, 0);
    setTotalDamageDealt((prev) => prev + Math.max(0, prevOppHp - nextOppHp));
    trackTurnLogStats(turnResult.turnLogs, turnResult.nextHostTeam, turnResult.nextGuestTeam);

    // Replay the turn step-by-step, then commit the final state
    turnResult.turnLogs.forEach((l) => enqueue({ text: l.text, meta: l.meta, snap: l.snap, asHost: true }));
    enqueue({
      apply: () => {
        const prioritizedOppTeam = turnResult.winner
          ? turnResult.nextGuestTeam
          : prioritizeCpuBench(
              turnResult.nextGuestTeam,
              turnResult.nextGuestActive,
              turnResult.nextHostTeam,
              turnResult.nextHostActive,
              cpuDifficulty
            );
        setMyTeamState(turnResult.nextHostTeam);
        setOpponentTeamState(prioritizedOppTeam);
        setFieldConditions(turnResult.activeField);
        fieldConditionsRef.current = turnResult.activeField;
        setMyActiveIndices(turnResult.nextHostActive);
        setOppActiveIndices(turnResult.nextGuestActive);
        if (turnResult.winner) setWinner(turnResult.winner);
        setPendingActions([]);
        setSelectedActorIndex(0);
        setIsWaitingForOpponentTurn(false);
        setIsTurnProcessing(false);
      }
    });
  };

  const handleChooseReplacement = (benchTeamIndex: number) => {
    if (pendingReplacements.length === 0) return;
    const currentFainted = pendingReplacements[0];
    const slotNum = currentFainted.activeSlotIndex;

    const nextActive = [...myActiveIndices];
    nextActive[slotNum] = benchTeamIndex;
    setMyActiveIndices(nextActive);

    const originalMon = myTeamState[benchTeamIndex];
    if (originalMon) {
      const sentMon = { ...originalMon, turnsOnField: 1 };
      addLog(`✨ Go, ${sentMon.nickname}!`, { kind: 'switch', id: sentMon.instanceId });
      const oppFoes = oppActiveIndices.map(i => opponentTeamState[i]).filter(f => f && !f.isFainted && f.currentHp > 0);
      setFieldConditions((prev) => {
        let currentField = applyEntranceHazards(sentMon, prev, true, addLog);
        if (!sentMon.isFainted && sentMon.currentHp > 0) {
          const allies = nextActive.map(i => (i === benchTeamIndex ? sentMon : myTeamState[i])).filter(a => a && !a.isFainted && a.currentHp > 0);
          currentField = checkEntranceAbilities(sentMon, currentField, addLog, oppFoes, allies);
        }
        return currentField;
      });
      setMyTeamState((prev) => prev.map((p, i) => (i === benchTeamIndex ? sentMon : p)));
    }

    const remaining = pendingReplacements.slice(1);
    setPendingReplacements(remaining);

    if (remaining.length === 0) {
      setPendingActions([]);
      setSelectedActorIndex(0);
      setIsTurnProcessing(false);
      addLog('Both sides ready! Choose your moves.');
    }
  };



  const resolvedOpponentName =
    opponentName ||
    (roomId === 'LOCAL_SOLO'
      ? CPU_ARCHETYPES.find((a) => a.id === useAppStore.getState().cpuArchetype)?.name ?? 'CPU Challenger'
      : undefined);

  const handleConcede = () => {
    addLog('You forfeited the match.');
    if (roomId !== 'LOCAL_SOLO') {
      peerManager.sendMessage('FORFEIT', {});
    }
    setWinner('Opponent');
  };

  const activeStage = winner ? 'RESULT' : phase;

  const renderStage = () => {
    if (activeStage === 'PREVIEW') {
      const fullTeam = playerTeam.length > 0 ? playerTeam : generateRandomCpuTeam();
      return (
        <TeamPreview
          format={format}
          playerTeam={fullTeam}
          requiredPicks={requiredPicks}
          selectedPickIds={selectedPickIds}
          isWaitingForOpponentTeam={isWaitingForOpponentTeam}
          onTogglePick={handleTogglePick}
          onConfirm={handleConfirmTeamSelection}
          onExit={onExit}
        />
      );
    }

    if (activeStage === 'INTRO') {
      const myLeads = myActiveIndices.map(i => myTeamState[i]).filter(Boolean);
      const oppLeads = oppActiveIndices.map(i => opponentTeamState[i]).filter(Boolean);
      return (
        <MatchIntro
          myLeads={myLeads}
          oppLeads={oppLeads}
          opponentName={resolvedOpponentName}
          format={format}
          onComplete={handleLoadingComplete}
        />
      );
    }

    if (activeStage === 'RESULT' && winner) {
      const stats = {
        turns: Math.max(1, turn),
        playerFainted: myTeamState.filter((p) => p.isFainted || p.currentHp <= 0).length,
        opponentFainted: opponentTeamState.filter((p) => p.isFainted || p.currentHp <= 0).length,
        totalDamageDealt,
        playerKOs,
        opponentKOs,
        megaEvolutionsUsed,
        battleLog: battleLog.map((entry) => entry.text),
      };
      return (
        <ResultScreen
          winner={winner}
          stats={stats}
          playerTeam={myTeamState}
          opponentTeam={opponentTeamState}
          opponentName={resolvedOpponentName}
          isMultiplayer={roomId !== 'LOCAL_SOLO'}
          onRematch={onRematch}
          onExit={onExit}
        />
      );
    }

    return (
      <BattleView
        format={format}
        roomId={roomId}
        isHost={isHost}
        opponentName={resolvedOpponentName}
        turn={turn}
        onTimeout={handleTimeout}
        myTeamState={myTeamState}
        opponentTeamState={opponentTeamState}
        myActiveIndices={myActiveIndices}
        oppActiveIndices={oppActiveIndices}
        fieldConditions={fieldConditions}
        battleLog={battleLog}
        activeLogMessage={activeLogMessage}
        selectedActorIndex={selectedActorIndex}
        pendingActions={pendingActions}
        targetModalMove={targetModalMove}
        isTurnProcessing={isTurnProcessing}
        isWaitingForOpponentTurn={isWaitingForOpponentTurn}
        winner={winner}
        onSelectMove={handleSelectMove}
        onSelectSwitch={handleSelectSwitch}
        onTargetConfirm={handleTargetConfirm}
        onUndoAction={handleUndoAction}
        onToggleMega={() => setIsMegaChecked(!isMegaChecked)}
        isMegaChecked={isMegaChecked}
        onExit={onExit}
        onConcede={handleConcede}
        onShowCalc={() => setShowBattleCalc(true)}
        onCancelTarget={() => setTargetModalMove(null)}
      />
    );
  };

  return (
    <>
      <AnimatePresence mode="wait">
        <BroadcastPhaseWipe key={activeStage} phaseKey={activeStage}>
          {renderStage()}
        </BroadcastPhaseWipe>
      </AnimatePresence>

      <AnimatePresence>
        {!winner && pendingReplacements.length > 0 && (
          <motion.div
            key="battle-replacement-modal"
            className="bv-overlay-modal"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
          >
            <motion.div
              className="bv-replace-shell"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            >
              <div className="bv-replace-head">
                <h3>Send Out Replacement</h3>
                <p>
                  <strong className="bv-replace-fainted">{pendingReplacements[0].faintedMonName}</strong> fainted! Choose a bench Pokémon:
                </p>
              </div>
              <div className="bv-replace-grid">
                {myTeamState.map((pkmn, benchIdx) => {
                  const isCurrentlyActive = myActiveIndices.includes(benchIdx);
                  const isFainted = pkmn.isFainted || pkmn.currentHp <= 0;
                  if (isCurrentlyActive || isFainted) return null;
                  const hpPct = Math.round((pkmn.currentHp / pkmn.maxStats.hp) * 100);
                  return (
                    <button
                      key={pkmn.instanceId}
                      onClick={() => handleChooseReplacement(benchIdx)}
                      className="bv-replace-card"
                    >
                      <img
                        src={pkmn.activeSpriteUrl || pkmn.species.spriteUrl}
                        alt={pkmn.nickname}
                        className="bv-replace-sprite"
                      />
                      <div className="bv-replace-info">
                        <div className="bv-replace-name">{pkmn.nickname}</div>
                        <div className="bv-replace-sub">Lv. {pkmn.level} · {pkmn.ability}</div>
                        <div className="bv-replace-bar">
                          <div
                            className={`bv-hp-fill ${hpPct < 15 ? 'low' : hpPct < 50 ? 'mid' : 'ok'}`}
                            style={{ width: `${hpPct}%` }}
                          />
                        </div>
                        <div className="bv-replace-hp tnum">
                          {pkmn.currentHp} / {pkmn.maxStats.hp} HP
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!winner && showBattleCalc && (
          <motion.div
            key="battle-calc-modal"
            className="bv-overlay-modal"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            onClick={() => setShowBattleCalc(false)}
          >
            <motion.div
              className="bv-calc-modal-shell"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bv-calc-modal-bar">
                <button
                  type="button"
                  className="bv-calc-close-btn"
                  onClick={() => setShowBattleCalc(false)}
                >
                  ✕ Close Calculator
                </button>
              </div>
              <BattleCalculator
                playerTeam={myTeamState.map(p => ({
                  id: p.instanceId,
                  speciesId: p.species.id,
                  nickname: p.nickname,
                  level: p.level,
                  item: p.item,
                  ability: p.ability,
                  nature: p.originalNature || 'Adamant',
                  evs: p.originalEvs || { hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 },
                  moves: p.moves.map(m => m.move.id)
                }))}
                onBack={() => setShowBattleCalc(false)}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};