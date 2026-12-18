import type {
  ActivePokemonState,
  BattleAction,
  BattleFieldConditions,
  BattleFormat,
} from '../types/pokemon';
import {
  ACTION_SPACE_SIZE,
  OBS_DIM,
  PROTECT_MOVE_IDS_SET,
  SPEED_CONTROL_MOVE_IDS_SET,
  encodeBattleObservation,
  estimateSingleTargetDamageFraction,
  evaluateBoardHeuristic,
  getEffectiveMoveType,
  getEffectiveSpeedEstimate,
  getEffectiveTypeMultiplier,
  getLegalSlotActions,
  getMatchingMegaForm,
  getMonTypes,
  getMovePriority,
  isMonAlive,
  isMonGrounded,
  isPriorityBlocked,
  sanitizeOpponentTeamForPublicInfo,
  type DoublesSlot0Context,
  type LegalSlotActions,
} from './battleEncoder';
import { ALL_ADJACENT_MOVE_IDS, resolveTurnCore } from './battleEngine';
import { getTypeEffectiveness } from '../data/typeChart';
import { NEURAL_WEIGHTS, type NeuralWeightsData } from './neuralWeights';

export interface NeuralForwardResult {
  logits: Float32Array;
  value: number;
}

export interface NeuralModel {
  weights: NeuralWeightsData;
  forward: (obs: Float32Array) => NeuralForwardResult;
}

interface DecodedTensors {
  fc1W: Float32Array;
  fc1B: Float32Array;
  ln1W: Float32Array;
  ln1B: Float32Array;
  fc2W: Float32Array;
  fc2B: Float32Array;
  ln2W: Float32Array;
  ln2B: Float32Array;
  policyW: Float32Array;
  policyB: Float32Array;
  valueW: Float32Array;
  valueB: Float32Array;
}

