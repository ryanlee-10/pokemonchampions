import readline from 'node:readline';
import {
  resolveLeadEntranceAbilities,
  resolveTurnCore,
} from '../src/engine/battleEngine';
import {
  ACTION_SPACE_SIZE,
  OBS_DIM,
  PROTECT_MOVE_IDS_SET,
  SPEED_CONTROL_MOVE_IDS_SET,
  encodeBattleObservation,
  evaluateBoardHeuristic,
  getLegalSlotActions,
  isMonAlive,
  sanitizeOpponentTeamForPublicInfo,
} from '../src/engine/battleEncoder';
import {
  buildCpuTeam,
  buildRandomRegMCTeam,
  chooseCpuReplacement,
  chooseCpuTurnActions,
} from '../src/engine/cpuAi';
import {
  createNeuralModel,
  maskedSoftmax,
  setActiveNeuralModel,
} from '../src/engine/neuralAi';
import { NEURAL_WEIGHTS } from '../src/engine/neuralWeights';
import { calculateAllStats } from '../src/engine/statCalc';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { MOVES_DATABASE } from '../src/data/moves';
import { sanitizePokemonMoves } from '../src/utils/sanitizePokemon';

const ARCHETYPE_IDS = ['balanced', 'rain', 'trick_room', 'mega_offense'];
const MAX_TURNS = 80;

let opponentNeuralModel = createNeuralModel(NEURAL_WEIGHTS);

export function setOpponentNeuralModel(model) {
  opponentNeuralModel = model;
}

function initializeActiveTeam(customMons, prefix, activeCount) {
  return customMons.map((rawP, index) => {
    const p = sanitizePokemonMoves(rawP);
    const spec = POKEMON_ROSTER.find((s) => s.id === p.speciesId) || POKEMON_ROSTER[0];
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
          currentPp: moveObj.maxPp || moveObj.pp,
        };
      }),
      isFainted: false,
      turnsOnField: index < activeCount ? 1 : 0,
      activeSpriteUrl: spec.spriteUrl,
    };
  });
}

function sampleCustomTeam(teamMode, requiredPicks) {
  let full;
  if (teamMode === 'archetype') {
    const arch = ARCHETYPE_IDS[Math.floor(Math.random() * ARCHETYPE_IDS.length)];
    full = buildCpuTeam(arch);
  } else if (teamMode === 'random') {
    full = buildRandomRegMCTeam(Math.random);
  } else {
    if (Math.random() < 0.55) {
      const arch = ARCHETYPE_IDS[Math.floor(Math.random() * ARCHETYPE_IDS.length)];
      full = buildCpuTeam(arch);
    } else {
      full = buildRandomRegMCTeam(Math.random);
    }
  }
  // Shuffle pick subset so leads vary across episodes
  const copy = [...full];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, requiredPicks);
}

function totalHpFraction(team) {
  return team.reduce(
    (sum, p) => sum + (isMonAlive(p) ? Math.max(0, p.currentHp) / Math.max(1, p.maxStats.hp) : 0),
    0
  );
}

function aliveCount(team) {
  return team.filter(isMonAlive).length;
}

function prioritizeTeamBench(team, activeIndices, oppTeam, oppActiveIndices, difficulty, field, format, isHost) {
  const firstLivingBench = team.findIndex((p, i) => !activeIndices.includes(i) && isMonAlive(p));
  if (firstLivingBench === -1) return team;

  const preferred = chooseCpuReplacement({
    cpuTeam: team,
    cpuActiveIndices: activeIndices,
    playerTeam: oppTeam,
    playerActiveIndices: oppActiveIndices,
    difficulty: difficulty === 'self_play' ? 'master' : difficulty,
    fieldConditions: field,
    format,
    isCpuHost: isHost,
  });

  if (preferred === -1 || preferred === firstLivingBench || activeIndices.includes(preferred)) {
    return team;
  }

  const next = [...team];
  const tmp = next[firstLivingBench];
  next[firstLivingBench] = next[preferred];
  next[preferred] = tmp;
  return next;
}