export function decodeFloat32Base64(b64: string, expectedLength: number): Float32Array {
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else if (typeof atob === 'function') {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
  } else {
    throw new Error('No Base64 decoder available in current runtime');
  }

  const expectedBytes = expectedLength * 4;
  if (bytes.byteLength !== expectedBytes) {
    throw new Error(
      `Neural tensor length mismatch: expected ${expectedBytes} bytes (${expectedLength} floats), got ${bytes.byteLength}`
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(expectedLength);
  for (let i = 0; i < expectedLength; i++) {
    out[i] = view.getFloat32(i * 4, true);
  }
  return out;
}

export function encodeFloat32Base64(arr: Float32Array): string {
  const bytes = new Uint8Array(arr.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < arr.length; i++) {
    view.setFloat32(i * 4, arr[i], true);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function linearLayer(
  input: Float32Array,
  inDim: number,
  outDim: number,
  weight: Float32Array,
  bias: Float32Array,
  out: Float32Array
): void {
  for (let o = 0; o < outDim; o++) {
    let acc = bias[o];
    const rowOffset = o * inDim;
    for (let i = 0; i < inDim; i++) {
      acc += weight[rowOffset + i] * input[i];
    }
    out[o] = acc;
  }
}

function layerNormTanhInPlace(
  vec: Float32Array,
  dim: number,
  gamma: Float32Array,
  beta: Float32Array
): void {
  let mean = 0;
  for (let i = 0; i < dim; i++) {
    mean += vec[i];
  }
  mean /= dim;

  let variance = 0;
  for (let i = 0; i < dim; i++) {
    const d = vec[i] - mean;
    variance += d * d;
  }
  variance /= dim;

  const invStd = 1 / Math.sqrt(variance + 1e-5);
  for (let i = 0; i < dim; i++) {
    const norm = (vec[i] - mean) * invStd;
    vec[i] = Math.tanh(norm * gamma[i] + beta[i]);
  }
}

export function createNeuralModel(weights: NeuralWeightsData): NeuralModel {
  if (weights.obsDim !== OBS_DIM) {
    throw new Error(`Expected obsDim=${OBS_DIM}, got ${weights.obsDim}`);
  }
  if (weights.actionDim !== ACTION_SPACE_SIZE) {
    throw new Error(`Expected actionDim=${ACTION_SPACE_SIZE}, got ${weights.actionDim}`);
  }

  const h1 = weights.hidden1;
  const h2 = weights.hidden2;

  const tensors: DecodedTensors = {
    fc1W: decodeFloat32Base64(weights.fc1W, h1 * OBS_DIM),
    fc1B: decodeFloat32Base64(weights.fc1B, h1),
    ln1W: decodeFloat32Base64(weights.ln1W, h1),
    ln1B: decodeFloat32Base64(weights.ln1B, h1),
    fc2W: decodeFloat32Base64(weights.fc2W, h2 * h1),
    fc2B: decodeFloat32Base64(weights.fc2B, h2),
    ln2W: decodeFloat32Base64(weights.ln2W, h2),
    ln2B: decodeFloat32Base64(weights.ln2B, h2),
    policyW: decodeFloat32Base64(weights.policyW, ACTION_SPACE_SIZE * h2),
    policyB: decodeFloat32Base64(weights.policyB, ACTION_SPACE_SIZE),
    valueW: decodeFloat32Base64(weights.valueW, h2),
    valueB: decodeFloat32Base64(weights.valueB, 1),
  };

  const buf1 = new Float32Array(h1);
  const buf2 = new Float32Array(h2);
  const valueBuf = new Float32Array(1);

  return {
    weights,
    forward(obs: Float32Array): NeuralForwardResult {
      if (obs.length !== OBS_DIM) {
        throw new Error(`Expected obs length ${OBS_DIM}, got ${obs.length}`);
      }
      linearLayer(obs, OBS_DIM, h1, tensors.fc1W, tensors.fc1B, buf1);
      layerNormTanhInPlace(buf1, h1, tensors.ln1W, tensors.ln1B);

      linearLayer(buf1, h1, h2, tensors.fc2W, tensors.fc2B, buf2);
      layerNormTanhInPlace(buf2, h2, tensors.ln2W, tensors.ln2B);

      const logits = new Float32Array(ACTION_SPACE_SIZE);
      linearLayer(buf2, h2, ACTION_SPACE_SIZE, tensors.policyW, tensors.policyB, logits);
      linearLayer(buf2, h2, 1, tensors.valueW, tensors.valueB, valueBuf);

      return {
        logits,
        value: Math.tanh(valueBuf[0]),
      };
    },
  };
}

let activeNeuralModel: NeuralModel | null = null;

export function getActiveNeuralModel(): NeuralModel {
  if (!activeNeuralModel) {
    activeNeuralModel = createNeuralModel(NEURAL_WEIGHTS);
  }
  return activeNeuralModel;
}

export function setActiveNeuralModel(weights: NeuralWeightsData): NeuralModel {
  activeNeuralModel = createNeuralModel(weights);
  return activeNeuralModel;
}

export function resetActiveNeuralModel(): NeuralModel {
  activeNeuralModel = createNeuralModel(NEURAL_WEIGHTS);
  return activeNeuralModel;
}

export function maskedSoftmax(
  logits: Float32Array,
  mask: Float32Array,
  temperature = 1.0
): Float32Array {
  const probs = new Float32Array(logits.length);
  const legalIndices: number[] = [];
  let bestIdx = -1;
  let bestLogit = -Infinity;

  for (let i = 0; i < logits.length; i++) {
    if (mask[i] > 0) {
      legalIndices.push(i);
      const val = Number.isFinite(logits[i]) ? logits[i] : 0;
      if (val > bestLogit) {
        bestLogit = val;
        bestIdx = i;
      }
    }
  }

  if (legalIndices.length === 0) {
    probs[0] = 1;
    return probs;
  }

  if (temperature <= 1e-6) {
    probs[bestIdx >= 0 ? bestIdx : legalIndices[0]] = 1;
    return probs;
  }

  const invTemp = 1 / temperature;
  let sum = 0;
  for (const idx of legalIndices) {
    const val = Number.isFinite(logits[idx]) ? logits[idx] : 0;
    const e = Math.exp(Math.max(-40, Math.min(40, (val - bestLogit) * invTemp)));
    probs[idx] = e;
    sum += e;
  }

  if (sum <= 0 || !Number.isFinite(sum)) {
    const uniform = 1 / legalIndices.length;
    for (const idx of legalIndices) probs[idx] = uniform;
    return probs;
  }

  for (const idx of legalIndices) {
    probs[idx] /= sum;
  }
  return probs;
}

function sampleFromProbs(probs: Float32Array, deterministic: boolean): number {
  let bestIdx = 0;
  let bestProb = -1;
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] > bestProb) {
      bestProb = probs[i];
      bestIdx = i;
    }
  }
  if (deterministic) return bestIdx;

  const r = Math.random();
  let cum = 0;
  for (let i = 0; i < probs.length; i++) {
    cum += probs[i];
    if (r <= cum && probs[i] > 0) return i;
  }
  return bestIdx;
}

function buildSlot0ContextFromAction(action: BattleAction): DoublesSlot0Context {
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

function isGuaranteedFailMove(mon: ActivePokemonState, moveId: string): boolean {
  return (moveId === 'fake_out' || moveId === 'first_impression') && (mon.turnsOnField || 1) > 1;
}

function adjustLogitsForKnownConstraints(
  logits: Float32Array,
  legal: LegalSlotActions,
  actor: ActivePokemonState
): Float32Array {
  const out = logitsClamp(logits);
  let hasNonFail = false;
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    const act = legal.actions[i];
    if (legal.mask[i] > 0 && act) {
      if (act.type === 'SWITCH' || !isGuaranteedFailMove(actor, act.moveId || '')) {
        hasNonFail = true;
        break;
      }
    }
  }
  if (hasNonFail) {
    for (let i = 0; i < 16; i++) {
      const act = legal.actions[i];
      if (legal.mask[i] > 0 && act && isGuaranteedFailMove(actor, act.moveId || '')) {
        out[i] -= 15;
      }
    }
  }
  return out;
}

function selectSidePolicyActions(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isMySideHost: boolean;
  playerId: string;
  deterministic: boolean;
  temperature: number;
  model: NeuralModel;
}): BattleAction[] {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    isMySideHost,
    playerId,
    deterministic,
    temperature,
    model,
  } = params;

  const publicOppTeam = sanitizeOpponentTeamForPublicInfo(oppTeam, oppActiveIndices);
  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  if (aliveMyActive.length === 0) return [];

  const chosen: BattleAction[] = [];
  let slot0Context: DoublesSlot0Context | undefined;

  for (let alivePos = 0; alivePos < aliveMyActive.length; alivePos++) {
    const actor = myTeam[aliveMyActive[alivePos]];
    const legal = getLegalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam: publicOppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: alivePos,
      playerId,
      slot0Context,
    });
    const obs = encodeBattleObservation({
      myTeam,
      myActiveIndices,
      oppTeam: publicOppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: alivePos,
      isMySideHost,
      slot0Context,
    });
    const { logits } = model.forward(obs);
    const adjusted = adjustLogitsForKnownConstraints(logits, legal, actor);
    const tacticalScores = scoreTacticalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam: publicOppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: alivePos,
      isMySideHost,
      legal,
      allowUtility: true,
      slot0Context,
    });
    const fused = fuseNeuralAndTacticalLogits(
      adjusted,
      tacticalScores,
      legal.mask,
      model.weights.source
    );
    const probs = maskedSoftmax(fused, legal.mask, deterministic ? 0 : temperature);
    const pickedIdx = sampleFromProbs(probs, deterministic);
    const act = legal.actions[pickedIdx] ?? legal.actions.find((a) => a !== null);
    if (act) {
      chosen.push(act);
      if (alivePos === 0 && aliveMyActive.length > 1) {
        slot0Context = buildSlot0ContextFromAction(act);
      }
    }
  }

  return chosen;
}

/**
 * Master difficulty: Fast 3×1 Neural Policy + Value lookahead across active slots.
 * Strictly zero-peeking: never sees unrevealed opponent bench or player's move.
 */
export function chooseNeuralTurnActions(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isCpuHost?: boolean;
  deterministic?: boolean;
  model?: NeuralModel;
}): BattleAction[] {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    isCpuHost = false,
    deterministic = false,
    model = getActiveNeuralModel(),
  } = params;

  return runNeuralLookaheadSearch({
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    isCpuHost,
    model,
    maxCpuCandidates: 4,
    maxOppCandidates: 1,
    includeAggressiveThreat: false,
    worstCaseWeight: 0.0,
    priorWeight: 0.06,
    maxValueTrust: 0.35,
    deterministic,
  });
}

interface JointCandidate {
  actions: BattleAction[];
  prior: number;
  hasSwitch: boolean;
}

function actionSignature(actions: BattleAction[]): string {
  return actions
    .map((a) =>
      a.type === 'SWITCH'
        ? `S:${a.switchToTeamIndex}`
        : `M:${a.moveId}:${a.targetSlot ?? 0}:${a.megaEvolve ? 1 : 0}`
    )
    .join('|');
}

const SETUP_STATUS_MOVE_IDS = new Set([
  'nasty_plot',
  'swords_dance',
  'calm_mind',
  'dragon_dance',
  'quiver_dance',
  'bulk_up',
  'shell_smash',
  'iron_defense',
  'agility',
  'coil',
  'belly_drum',
]);