function buildSlot0Context(action) {
  if (!action) return undefined;
  if (action.type === 'SWITCH') {
    return {
      queuedProtect: false,
      queuedRedirect: false,
      queuedSpeedControl: false,
      queuedMega: false,
      reservedSwitchTeamIdx: action.switchToTeamIndex ?? null,
    };
  }
  const moveId = action.moveId || '';
  return {
    queuedProtect:
      PROTECT_MOVE_IDS_SET.has(moveId) || moveId === 'wide_guard' || moveId === 'quick_guard',
    queuedRedirect: moveId === 'follow_me' || moveId === 'rage_powder',
    queuedSpeedControl: SPEED_CONTROL_MOVE_IDS_SET.has(moveId),
    queuedMega: Boolean(action.megaEvolve),
    reservedSwitchTeamIdx: null,
  };
}

function matchActionToIndex(action, legal) {
  if (!action) return -1;
  if (action.type === 'SWITCH') {
    for (let i = 16; i < ACTION_SPACE_SIZE; i++) {
      const la = legal.actions[i];
      if (legal.mask[i] > 0 && la && la.type === 'SWITCH' && la.switchToTeamIndex === action.switchToTeamIndex) {
        return i;
      }
    }
    return -1;
  }
  for (let i = 0; i < 16; i++) {
    const la = legal.actions[i];
    if (
      legal.mask[i] > 0 &&
      la &&
      la.type === 'MOVE' &&
      la.moveId === action.moveId &&
      Boolean(la.megaEvolve) === Boolean(action.megaEvolve) &&
      (la.targetSlot ?? 0) === (action.targetSlot ?? 0)
    ) {
      return i;
    }
  }
  // Fallback ignoring targetSlot / mega if exact target differed (e.g. Spread or Self)
  for (let i = 0; i < 16; i++) {
    const la = legal.actions[i];
    if (
      legal.mask[i] > 0 &&
      la &&
      la.type === 'MOVE' &&
      la.moveId === action.moveId &&
      Boolean(la.megaEvolve) === Boolean(action.megaEvolve)
    ) {
      return i;
    }
  }
  for (let i = 0; i < 16; i++) {
    const la = legal.actions[i];
    if (legal.mask[i] > 0 && la && la.type === 'MOVE' && la.moveId === action.moveId) {
      return i;
    }
  }
  return -1;
}

function isGuaranteedFailMove(mon, moveId) {
  if (!mon || !moveId) return false;
  if (moveId === 'fake_out' || moveId === 'first_impression') {
    return (mon.turnsOnField || 1) > 1;
  }
  return false;
}

/**
 * Strong public-info teacher (Smart Meta + Voluntary Switching + 1-ply Lookahead).
 * NEVER inspects unrevealed opponent bench or opponent's current move choice.
 */