const RECOVERY_STATUS_MOVE_IDS = new Set([
  'recover',
  'roost',
  'synthesis',
  'moonlight',
  'morning_sun',
  'milk_drink',
  'soft_boiled',
  'slack_off',
  'shore_up',
  'strength_sap',
  'life_dew',
]);

const SPREAD_DEBUFF_MOVE_IDS = new Set(['icy_wind', 'electroweb', 'snarl', 'bulldoze']);
const PIVOT_ATTACK_MOVE_IDS = new Set(['u_turn', 'volt_switch', 'flip_turn']);

function scoreTacticalSlotActions(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  actorAlivePos: number;
  isMySideHost: boolean;
  legal: LegalSlotActions;
  allowUtility: boolean;
  slot0Context?: DoublesSlot0Context;
}): Float32Array {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    actorAlivePos,
    isMySideHost,
    legal,
    allowUtility,
    slot0Context,
  } = params;

  const scores = new Float32Array(ACTION_SPACE_SIZE).fill(-10);
  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  const aliveOppActive = oppActiveIndices.filter((idx) => isMonAlive(oppTeam[idx]));
  const actorTeamIdx = aliveMyActive[actorAlivePos];
  const actor = actorTeamIdx !== undefined ? myTeam[actorTeamIdx] : undefined;
  if (!actor || !isMonAlive(actor)) return scores;

  const allyTeamIdx = aliveMyActive.find((idx) => idx !== actorTeamIdx);
  const allyMon = allyTeamIdx !== undefined ? myTeam[allyTeamIdx] : undefined;
  const livingFoes = aliveOppActive.map((idx) => oppTeam[idx]);
  const myFaintedCount = myTeam.filter((p) => !isMonAlive(p)).length;
  const hasLivingBench = myTeam.some((p, idx) => !myActiveIndices.includes(idx) && isMonAlive(p));

  const threatInFor = (mon: ActivePokemonState): number => {
    if (livingFoes.length === 0) return 1.0;
    const monTypes = getMonTypes(mon);
    let worst = 0.5;
    for (const foe of livingFoes) {
      for (const fType of getMonTypes(foe)) {
        let eff = getTypeEffectiveness(fType, monTypes);
        if (fType === 'Ground' && !isMonGrounded(mon)) eff = 0;
        if (eff > worst) worst = eff;
      }
    }
    return worst;
  };

  const bestOutFor = (mon: ActivePokemonState): number => {
    if (livingFoes.length === 0) return 1.0;
    let best = 0.25;
    for (const foe of livingFoes) {
      for (const mEntry of mon.moves) {
        if (mEntry.currentPp <= 0 || mEntry.move.category === 'Status' || mEntry.move.power <= 0) {
          continue;
        }
        const mType = getEffectiveMoveType(mEntry.move, mon, fieldConditions);
        const eff = getEffectiveTypeMultiplier(mEntry.move, mType, mon, foe);
        if (eff > best) best = eff;
      }
    }
    return best;
  };

  const actorThreatIn = threatInFor(actor);

  const myAvgSpe =
    aliveMyActive.reduce(
      (s, idx) => s + getEffectiveSpeedEstimate(myTeam[idx], isMySideHost, fieldConditions),
      0
    ) / Math.max(1, aliveMyActive.length);
  const oppAvgSpe =
    livingFoes.reduce(
      (s, f) => s + getEffectiveSpeedEstimate(f, !isMySideHost, fieldConditions),
      0
    ) / Math.max(1, livingFoes.length);

  for (let i = 0; i < 16; i++) {
    const act = legal.actions[i];
    if (legal.mask[i] <= 0 || !act || act.type !== 'MOVE' || !act.moveId) continue;
    if (isGuaranteedFailMove(actor, act.moveId)) {
      scores[i] = -10;
      continue;
    }

    const mEntry = actor.moves.find((m) => m.move.id === act.moveId);
    if (!mEntry) continue;
    const move = mEntry.move;
    const willMega = act.megaEvolve ? getMatchingMegaForm(actor) : null;
    const megaBonus = willMega ? 0.08 : 0;

    let score = -0.5;
    if (move.category !== 'Status' && move.power > 0) {
      const priority = getMovePriority(move, actor, fieldConditions);
      const isAllAdjacent = move.target === 'AllAdjacent' || ALL_ADJACENT_MOVE_IDS.has(move.id);
      const isSpread =
        move.target === 'SpreadEnemies' ||
        isAllAdjacent ||
        (move.id === 'expanding_force' &&
          fieldConditions.terrain === 'Psychic' &&
          isMonGrounded(actor));
      const accMult = 0.78 + 0.22 * ((move.accuracy || 100) / 100);

      if (isSpread && format === 'Doubles' && livingFoes.length > 0) {
        let sumFrac = 0;
        let koBonus = 0;
        let hitAny = false;
        for (const foe of livingFoes) {
          if (isPriorityBlocked(priority, foe, livingFoes, fieldConditions)) continue;
          const est = estimateSingleTargetDamageFraction(
            move,
            actor,
            foe,
            fieldConditions,
            livingFoes.length > 1,
            myFaintedCount,
            willMega,
            !isMySideHost
          );
          if (est.eff > 0) {
            hitAny = true;
            sumFrac += Math.min(1.1, est.maxHpFraction) * accMult;
            if (est.currentHpFraction >= 1.0) koBonus += 0.8;
          }
        }
        if (isAllAdjacent && allyMon && !allyMon.isProtecting && allyMon.ability !== 'Telepathy') {
          const allyEst = estimateSingleTargetDamageFraction(
            move,
            actor,
            allyMon,
            fieldConditions,
            true,
            myFaintedCount,
            willMega,
            isMySideHost
          );
          sumFrac -= Math.min(1.8, allyEst.maxHpFraction * 1.65);
        }
        if (!hitAny && koBonus === 0) {
          score = -2.5;
        } else {
          score = sumFrac + koBonus + megaBonus;
          if (SPREAD_DEBUFF_MOVE_IDS.has(move.id)) score += 0.16;
        }
      } else {
        const targetTeamIdx = oppActiveIndices[act.targetSlot ?? 0];
        const foe = targetTeamIdx !== undefined ? oppTeam[targetTeamIdx] : livingFoes[0];
        if (!foe || !isMonAlive(foe)) {
          score = -0.2;
        } else if (isPriorityBlocked(priority, foe, livingFoes, fieldConditions)) {
          score = -2.5;
        } else if (move.id === 'fake_out') {
          score = foe.ability === 'Inner Focus' ? -1.5 : 1.28 + megaBonus;
        } else {
          const est = estimateSingleTargetDamageFraction(
            move,
            actor,
            foe,
            fieldConditions,
            false,
            myFaintedCount,
            willMega,
            !isMySideHost
          );
          if (est.eff === 0) {
            score = -2.5;
          } else {
            const efBoost =
              move.id === 'expanding_force' &&
              fieldConditions.terrain === 'Psychic' &&
              isMonGrounded(actor)
                ? 1.4
                : 1.0;
            const maxFrac = est.maxHpFraction * efBoost;
            const curFrac = est.currentHpFraction * efBoost;
            score =
              Math.min(1.25, maxFrac) * accMult +
              (curFrac >= 1.0 ? 0.9 : 0) +
              (priority > 0 && curFrac >= 1.0 ? 0.2 : 0) +
              megaBonus;
            if (SPREAD_DEBUFF_MOVE_IDS.has(move.id)) score += 0.16;
            if (PIVOT_ATTACK_MOVE_IDS.has(move.id) && hasLivingBench) score += 0.08;
          }
        }
      }
    } else if (!allowUtility) {
      score = -0.8;
    } else {
      const targetTeamIdx = oppActiveIndices[act.targetSlot ?? 0];
      const foeTarget = targetTeamIdx !== undefined ? oppTeam[targetTeamIdx] : livingFoes[0];
      const actorHpFrac = actor.currentHp / Math.max(1, actor.maxStats.hp);

      if (move.id === 'tailwind') {
        const myTw = isMySideHost ? fieldConditions.tailwindTeam1 : fieldConditions.tailwindTeam2;
        const inTr = Boolean(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);
        score = (myTw || 0) > 0 || inTr ? -2.0 : 1.15 + megaBonus;
      } else if (move.id === 'trick_room') {
        const tr = Boolean(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);
        score = tr ? -2.0 : myAvgSpe < oppAvgSpe * 0.95 ? 1.22 + megaBonus : -1.8;
      } else if (move.statusEffect === 'Sleep') {
        const sleepBlocked =
          !foeTarget ||
          !isMonAlive(foeTarget) ||
          Boolean(foeTarget.status) ||
          foeTarget.ability === 'Good as Gold' ||
          ((move.id === 'spore' || move.id === 'sleep_powder') &&
            getMonTypes(foeTarget).includes('Grass')) ||
          ((fieldConditions.terrain === 'Electric' || fieldConditions.terrain === 'Misty') &&
            isMonGrounded(foeTarget));
        score = sleepBlocked ? -2.0 : 1.12 + megaBonus;
      } else if (move.id === 'follow_me' || move.id === 'rage_powder') {
        score =
          format === 'Doubles' && allyMon && actorHpFrac > 0.3 && !slot0Context?.queuedRedirect
            ? 0.82 + megaBonus
            : -1.5;
      } else if (PROTECT_MOVE_IDS_SET.has(move.id)) {
        const decayed =
          (actor.consecutiveProtectCount || 0) > 0 ||
          Boolean(actor.lastUsedMoveId && PROTECT_MOVE_IDS_SET.has(actor.lastUsedMoveId));
        if (decayed) score = -2.2;
        else if (format === 'Singles') score = -0.25;
        else if (slot0Context?.queuedProtect) score = -0.85;
        else score = 0.16;
      } else if (move.id === 'wide_guard' || move.id === 'quick_guard') {
        score = format === 'Singles' ? -2.0 : 0.22;
      } else if (move.id === 'parting_shot') {
        score =
          hasLivingBench &&
          foeTarget &&
          isMonAlive(foeTarget) &&
          foeTarget.ability !== 'Good as Gold'
            ? 0.85 + megaBonus
            : -1.5;
      } else if (move.statusEffect === 'Burn' || move.statusEffect === 'Paralysis') {
        const foeTypes = foeTarget && isMonAlive(foeTarget) ? getMonTypes(foeTarget) : [];
        let blocked =
          !foeTarget ||
          !isMonAlive(foeTarget) ||
          Boolean(foeTarget.status) ||
          foeTarget.ability === 'Good as Gold' ||
          (fieldConditions.terrain === 'Misty' && isMonGrounded(foeTarget));
        if (!blocked && foeTarget) {
          if (move.statusEffect === 'Burn') {
            blocked = foeTypes.includes('Fire') || foeTarget.ability === 'Water Veil';
          } else {
            blocked =
              foeTypes.includes('Electric') ||
              (move.type === 'Electric' && foeTypes.includes('Ground')) ||
              foeTarget.ability === 'Limber';
          }
        }
        score = blocked
          ? -1.8
          : 0.72 +
            (move.statusEffect === 'Burn' &&
            foeTarget &&
            foeTarget.maxStats.attack > foeTarget.maxStats.spAtk
              ? 0.2
              : 0) +
            megaBonus;
      } else if (SETUP_STATUS_MOVE_IDS.has(move.id)) {
        const relevantStage =
          move.id === 'iron_defense'
            ? actor.statStages.defense
            : move.id === 'agility'
              ? actor.statStages.speed
              : Math.max(actor.statStages.attack, actor.statStages.spAtk);
        const usefulDefense =
          move.id !== 'iron_defense' ||
          actor.moves.some((m) => m.move.id === 'body_press') ||
          livingFoes.some((f) => f.maxStats.attack >= f.maxStats.spAtk);
        score =
          actorHpFrac >= 0.72 && relevantStage < 2 && actorThreatIn <= 1.0 && usefulDefense
            ? 0.62 + megaBonus
            : -1.4;
      } else if (RECOVERY_STATUS_MOVE_IDS.has(move.id)) {
        score = actorHpFrac < 0.52 ? 0.95 + megaBonus : -1.6;
      } else if (move.id === 'reflect' || move.id === 'light_screen' || move.id === 'aurora_veil') {
        const screenReady =
          (move.id === 'reflect' &&
            !(isMySideHost ? fieldConditions.reflectTeam1 : fieldConditions.reflectTeam2)) ||
          (move.id === 'light_screen' &&
            !(isMySideHost ? fieldConditions.lightScreenTeam1 : fieldConditions.lightScreenTeam2)) ||
          (move.id === 'aurora_veil' &&
            fieldConditions.weather === 'Snow' &&
            !(isMySideHost ? fieldConditions.auroraVeilTeam1 : fieldConditions.auroraVeilTeam2));
        score = screenReady ? 0.85 + megaBonus : -2.0;
      } else if (move.id === 'trick' || move.id === 'switcheroo') {
        const hasChoice =
          actor.item === 'choice_scarf' ||
          actor.item === 'choice_band' ||
          actor.item === 'choice_specs';
        score =
          hasChoice && !actor.itemConsumed && actor.lastUsedMoveId !== move.id
            ? 0.55 + megaBonus
            : -1.8;
      } else if (move.id === 'stealth_rock') {
        const oppHasSr = isMySideHost
          ? Boolean(fieldConditions.stealthRockTeam2)
          : Boolean(fieldConditions.stealthRockTeam1);
        const foeAliveCount = oppTeam.filter(isMonAlive).length;
        score = !oppHasSr && foeAliveCount > 1 ? 0.62 + megaBonus : -2.0;
      } else if (move.id === 'taunt') {
        score =
          foeTarget &&
          isMonAlive(foeTarget) &&
          !(foeTarget.tauntTurns && foeTarget.tauntTurns > 0) &&
          foeTarget.ability !== 'Good as Gold' &&
          actor.lastUsedMoveId !== move.id
            ? 0.52 + megaBonus
            : -1.8;
      } else {
        score = actor.lastUsedMoveId === move.id ? -1.5 : -0.25 + megaBonus;
      }
    }

    scores[i] = score;
  }

  // Voluntary switches (slots 16..19)
  let computedActorBestOut = false;
  let actorBestOut = 1.0;
  const boostPenalty =
    actor.statStages.attack >= 2 || actor.statStages.spAtk >= 2 ? 0.45 : 0;

  for (let i = 16; i < ACTION_SPACE_SIZE; i++) {
    const act = legal.actions[i];
    if (legal.mask[i] <= 0 || !act || act.type !== 'SWITCH' || act.switchToTeamIndex === undefined) {
      continue;
    }
    if (!allowUtility) {
      scores[i] = -2.0;
      continue;
    }
    const candMon = myTeam[act.switchToTeamIndex];
    if (!candMon || !isMonAlive(candMon)) continue;

    if (!computedActorBestOut) {
      actorBestOut = bestOutFor(actor);
      computedActorBestOut = true;
    }

    const candThreatIn = threatInFor(candMon);
    const candBestOut = bestOutFor(candMon);
    const hpRatio = candMon.currentHp / Math.max(1, candMon.maxStats.hp);
    const rawSwitchScore =
      0.42 * (actorThreatIn - candThreatIn) +
      0.28 * (candBestOut - actorBestOut) -
      0.65 -
      (hpRatio < 0.35 ? 0.35 : 0) -
      boostPenalty;
    scores[i] = Math.max(-1.5, Math.min(1.35, rawSwitchScore));
  }

  return scores;
}