export function selectTeacherActionIndices(params) {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    isMySideHost,
    useLookahead = true,
  } = params;

  const publicOppTeam = sanitizeOpponentTeamForPublicInfo(oppTeam, oppActiveIndices);
  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  if (aliveMyActive.length === 0) return [];

  const smartActions = chooseCpuTurnActions({
    cpuTeam: myTeam,
    cpuActiveIndices: myActiveIndices,
    playerTeam: publicOppTeam,
    playerActiveIndices: oppActiveIndices,
    fieldConditions,
    format,
    difficulty: 'smart',
    isCpuHost: isMySideHost,
    deterministic: true,
  });

  // Plausible opponent response from Smart AI on public state ONLY
  const publicMyTeam = sanitizeOpponentTeamForPublicInfo(myTeam, myActiveIndices);
  const predOppActions = useLookahead
    ? chooseCpuTurnActions({
        cpuTeam: publicOppTeam,
        cpuActiveIndices: oppActiveIndices,
        playerTeam: publicMyTeam,
        playerActiveIndices: myActiveIndices,
        fieldConditions,
        format,
        difficulty: 'smart',
        isCpuHost: !isMySideHost,
        deterministic: true,
      })
    : [];

  const chosenIndices = [];
  const chosenActions = [];
  let slot0Context;

  for (let alivePos = 0; alivePos < aliveMyActive.length; alivePos++) {
    const actorMon = myTeam[aliveMyActive[alivePos]];
    const legal = getLegalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam: publicOppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: alivePos,
      playerId: isMySideHost ? 'host' : 'cpu',
      slot0Context,
    });

    const smartIdx = matchActionToIndex(smartActions[alivePos], legal);
    const legalIndices = [];
    for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
      if (legal.mask[i] > 0 && legal.actions[i]) legalIndices.push(i);
    }

    const nonFailIndices = legalIndices.filter((idx) => {
      const act = legal.actions[idx];
      return !(act && act.type === 'MOVE' && isGuaranteedFailMove(actorMon, act.moveId));
    });
    const activePool = nonFailIndices.length > 0 ? nonFailIndices : legalIndices;

    if (!useLookahead || activePool.length <= 1) {
      const picked = smartIdx >= 0 && activePool.includes(smartIdx) ? smartIdx : activePool[0];
      chosenIndices.push(picked);
      const act = legal.actions[picked];
      chosenActions.push(act);
      if (alivePos === 0 && aliveMyActive.length > 1) slot0Context = buildSlot0Context(act);
      continue;
    }

    // Candidate set: smartIdx (if non-fail) + all activePool actions
    const candidates = new Set();
    if (smartIdx >= 0 && activePool.includes(smartIdx)) candidates.add(smartIdx);
    for (const idx of activePool) {
      candidates.add(idx);
    }

    let bestIdx = smartIdx >= 0 && activePool.includes(smartIdx) ? smartIdx : activePool[0];
    let bestScore = -Infinity;

    const origRandom = Math.random;
    try {
      Math.random = () => 0.5;
      for (const idx of candidates) {
        const candAct = legal.actions[idx];
        if (!candAct) continue;

        const simMyActs = [];
        if (alivePos === 0) {
          simMyActs.push(candAct);
          if (aliveMyActive.length > 1 && smartActions[1]) {
            const ctx = buildSlot0Context(candAct);
            const leg1 = getLegalSlotActions({
              myTeam,
              myActiveIndices,
              oppTeam: publicOppTeam,
              oppActiveIndices,
              fieldConditions,
              format,
              actorAlivePos: 1,
              playerId: isMySideHost ? 'host' : 'cpu',
              slot0Context: ctx,
            });
            const mon1 = myTeam[aliveMyActive[1]];
            let s1Idx = matchActionToIndex(smartActions[1], leg1);
            if (
              s1Idx >= 0 &&
              leg1.actions[s1Idx]?.type === 'MOVE' &&
              isGuaranteedFailMove(mon1, leg1.actions[s1Idx].moveId)
            ) {
              const altIdx = leg1.actions.findIndex(
                (a, k) =>
                  leg1.mask[k] > 0 && a && !(a.type === 'MOVE' && isGuaranteedFailMove(mon1, a.moveId))
              );
              if (altIdx >= 0) s1Idx = altIdx;
            }
            const act1 = leg1.actions[s1Idx >= 0 ? s1Idx : 0] || leg1.actions.find((a) => a !== null);
            if (act1) simMyActs.push(act1);
          }
        } else {
          if (chosenActions[0]) simMyActs.push(chosenActions[0]);
          simMyActs.push(candAct);
        }

        const res = isMySideHost
          ? resolveTurnCore(
              simMyActs,
              predOppActions,
              myTeam,
              publicOppTeam,
              fieldConditions,
              [...myActiveIndices],
              [...oppActiveIndices],
              format
            )
          : resolveTurnCore(
              predOppActions,
              simMyActs,
              publicOppTeam,
              myTeam,
              fieldConditions,
              [...oppActiveIndices],
              [...myActiveIndices],
              format
            );

        let score;
        if (res.winner) {
          if (res.winner === 'Draw') score = 0;
          else if ((isMySideHost && res.winner === 'Player') || (!isMySideHost && res.winner === 'Opponent')) {
            score = 1.0;
          } else {
            score = -1.0;
          }
        } else {
          const postMy = isMySideHost ? res.nextHostTeam : res.nextGuestTeam;
          const postMyAct = isMySideHost ? res.nextHostActive : res.nextGuestActive;
          const postOpp = isMySideHost ? res.nextGuestTeam : res.nextHostTeam;
          const postOppAct = isMySideHost ? res.nextGuestActive : res.nextHostActive;
          score = evaluateBoardHeuristic({
            myTeam: postMy,
            myActiveIndices: postMyAct,
            oppTeam: postOpp,
            oppActiveIndices: postOppAct,
            fieldConditions: res.activeField,
            isMySideHost,
          });
        }

        // Small preference for Smart AI tiebreak; penalize stall Protect loops and unnecessary switches
        if (idx === smartIdx) score += 0.015;
        if (candAct.type === 'SWITCH') {
          score -= 0.05;
        } else if (candAct.type === 'MOVE') {
          const mId = candAct.moveId || '';
          if (isGuaranteedFailMove(actorMon, mId)) score -= 0.5;
          if (PROTECT_MOVE_IDS_SET.has(mId)) {
            const wasProtectLast =
              (actorMon?.consecutiveProtectCount || 0) > 0 ||
              PROTECT_MOVE_IDS_SET.has(actorMon?.lastUsedMoveId || '');
            if (wasProtectLast) {
              score -= 0.2;
            } else if (format === 'Singles') {
              score -= 0.07;
            } else if (
              alivePos === 1 &&
              chosenActions[0]?.type === 'MOVE' &&
              PROTECT_MOVE_IDS_SET.has(chosenActions[0].moveId || '')
            ) {
              score -= 0.14;
            }
          } else if (format === 'Singles' && (mId === 'wide_guard' || mId === 'quick_guard')) {
            score -= 0.07;
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    } finally {
      Math.random = origRandom;
    }

    chosenIndices.push(bestIdx);
    const act = legal.actions[bestIdx];
    chosenActions.push(act);
    if (alivePos === 0 && aliveMyActive.length > 1) slot0Context = buildSlot0Context(act);
  }

  return chosenIndices;
}

export class HeadlessBattleEnv {
  constructor() {
    this.format = 'Doubles';
    this.opponentType = 'smart';
    this.teamMode = 'mixed';
    this.agentIsHost = true;
    this.agentTeam = [];
    this.oppTeam = [];
    this.agentActive = [];
    this.oppActive = [];
    this.field = {};
    this.turn = 0;
    this.done = false;
    this.pendingActorPos = 0;
    this.pendingAgentActions = [];
    this.slot0Context = undefined;
    this.lastOppActionKind = 'none';
  }

  reset(opts = {}) {
    const format = opts.format === 'Singles' || opts.format === 'Doubles'
      ? opts.format
      : Math.random() < 0.35 ? 'Singles' : 'Doubles';
    this.format = format;
    this.opponentType = opts.opponentType || 'smart';
    this.teamMode = opts.teamMode || 'mixed';
    this.agentIsHost = opts.agentIsHost !== undefined ? Boolean(opts.agentIsHost) : Math.random() < 0.5;

    const req = format === 'Singles' ? 3 : 4;
    const activeCount = format === 'Singles' ? 1 : 2;
    const initActive = format === 'Singles' ? [0] : [0, 1];

    const customAgent = sampleCustomTeam(this.teamMode, req);
    const customOpp = sampleCustomTeam(this.teamMode, req);

    this.agentTeam = initializeActiveTeam(customAgent, 'agent_', activeCount);
    this.oppTeam = initializeActiveTeam(customOpp, 'opp_', activeCount);
    this.agentActive = [...initActive];
    this.oppActive = [...initActive];
    this.field = {};
    this.turn = 0;
    this.done = false;
    this.pendingActorPos = 0;
    this.pendingAgentActions = [];
    this.slot0Context = undefined;

    const hostLeads = (this.agentIsHost ? this.agentActive : this.oppActive).map(
      (i) => (this.agentIsHost ? this.agentTeam : this.oppTeam)[i]
    );
    const guestLeads = (this.agentIsHost ? this.oppActive : this.agentActive).map(
      (i) => (this.agentIsHost ? this.oppTeam : this.agentTeam)[i]
    );
    this.field = resolveLeadEntranceAbilities(hostLeads, guestLeads, {}, () => {});

    const publicOppInit = sanitizeOpponentTeamForPublicInfo(this.oppTeam, this.oppActive);
    const publicAgentInit = sanitizeOpponentTeamForPublicInfo(this.agentTeam, this.agentActive);
    this.agentTeam = prioritizeTeamBench(
      this.agentTeam,
      this.agentActive,
      publicOppInit,
      this.oppActive,
      'master',
      this.field,
      this.format,
      this.agentIsHost
    );
    this.oppTeam = prioritizeTeamBench(
      this.oppTeam,
      this.oppActive,
      publicAgentInit,
      this.agentActive,
      this.opponentType === 'casual' ? 'casual' : this.opponentType === 'self_play' ? 'master' : 'smart',
      this.field,
      this.format,
      !this.agentIsHost
    );

    return this.getCurrentStepOutput(0, false, {});
  }

  getCurrentStepOutput(reward, done, extraInfo) {
    const publicOppTeam = sanitizeOpponentTeamForPublicInfo(this.oppTeam, this.oppActive);
    const legal = getLegalSlotActions({
      myTeam: this.agentTeam,
      myActiveIndices: this.agentActive,
      oppTeam: publicOppTeam,
      oppActiveIndices: this.oppActive,
      fieldConditions: this.field,
      format: this.format,
      actorAlivePos: this.pendingActorPos,
      playerId: this.agentIsHost ? 'host' : 'cpu',
      slot0Context: this.slot0Context,
    });
    const obs = encodeBattleObservation({
      myTeam: this.agentTeam,
      myActiveIndices: this.agentActive,
      oppTeam: publicOppTeam,
      oppActiveIndices: this.oppActive,
      fieldConditions: this.field,
      format: this.format,
      actorAlivePos: this.pendingActorPos,
      isMySideHost: this.agentIsHost,
      slot0Context: this.slot0Context,
    });

    return {
      obs: Array.from(obs),
      mask: Array.from(legal.mask),
      reward,
      done,
      info: {
        turn: this.turn,
        format: this.format,
        pendingSlot: this.pendingActorPos,
        agentAlive: aliveCount(this.agentTeam),
        oppAlive: aliveCount(this.oppTeam),
        ...extraInfo,
      },
    };
  }

  selectOpponentActions() {
    // Strictly simultaneous: opponent NEVER sees agent's pendingAgentActions!
    const oppIsHost = !this.agentIsHost;
    const publicAgentForOpp = sanitizeOpponentTeamForPublicInfo(this.agentTeam, this.agentActive);

    if (this.opponentType === 'self_play') {
      const aliveOpp = this.oppActive.filter((idx) => isMonAlive(this.oppTeam[idx]));
      const acts = [];
      let oppCtx;
      for (let pos = 0; pos < aliveOpp.length; pos++) {
        const legal = getLegalSlotActions({
          myTeam: this.oppTeam,
          myActiveIndices: this.oppActive,
          oppTeam: publicAgentForOpp,
          oppActiveIndices: this.agentActive,
          fieldConditions: this.field,
          format: this.format,
          actorAlivePos: pos,
          playerId: oppIsHost ? 'host' : 'cpu',
          slot0Context: oppCtx,
        });
        const obs = encodeBattleObservation({
          myTeam: this.oppTeam,
          myActiveIndices: this.oppActive,
          oppTeam: publicAgentForOpp,
          oppActiveIndices: this.agentActive,
          fieldConditions: this.field,
          format: this.format,
          actorAlivePos: pos,
          isMySideHost: oppIsHost,
          slot0Context: oppCtx,
        });
        const { logits } = opponentNeuralModel.forward(obs);
        const probs = maskedSoftmax(logits, legal.mask, 0.25);
        const r = Math.random();
        let cum = 0;
        let picked = 0;
        for (let i = 0; i < probs.length; i++) {
          cum += probs[i];
          if (r <= cum && probs[i] > 0) {
            picked = i;
            break;
          }
        }
        const act = legal.actions[picked] || legal.actions.find((a) => a !== null);
        if (act) {
          acts.push(act);
          if (pos === 0 && aliveOpp.length > 1) oppCtx = buildSlot0Context(act);
        }
      }
      return acts;
    }

    const diff = this.opponentType === 'casual' ? 'casual' : 'smart';
    return chooseCpuTurnActions({
      cpuTeam: this.oppTeam,
      cpuActiveIndices: this.oppActive,
      playerTeam: publicAgentForOpp,
      playerActiveIndices: this.agentActive,
      fieldConditions: this.field,
      format: this.format,
      difficulty: diff,
      isCpuHost: oppIsHost,
    });
  }

  step(actionIdx) {
    if (this.done) {
      return this.getCurrentStepOutput(0, true, { alreadyDone: true });
    }

    const publicOppTeam = sanitizeOpponentTeamForPublicInfo(this.oppTeam, this.oppActive);
    const legal = getLegalSlotActions({
      myTeam: this.agentTeam,
      myActiveIndices: this.agentActive,
      oppTeam: publicOppTeam,
      oppActiveIndices: this.oppActive,
      fieldConditions: this.field,
      format: this.format,
      actorAlivePos: this.pendingActorPos,
      playerId: this.agentIsHost ? 'host' : 'cpu',
      slot0Context: this.slot0Context,
    });

    let chosenAction =
      actionIdx >= 0 && actionIdx < ACTION_SPACE_SIZE && legal.mask[actionIdx] > 0
        ? legal.actions[actionIdx]
        : null;
    if (!chosenAction) {
      chosenAction = legal.actions.find((a) => a !== null);
    }

    if (chosenAction) {
      this.pendingAgentActions.push(chosenAction);
    }

    const aliveAgentActive = this.agentActive.filter((idx) => isMonAlive(this.agentTeam[idx]));
    if (this.pendingActorPos === 0 && aliveAgentActive.length > 1) {
      this.pendingActorPos = 1;
      this.slot0Context = buildSlot0Context(chosenAction);
      return this.getCurrentStepOutput(0, false, { slotPending: true });
    }

    // Both slots (or single slot in Singles) collected; choose opponent actions independently!
    const agentActs = [...this.pendingAgentActions];
    const oppActs = this.selectOpponentActions();

    const prevAgentHp = totalHpFraction(this.agentTeam);
    const prevOppHp = totalHpFraction(this.oppTeam);
    const prevAgentAlive = aliveCount(this.agentTeam);
    const prevOppAlive = aliveCount(this.oppTeam);

    const turnResult = this.agentIsHost
      ? resolveTurnCore(
          agentActs,
          oppActs,
          this.agentTeam,
          this.oppTeam,
          this.field,
          [...this.agentActive],
          [...this.oppActive],
          this.format
        )
      : resolveTurnCore(
          oppActs,
          agentActs,
          this.oppTeam,
          this.agentTeam,
          this.field,
          [...this.oppActive],
          [...this.agentActive],
          this.format
        );

    this.agentTeam = this.agentIsHost ? turnResult.nextHostTeam : turnResult.nextGuestTeam;
    this.oppTeam = this.agentIsHost ? turnResult.nextGuestTeam : turnResult.nextHostTeam;
    this.agentActive = this.agentIsHost ? turnResult.nextHostActive : turnResult.nextGuestActive;
    this.oppActive = this.agentIsHost ? turnResult.nextGuestActive : turnResult.nextHostActive;
    this.field = turnResult.activeField;
    this.turn += 1;
    this.pendingActorPos = 0;
    this.pendingAgentActions = [];
    this.slot0Context = undefined;

    if (!turnResult.winner) {
      const publicOppNext = sanitizeOpponentTeamForPublicInfo(this.oppTeam, this.oppActive);
      const publicAgentNext = sanitizeOpponentTeamForPublicInfo(this.agentTeam, this.agentActive);
      this.agentTeam = prioritizeTeamBench(
        this.agentTeam,
        this.agentActive,
        publicOppNext,
        this.oppActive,
        'master',
        this.field,
        this.format,
        this.agentIsHost
      );
      this.oppTeam = prioritizeTeamBench(
        this.oppTeam,
        this.oppActive,
        publicAgentNext,
        this.agentActive,
        this.opponentType === 'casual' ? 'casual' : this.opponentType === 'self_play' ? 'master' : 'smart',
        this.field,
        this.format,
        !this.agentIsHost
      );
    }

    const nextAgentHp = totalHpFraction(this.agentTeam);
    const nextOppHp = totalHpFraction(this.oppTeam);
    const nextAgentAlive = aliveCount(this.agentTeam);
    const nextOppAlive = aliveCount(this.oppTeam);

    const oppDmgDelta = Math.max(0, prevOppHp - nextOppHp);
    const agentDmgDelta = Math.max(0, prevAgentHp - nextAgentHp);
    const koDelta = Math.max(0, prevOppAlive - nextOppAlive);
    const faintDelta = Math.max(0, prevAgentAlive - nextAgentAlive);

    let reward = 0.08 * (oppDmgDelta - agentDmgDelta) + 0.14 * (koDelta - faintDelta);

    let winner = null;
    if (turnResult.winner) {
      if (turnResult.winner === 'Draw') {
        winner = 'draw';
      } else if (
        (this.agentIsHost && turnResult.winner === 'Player') ||
        (!this.agentIsHost && turnResult.winner === 'Opponent')
      ) {
        winner = 'win';
        reward += 1.0;
      } else {
        winner = 'loss';
        reward -= 1.0;
      }
      this.done = true;
    } else if (this.turn >= MAX_TURNS) {
      const myScore = nextAgentAlive + nextAgentHp * 0.5;
      const oppScore = nextOppAlive + nextOppHp * 0.5;
      if (myScore > oppScore) {
        winner = 'win';
        reward += 0.5;
      } else if (myScore < oppScore) {
        winner = 'loss';
        reward -= 0.5;
      } else {
        winner = 'draw';
      }
      this.done = true;
    }

    return this.getCurrentStepOutput(reward, this.done, {
      winner,
      switched: agentActs.some((a) => a.type === 'SWITCH'),
    });
  }
}

export function collectBehavioralCloningEpisodes(opts = {}) {
  const episodes = Math.max(1, Number(opts.episodes) || 50);
  const formatOpt = opts.format || 'mixed';
  const teamMode = opts.teamMode || 'mixed';
  const useLookahead = opts.lookahead !== false;
  const samples = [];
  let winCount = 0;

  for (let ep = 0; ep < episodes; ep++) {
    const format =
      formatOpt === 'Singles' || formatOpt === 'Doubles'
        ? formatOpt
        : ep % 3 === 0 ? 'Singles' : 'Doubles';
    const agentIsHost = ep % 2 === 0;
    const req = format === 'Singles' ? 3 : 4;
    const activeCount = format === 'Singles' ? 1 : 2;
    const initActive = format === 'Singles' ? [0] : [0, 1];

    let agentTeam = initializeActiveTeam(sampleCustomTeam(teamMode, req), 't_a_', activeCount);
    let oppTeam = initializeActiveTeam(sampleCustomTeam(teamMode, req), 't_o_', activeCount);
    let agentActive = [...initActive];
    let oppActive = [...initActive];

    const hostLeads = (agentIsHost ? agentActive : oppActive).map(
      (i) => (agentIsHost ? agentTeam : oppTeam)[i]
    );
    const guestLeads = (agentIsHost ? oppActive : agentActive).map(
      (i) => (agentIsHost ? oppTeam : agentTeam)[i]
    );
    let field = resolveLeadEntranceAbilities(hostLeads, guestLeads, {}, () => {});

    const epTrajectory = [];
    let winner = null;
    const oppDiff = ep % 4 === 0 ? 'casual' : 'smart';

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const publicOpp0 = sanitizeOpponentTeamForPublicInfo(oppTeam, oppActive);
      const publicAgent0 = sanitizeOpponentTeamForPublicInfo(agentTeam, agentActive);
      agentTeam = prioritizeTeamBench(
        agentTeam,
        agentActive,
        publicOpp0,
        oppActive,
        'master',
        field,
        format,
        agentIsHost
      );
      oppTeam = prioritizeTeamBench(
        oppTeam,
        oppActive,
        publicAgent0,
        agentActive,
        oppDiff,
        field,
        format,
        !agentIsHost
      );

      const publicOpp = sanitizeOpponentTeamForPublicInfo(oppTeam, oppActive);
      const teacherIndices = selectTeacherActionIndices({
        myTeam: agentTeam,
        myActiveIndices: agentActive,
        oppTeam: publicOpp,
        oppActiveIndices: oppActive,
        fieldConditions: field,
        format,
        isMySideHost: agentIsHost,
        useLookahead,
      });

      const aliveAgentActive = agentActive.filter((idx) => isMonAlive(agentTeam[idx]));
      const agentActs = [];
      let slot0Context;
      for (let pos = 0; pos < aliveAgentActive.length; pos++) {
        const legal = getLegalSlotActions({
          myTeam: agentTeam,
          myActiveIndices: agentActive,
          oppTeam: publicOpp,
          oppActiveIndices: oppActive,
          fieldConditions: field,
          format,
          actorAlivePos: pos,
          playerId: agentIsHost ? 'host' : 'cpu',
          slot0Context,
        });
        const obs = encodeBattleObservation({
          myTeam: agentTeam,
          myActiveIndices: agentActive,
          oppTeam: publicOpp,
          oppActiveIndices: oppActive,
          fieldConditions: field,
          format,
          actorAlivePos: pos,
          isMySideHost: agentIsHost,
          slot0Context,
        });
        const actionIdx = teacherIndices[pos] ?? 0;
        const act = legal.actions[actionIdx] || legal.actions.find((a) => a !== null);
        const heur = evaluateBoardHeuristic({
          myTeam: agentTeam,
          myActiveIndices: agentActive,
          oppTeam: publicOpp,
          oppActiveIndices: oppActive,
          fieldConditions: field,
          isMySideHost: agentIsHost,
        });
        epTrajectory.push({
          obs: Array.from(obs),
          mask: Array.from(legal.mask),
          action: actionIdx,
          heur,
        });
        if (act) {
          agentActs.push(act);
          if (pos === 0 && aliveAgentActive.length > 1) slot0Context = buildSlot0Context(act);
        }
      }

      // Opponent picks independently without seeing agentActs
      const publicAgent = sanitizeOpponentTeamForPublicInfo(agentTeam, agentActive);
      const oppActs = chooseCpuTurnActions({
        cpuTeam: oppTeam,
        cpuActiveIndices: oppActive,
        playerTeam: publicAgent,
        playerActiveIndices: agentActive,
        fieldConditions: field,
        format,
        difficulty: oppDiff,
        isCpuHost: !agentIsHost,
      });

      const res = agentIsHost
        ? resolveTurnCore(
            agentActs,
            oppActs,
            agentTeam,
            oppTeam,
            field,
            [...agentActive],
            [...oppActive],
            format
          )
        : resolveTurnCore(
            oppActs,
            agentActs,
            oppTeam,
            agentTeam,
            field,
            [...oppActive],
            [...agentActive],
            format
          );

      agentTeam = agentIsHost ? res.nextHostTeam : res.nextGuestTeam;
      oppTeam = agentIsHost ? res.nextGuestTeam : res.nextHostTeam;
      agentActive = agentIsHost ? res.nextHostActive : res.nextGuestActive;
      oppActive = agentIsHost ? res.nextGuestActive : res.nextHostActive;
      field = res.activeField;

      if (res.winner) {
        if (res.winner === 'Draw') winner = 0;
        else if ((agentIsHost && res.winner === 'Player') || (!agentIsHost && res.winner === 'Opponent')) {
          winner = 1;
        } else {
          winner = -1;
        }
        break;
      }
    }

    if (winner === null) {
      const myScore = aliveCount(agentTeam) + totalHpFraction(agentTeam) * 0.5;
      const oppScore = aliveCount(oppTeam) + totalHpFraction(oppTeam) * 0.5;
      winner = myScore > oppScore ? 0.5 : myScore < oppScore ? -0.5 : 0;
    }
    if (winner > 0) winCount += 1;

    const T = epTrajectory.length;
    for (let t = 0; t < T; t++) {
      const discount = Math.pow(0.97, Math.max(0, T - 1 - t));
      const valTarget = Math.max(-1, Math.min(1, 0.6 * (winner * discount) + 0.4 * epTrajectory[t].heur));
      samples.push({
        obs: epTrajectory[t].obs,
        mask: epTrajectory[t].mask,
        action: epTrajectory[t].action,
        value: valTarget,
      });
    }
  }

  return {
    episodes,
    winRate: winCount / episodes,
    samples,
  };
}