function pickTacticalSlotActionIndex(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  actorAlivePos: number;
  isMySideHost: boolean;
  legal: LegalSlotActions;
  allowUtility: boolean;
  slot0Context?: DoublesSlot0Context;
}): number {
  const scores = scoreTacticalSlotActions(params);
  let bestIdx = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < 16; i++) {
    if (params.legal.mask[i] > 0 && params.legal.actions[i] && scores[i] > bestScore) {
      bestScore = scores[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

function fuseNeuralAndTacticalLogits(
  nnLogits: Float32Array,
  tacticalScores: Float32Array,
  mask: Float32Array,
  source: NeuralWeightsData['source']
): Float32Array {
  const out = new Float32Array(ACTION_SPACE_SIZE).fill(-1e9);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    if (mask[i] > 0) {
      const val = Number.isFinite(nnLogits[i]) ? nnLogits[i] : 0;
      sum += val;
      count += 1;
    }
  }
  if (count === 0) return out;

  const mean = sum / count;
  let varSum = 0;
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    if (mask[i] > 0) {
      const d = (Number.isFinite(nnLogits[i]) ? nnLogits[i] : 0) - mean;
      varSum += d * d;
    }
  }
  const std = Math.max(0.5, Math.sqrt(varSum / count));

  const nnW = source === 'bootstrap' ? 0.42 : source === 'self_play' ? 0.65 : 0.85;
  const tacW = source === 'bootstrap' ? 2.75 : source === 'self_play' ? 2.45 : 2.15;

  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    if (mask[i] <= 0) continue;
    if (tacticalScores[i] <= -5) {
      out[i] = -15;
    } else {
      const val = Number.isFinite(nnLogits[i]) ? nnLogits[i] : 0;
      out[i] = nnW * ((val - mean) / std) + tacW * tacticalScores[i];
    }
  }
  return out;
}

function topActionIndices(
  probs: Float32Array,
  legal: LegalSlotActions,
  maxNonSwitch: number,
  includeBestSwitch: boolean,
  extraMoveIdx = -1
): number[] {
  const scored: { idx: number; p: number; isSwitch: boolean }[] = [];
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    if (legal.mask[i] > 0 && legal.actions[i]) {
      scored.push({ idx: i, p: probs[i], isSwitch: i >= 16 });
    }
  }
  scored.sort((a, b) => b.p - a.p);

  const selected: number[] = [];
  if (extraMoveIdx >= 0 && legal.mask[extraMoveIdx] > 0 && legal.actions[extraMoveIdx]) {
    selected.push(extraMoveIdx);
  }
  for (const item of scored) {
    if (selected.length >= maxNonSwitch) break;
    if (!item.isSwitch && !selected.includes(item.idx)) {
      selected.push(item.idx);
    }
  }

  if (includeBestSwitch) {
    const bestSwitch = scored.find((s) => s.isSwitch);
    if (bestSwitch && !selected.includes(bestSwitch.idx)) {
      selected.push(bestSwitch.idx);
    }
  }

  if (selected.length === 0 && scored.length > 0) {
    selected.push(scored[0].idx);
  }
  return selected;
}

function generateJointCandidates(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isMySideHost: boolean;
  playerId: string;
  maxCandidates: number;
  includeSwitchDiversity: boolean;
  extraTactical: boolean;
  model: NeuralModel;
}): JointCandidate[] {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    isMySideHost,
    playerId,
    maxCandidates,
    includeSwitchDiversity,
    extraTactical,
    model,
  } = params;

  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  if (aliveMyActive.length === 0) return [];

  const actor0 = myTeam[aliveMyActive[0]];
  const legal0 = getLegalSlotActions({
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    actorAlivePos: 0,
    playerId,
  });
  const obs0 = encodeBattleObservation({
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    actorAlivePos: 0,
    isMySideHost,
  });
  const logits0 = adjustLogitsForKnownConstraints(model.forward(obs0).logits, legal0, actor0);
  let probs0: Float32Array;
  let tactical0 = -1;
  if (extraTactical) {
    const tacticalScores0 = scoreTacticalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: 0,
      isMySideHost,
      legal: legal0,
      allowUtility: true,
    });
    const fused0 = fuseNeuralAndTacticalLogits(
      logits0,
      tacticalScores0,
      legal0.mask,
      model.weights.source
    );
    probs0 = maskedSoftmax(fused0, legal0.mask, 1.35);
    let bestT0 = -Infinity;
    for (let i = 0; i < 16; i++) {
      if (legal0.mask[i] > 0 && legal0.actions[i] && tacticalScores0[i] > bestT0) {
        bestT0 = tacticalScores0[i];
        tactical0 = i;
      }
    }
  } else {
    probs0 = maskedSoftmax(logits0, legal0.mask, 1.5);
  }

  if (aliveMyActive.length === 1) {
    const indices = topActionIndices(
      probs0,
      legal0,
      includeSwitchDiversity ? Math.max(1, maxCandidates - 1) : maxCandidates,
      includeSwitchDiversity,
      tactical0
    ).slice(0, maxCandidates);

    return indices
      .map((idx) => {
        const act = legal0.actions[idx];
        if (!act) return null;
        return {
          actions: [act],
          prior: Math.max(1e-4, probs0[idx]),
          hasSwitch: act.type === 'SWITCH',
        };
      })
      .filter((c): c is JointCandidate => c !== null);
  }

  // Doubles: combine top slot 0 actions with compatible slot 1 actions
  const s0List = topActionIndices(probs0, legal0, extraTactical ? 3 : 2, includeSwitchDiversity, tactical0);

  const jointPool: JointCandidate[] = [];
  const seenKeys = new Set<string>();
  let bestTacticalPair: JointCandidate | null = null;

  for (const idx0 of s0List) {
    const act0 = legal0.actions[idx0];
    if (!act0) continue;
    const ctx = buildSlot0ContextFromAction(act0);
    const actor1 = myTeam[aliveMyActive[1]];
    const legal1 = getLegalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: 1,
      playerId,
      slot0Context: ctx,
    });
    const obs1 = encodeBattleObservation({
      myTeam,
      myActiveIndices,
      oppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: 1,
      isMySideHost,
      slot0Context: ctx,
    });
    const logits1 = adjustLogitsForKnownConstraints(model.forward(obs1).logits, legal1, actor1);
    let probs1: Float32Array;
    let tactical1 = -1;
    if (extraTactical) {
      const tacticalScores1 = scoreTacticalSlotActions({
        myTeam,
        myActiveIndices,
        oppTeam,
        oppActiveIndices,
        fieldConditions,
        format,
        actorAlivePos: 1,
        isMySideHost,
        legal: legal1,
        allowUtility: true,
        slot0Context: ctx,
      });
      const fused1 = fuseNeuralAndTacticalLogits(
        logits1,
        tacticalScores1,
        legal1.mask,
        model.weights.source
      );
      probs1 = maskedSoftmax(fused1, legal1.mask, 1.35);
      let bestT1 = -Infinity;
      for (let i = 0; i < 16; i++) {
        if (legal1.mask[i] > 0 && legal1.actions[i] && tacticalScores1[i] > bestT1) {
          bestT1 = tacticalScores1[i];
          tactical1 = i;
        }
      }
    } else {
      probs1 = maskedSoftmax(logits1, legal1.mask, 1.5);
    }
    const s1List = topActionIndices(probs1, legal1, extraTactical ? 3 : 2, includeSwitchDiversity, tactical1);

    for (const idx1 of s1List) {
      const act1 = legal1.actions[idx1];
      if (!act1) continue;
      if (act0.megaEvolve && act1.megaEvolve) continue;
      if (
        act0.type === 'SWITCH' &&
        act1.type === 'SWITCH' &&
        act0.switchToTeamIndex === act1.switchToTeamIndex
      ) {
        continue;
      }
      const cand: JointCandidate = {
        actions: [act0, act1],
        prior: Math.max(1e-6, probs0[idx0] * probs1[idx1]),
        hasSwitch: act0.type === 'SWITCH' || act1.type === 'SWITCH',
      };
      const sig = actionSignature(cand.actions);
      if (seenKeys.has(sig)) continue;
      seenKeys.add(sig);
      jointPool.push(cand);

      if (extraTactical && idx0 === tactical0 && idx1 === tactical1 && !bestTacticalPair) {
        bestTacticalPair = cand;
      }
    }
  }

  jointPool.sort((a, b) => b.prior - a.prior);
  const chosen: JointCandidate[] = [];
  const chosenSigs = new Set<string>();

  if (bestTacticalPair) {
    chosen.push(bestTacticalPair);
    chosenSigs.add(actionSignature(bestTacticalPair.actions));
  }

  for (const cand of jointPool) {
    if (chosen.length >= maxCandidates) break;
    if (cand.hasSwitch && chosen.some((c) => c.hasSwitch)) continue;
    const sig = actionSignature(cand.actions);
    if (!chosenSigs.has(sig)) {
      chosen.push(cand);
      chosenSigs.add(sig);
    }
  }

  for (const cand of jointPool) {
    if (chosen.length >= maxCandidates) break;
    const sig = actionSignature(cand.actions);
    if (!chosenSigs.has(sig)) {
      chosen.push(cand);
      chosenSigs.add(sig);
    }
  }

  return chosen;
}