// Start JSON-lines IPC server only when run as main module
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isMain || process.argv.includes('--server')) {
  const env = new HeadlessBattleEnv();
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch (err) {
      process.stdout.write(JSON.stringify({ ok: false, error: String(err) }) + '\n');
      return;
    }

    try {
      const cmd = req.cmd;
      if (cmd === 'info') {
        process.stdout.write(
          JSON.stringify({
            ok: true,
            obsDim: OBS_DIM,
            actionDim: ACTION_SPACE_SIZE,
            archetypes: ARCHETYPE_IDS,
          }) + '\n'
        );
      } else if (cmd === 'reset') {
        const out = env.reset(req);
        process.stdout.write(JSON.stringify({ ok: true, ...out }) + '\n');
      } else if (cmd === 'step') {
        const out = env.step(Number(req.action));
        process.stdout.write(JSON.stringify({ ok: true, ...out }) + '\n');
      } else if (cmd === 'collect_bc') {
        const bc = collectBehavioralCloningEpisodes(req);
        process.stdout.write(JSON.stringify({ ok: true, ...bc }) + '\n');
      } else if (cmd === 'set_weights') {
        opponentNeuralModel = createNeuralModel(req.weights);
        if (req.setActive) {
          setActiveNeuralModel(req.weights);
        }
        process.stdout.write(JSON.stringify({ ok: true }) + '\n');
      } else if (cmd === 'eval_forward') {
        const obsArr = new Float32Array(req.obs);
        const model = req.weights ? createNeuralModel(req.weights) : opponentNeuralModel;
        const res = model.forward(obsArr);
        process.stdout.write(
          JSON.stringify({
            ok: true,
            logits: Array.from(res.logits),
            value: res.value,
          }) + '\n'
        );
      } else {
        process.stdout.write(JSON.stringify({ ok: false, error: `Unknown cmd: ${cmd}` }) + '\n');
      }
    } catch (err) {
      process.stdout.write(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.stack || err.message : String(err) }) + '\n'
      );
    }
  });
}