function logitsClamp(logits: Float32Array): Float32Array {
  const out = new Float32Array(logits.length);
  for (let i = 0; i < logits.length; i++) {
    out[i] = Number.isFinite(logits[i]) ? Math.max(-20, Math.min(20, logits[i])) : 0;
  }
  return out;
}

function buildAggressiveThreatCandidate(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isMySideHost: boolean;
  playerId: string;
}): JointCandidate | null {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    isMySideHost,
    playerId,
  } = params;

  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  if (aliveMyActive.length === 0) return null;

  const acts: BattleAction[] = [];
  let ctx: DoublesSlot0Context | undefined;
  for (let pos = 0; pos < aliveMyActive.length; pos++) {
    const legal = getLegalSlotActions({
      myTeam,
      myActiveIndices,
      oppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: pos,
      playerId,
      slot0Context: ctx,
    });
    const idx = pickTacticalSlotActionIndex({
      myTeam,
      myActiveIndices,
      oppTeam,
      oppActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: pos,
      isMySideHost,
      legal,
      allowUtility: false,
    });
    const act = (idx >= 0 ? legal.actions[idx] : null) ?? legal.actions.find((a) => a !== null);
    if (act) {
      acts.push(act);
      if (pos === 0 && aliveMyActive.length > 1) ctx = buildSlot0ContextFromAction(act);
    }
  }

  return acts.length > 0 ? { actions: acts, prior: 0.25, hasSwitch: false } : null;
}

function computeCandidateTempoPenalty(
  cand: JointCandidate,
  cpuTeam: ActivePokemonState[],
  aliveCpuActive: number[]
): number {
  let penalty = 0;
  let protectCount = 0;

  for (const act of cand.actions) {
    const teamIdx = aliveCpuActive[act.actorIndex];
    const actor = teamIdx !== undefined ? cpuTeam[teamIdx] : undefined;

    if (act.type === 'SWITCH') {
      penalty += 0.09;
      continue;
    }

    const moveId = act.moveId || '';
    if (actor && isGuaranteedFailMove(actor, moveId)) {
      penalty += 0.5;
    }

    if (
      PROTECT_MOVE_IDS_SET.has(moveId) ||
      moveId === 'wide_guard' ||
      moveId === 'quick_guard'
    ) {
      protectCount += 1;
      penalty += 0.15;
      if (
        actor &&
        ((actor.consecutiveProtectCount || 0) >= 1 ||
          (actor.lastUsedMoveId && PROTECT_MOVE_IDS_SET.has(actor.lastUsedMoveId)))
      ) {
        penalty += 0.30;
      }
    }
  }

  if (protectCount >= 2) {
    penalty += 0.18;
  }

  return penalty;
}

function runNeuralLookaheadSearch(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isCpuHost: boolean;
  model: NeuralModel;
  maxCpuCandidates: number;
  maxOppCandidates: number;
  includeAggressiveThreat: boolean;
  worstCaseWeight: number;
  priorWeight: number;
  maxValueTrust: number;
  deterministic?: boolean;
}): BattleAction[] {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    isCpuHost,
    model,
    maxCpuCandidates,
    maxOppCandidates,
    includeAggressiveThreat,
    worstCaseWeight,
    priorWeight,
    maxValueTrust,
    deterministic = true,
  } = params;

  const aliveCpuActive = cpuActiveIndices.filter((idx) => isMonAlive(cpuTeam[idx]));
  if (aliveCpuActive.length === 0) return [];

  const publicOppTeam = sanitizeOpponentTeamForPublicInfo(playerTeam, playerActiveIndices);
  const publicCpuTeamForOpp = sanitizeOpponentTeamForPublicInfo(cpuTeam, cpuActiveIndices);

  const cpuPlayerId = isCpuHost ? 'host' : 'cpu';
  const oppPlayerId = isCpuHost ? 'cpu' : 'p1';

  const cpuCandidates = generateJointCandidates({
    myTeam: cpuTeam,
    myActiveIndices: cpuActiveIndices,
    oppTeam: publicOppTeam,
    oppActiveIndices: playerActiveIndices,
    fieldConditions,
    format,
    isMySideHost: isCpuHost,
    playerId: cpuPlayerId,
    maxCandidates: maxCpuCandidates,
    includeSwitchDiversity: true,
    extraTactical: true,
    model,
  });

  if (cpuCandidates.length === 0) {
    return selectSidePolicyActions({
      myTeam: cpuTeam,
      myActiveIndices: cpuActiveIndices,
      oppTeam: publicOppTeam,
      oppActiveIndices: playerActiveIndices,
      fieldConditions,
      format,
      isMySideHost: isCpuHost,
      playerId: cpuPlayerId,
      deterministic,
      temperature: 0.06,
      model,
    });
  }
  if (cpuCandidates.length === 1) {
    return cpuCandidates[0].actions;
  }

  let oppCandidates = generateJointCandidates({
    myTeam: publicOppTeam,
    myActiveIndices: playerActiveIndices,
    oppTeam: publicCpuTeamForOpp,
    oppActiveIndices: cpuActiveIndices,
    fieldConditions,
    format,
    isMySideHost: !isCpuHost,
    playerId: oppPlayerId,
    maxCandidates: maxOppCandidates,
    includeSwitchDiversity: false,
    extraTactical: true,
    model,
  });

  if (includeAggressiveThreat) {
    const threatCand = buildAggressiveThreatCandidate({
      myTeam: publicOppTeam,
      myActiveIndices: playerActiveIndices,
      oppTeam: publicCpuTeamForOpp,
      oppActiveIndices: cpuActiveIndices,
      fieldConditions,
      format,
      isMySideHost: !isCpuHost,
      playerId: oppPlayerId,
    });
    if (threatCand) {
      const threatSig = actionSignature(threatCand.actions);
      if (!oppCandidates.some((c) => actionSignature(c.actions) === threatSig)) {
        oppCandidates.push(threatCand);
      }
    }
  }

  if (oppCandidates.length === 0) {
    oppCandidates = [{ actions: [], prior: 1, hasSwitch: false }];
  }

  let oppPriorSum = 0;
  for (const oc of oppCandidates) oppPriorSum += oc.prior;
  const oppWeights = oppCandidates.map((oc) =>
    oppPriorSum > 0 ? oc.prior / oppPriorSum : 1 / oppCandidates.length
  );

  const effValueTrust = Math.min(maxValueTrust, Math.max(0, model.weights.valueTrust ?? 0.35));
  let bestCandidate = cpuCandidates[0];
  let bestUtility = -Infinity;

  const origRandom = Math.random;
  try {
    Math.random = () => 0.5;

    for (const cpuCand of cpuCandidates) {
      let expectedVal = 0;
      let worstVal = Infinity;

      for (let j = 0; j < oppCandidates.length; j++) {
        const oppCand = oppCandidates[j];
        const res = isCpuHost
          ? resolveTurnCore(
              cpuCand.actions,
              oppCand.actions,
              cpuTeam,
              publicOppTeam,
              fieldConditions,
              [...cpuActiveIndices],
              [...playerActiveIndices],
              format
            )
          : resolveTurnCore(
              oppCand.actions,
              cpuCand.actions,
              publicOppTeam,
              cpuTeam,
              fieldConditions,
              [...playerActiveIndices],
              [...cpuActiveIndices],
              format
            );

        let leafScore: number;
        if (res.winner) {
          if (res.winner === 'Draw') {
            leafScore = 0;
          } else if (
            (isCpuHost && res.winner === 'Player') ||
            (!isCpuHost && res.winner === 'Opponent')
          ) {
            leafScore = 1.0;
          } else {
            leafScore = -1.0;
          }
        } else {
          const postCpuTeam = isCpuHost ? res.nextHostTeam : res.nextGuestTeam;
          const postCpuActive = isCpuHost ? res.nextHostActive : res.nextGuestActive;
          const postOppTeam = isCpuHost ? res.nextGuestTeam : res.nextHostTeam;
          const postOppActive = isCpuHost ? res.nextGuestActive : res.nextHostActive;

          const heur = evaluateBoardHeuristic({
            myTeam: postCpuTeam,
            myActiveIndices: postCpuActive,
            oppTeam: postOppTeam,
            oppActiveIndices: postOppActive,
            fieldConditions: res.activeField,
            isMySideHost: isCpuHost,
          });

          const postAliveCpu = postCpuActive.filter((idx) => isMonAlive(postCpuTeam[idx]));
          if (postAliveCpu.length > 0) {
            const postObs = encodeBattleObservation({
              myTeam: postCpuTeam,
              myActiveIndices: postCpuActive,
              oppTeam: postOppTeam,
              oppActiveIndices: postOppActive,
              fieldConditions: res.activeField,
              format,
              actorAlivePos: 0,
              isMySideHost: isCpuHost,
            });
            const nnVal = model.forward(postObs).value;
            leafScore = effValueTrust * nnVal + (1 - effValueTrust) * heur;
          } else {
            leafScore = heur;
          }
        }

        expectedVal += oppWeights[j] * leafScore;
        if (leafScore < worstVal) worstVal = leafScore;
      }

      const tempoPenalty = computeCandidateTempoPenalty(cpuCand, cpuTeam, aliveCpuActive);
      const utility =
        (1 - worstCaseWeight) * expectedVal +
        worstCaseWeight * worstVal +
        priorWeight * Math.sqrt(Math.max(0, cpuCand.prior)) -
        tempoPenalty;

      if (utility > bestUtility) {
        bestUtility = utility;
        bestCandidate = cpuCand;
      }
    }
  } finally {
    Math.random = origRandom;
  }

  return bestCandidate.actions;
}

/**
 * Champion difficulty: Fair 1-ply Simultaneous Payoff-Matrix Search + Neural Policy/Value.
 * Strictly zero-peeking: evaluates candidate moves against neural-predicted + aggressive public
 * opponent responses on sanitized public state ONLY (never inspects hidden bench or player move).
 */
export function chooseChampionTurnActions(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  isCpuHost?: boolean;
  model?: NeuralModel;
}): BattleAction[] {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    isCpuHost = false,
    model = getActiveNeuralModel(),
  } = params;

  return runNeuralLookaheadSearch({
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    isCpuHost,
    model,
    maxCpuCandidates: 8,
    maxOppCandidates: 3,
    includeAggressiveThreat: true,
    worstCaseWeight: 0.22,
    priorWeight: 0.05,
    maxValueTrust: 0.35,
    deterministic: true,
  });
}

/**
 * Selects the best living bench Pokémon index for Master / Champion CPU replacement after a faint.
 * Strictly zero-peeking: only inspects active opponent Pokémon and public counts.
 */
export function chooseNeuralReplacement(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  fieldConditions?: BattleFieldConditions;
  format?: BattleFormat;
  isCpuHost?: boolean;
  model?: NeuralModel;
}): number {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions = {},
    format = cpuActiveIndices.length > 1 ? 'Doubles' : 'Singles',
    isCpuHost = false,
    model = getActiveNeuralModel(),
  } = params;

  const benchIndices: number[] = [];
  for (let i = 0; i < cpuTeam.length; i++) {
    if (!cpuActiveIndices.includes(i) && isMonAlive(cpuTeam[i])) {
      benchIndices.push(i);
    }
  }

  if (benchIndices.length === 0) return -1;
  if (benchIndices.length === 1) return benchIndices[0];

  const publicOppTeam = sanitizeOpponentTeamForPublicInfo(playerTeam, playerActiveIndices);
  const livingFoes = playerActiveIndices.map((idx) => publicOppTeam[idx]).filter(isMonAlive);
  const livingAllies = cpuActiveIndices.map((idx) => cpuTeam[idx]).filter(isMonAlive);

  // Determine which active slot is being replaced (first fainted slot, or slot 0)
  let targetSlotPos = cpuActiveIndices.findIndex((idx) => !isMonAlive(cpuTeam[idx]));
  if (targetSlotPos === -1) targetSlotPos = 0;

  const valueTrust = Math.max(0, Math.min(1, model.weights.valueTrust ?? 0.5));
  let bestIdx = benchIndices[0];
  let bestScore = -Infinity;

  for (const idx of benchIndices) {
    const simTeam = cpuTeam.map((p, i) =>
      i === idx
        ? {
            ...p,
            turnsOnField: 1,
            activeTypes: p.activeTypes ? [...p.activeTypes] : undefined,
            statStages: { ...p.statStages },
            moves: p.moves.map((m) => ({ ...m })),
          }
        : p
    );
    const simActive = [...cpuActiveIndices];
    simActive[targetSlotPos] = idx;
    const alivePos = Math.max(
      0,
      simActive.filter((aIdx) => isMonAlive(simTeam[aIdx])).indexOf(idx)
    );

    const obs = encodeBattleObservation({
      myTeam: simTeam,
      myActiveIndices: simActive,
      oppTeam: publicOppTeam,
      oppActiveIndices: playerActiveIndices,
      fieldConditions,
      format,
      actorAlivePos: alivePos,
      isMySideHost: isCpuHost,
    });
    const nnVal = model.forward(obs).value;
    const heur = evaluateBoardHeuristic({
      myTeam: simTeam,
      myActiveIndices: simActive,
      oppTeam: publicOppTeam,
      oppActiveIndices: playerActiveIndices,
      fieldConditions,
      isMySideHost: isCpuHost,
    });

    const candidate = simTeam[idx];
    const candTypes = getMonTypes(candidate);
    let tacticalBonus = 0;

    let bestOffEff = 0.5;
    for (const foe of livingFoes) {
      for (const mEntry of candidate.moves) {
        if (mEntry.currentPp <= 0 || mEntry.move.category === 'Status' || mEntry.move.power <= 0) continue;
        const mType = getEffectiveMoveType(mEntry.move, candidate, fieldConditions);
        const eff = getEffectiveTypeMultiplier(mEntry.move, mType, candidate, foe);
        const stab = candTypes.includes(mType) ? 1.25 : 1.0;
        if (eff * stab > bestOffEff) bestOffEff = eff * stab;
      }
    }
    tacticalBonus += bestOffEff * 0.08;

    let worstDefEff = 0.5;
    for (const foe of livingFoes) {
      for (const fType of getMonTypes(foe)) {
        const eff = getTypeEffectiveness(fType, candTypes);
        if (eff > worstDefEff) worstDefEff = eff;
      }
    }
    tacticalBonus -= worstDefEff * 0.07;

    if (
      candidate.ability === 'Intimidate' &&
      livingFoes.some((f) => f.maxStats.attack >= f.maxStats.spAtk)
    ) {
      tacticalBonus += 0.08;
    }
    if (
      candidate.ability === 'Drizzle' ||
      candidate.ability === 'Drought' ||
      candidate.ability === 'Grassy Surge' ||
      candidate.ability === 'Psychic Surge'
    ) {
      tacticalBonus += 0.05;
    }
    if (
      candidate.ability === 'Hospitality' &&
      livingAllies.some((a) => a.currentHp / Math.max(1, a.maxStats.hp) < 0.85)
    ) {
      tacticalBonus += 0.08;
    }
    if (candidate.moves.some((m) => m.move.id === 'fake_out' && m.currentPp > 0)) {
      tacticalBonus += 0.04;
    }
    if (!cpuTeam.some((p) => p.isMegaEvolved) && getMatchingMegaForm(candidate)) {
      tacticalBonus += 0.04;
    }

    const total = valueTrust * nnVal + (1 - valueTrust) * heur + tacticalBonus;
    if (total > bestScore) {
      bestScore = total;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
