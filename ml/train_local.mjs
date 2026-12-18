import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  ACTION_SPACE_SIZE,
  OBS_DIM,
  PROTECT_MOVE_IDS_SET,
  SPEED_CONTROL_MOVE_IDS_SET,
  encodeBattleObservation,
  getLegalSlotActions,
  isMonAlive,
  sanitizeOpponentTeamForPublicInfo,
} from '../src/engine/battleEncoder';
import {
  chooseCpuReplacement,
  chooseCpuTurnActions,
  buildCpuTeam,
  buildRandomRegMCTeam,
} from '../src/engine/cpuAi';
import { resolveLeadEntranceAbilities, resolveTurnCore } from '../src/engine/battleEngine';
import { calculateAllStats } from '../src/engine/statCalc';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { MOVES_DATABASE } from '../src/data/moves';
import { sanitizePokemonMoves } from '../src/utils/sanitizePokemon';
import {
  chooseNeuralTurnActions,
  createNeuralModel,
  encodeFloat32Base64,
  maskedSoftmax,
  setActiveNeuralModel,
} from '../src/engine/neuralAi';
import {
  HeadlessBattleEnv,
  collectBehavioralCloningEpisodes,
  setOpponentNeuralModel,
} from './battle_env_server.mjs';

const THIS_FILE = fileURLToPath(import.meta.url);
const ML_DIR = path.dirname(THIS_FILE);
const REPO_ROOT = path.resolve(ML_DIR, '..');
const TS_LOADER = path.resolve(REPO_ROOT, 'tests/ts-loader.mjs');
const NATIVE_SRC = path.resolve(ML_DIR, 'train_native.cpp');

const H1 = 160;
const H2 = 96;
const MOVE_OBS_OFFSET = 230;
const MOVE_OBS_STRIDE = 22;
const MOVE_PERMUTATIONS = [
  [0, 1, 2, 3],
  [1, 2, 3, 0],
  [2, 3, 0, 1],
  [3, 0, 1, 2],
];

const ARCHETYPE_IDS = ['balanced', 'rain', 'trick_room', 'mega_offense'];

const WEIGHT_SPECS = [
  ['fc1W', H1 * OBS_DIM],
  ['fc1B', H1],
  ['ln1W', H1],
  ['ln1B', H1],
  ['fc2W', H2 * H1],
  ['fc2B', H2],
  ['ln2W', H2],
  ['ln2B', H2],
  ['policyW', ACTION_SPACE_SIZE * H2],
  ['policyB', ACTION_SPACE_SIZE],
  ['valueW', H2],
  ['valueB', 1],
];

const TOTAL_PARAMS = WEIGHT_SPECS.reduce((acc, [, len]) => acc + len, 0);
const BC_RECORD_BYTES = (OBS_DIM + ACTION_SPACE_SIZE + 2) * 4; // 1360
const PPO_RECORD_BYTES = (OBS_DIM + ACTION_SPACE_SIZE + 4) * 4; // 1368

function makeRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function readWeightBin(binPath) {
  const buf = fs.readFileSync(binPath);
  const expected = TOTAL_PARAMS * 4;
  if (buf.length !== expected) {
    throw new Error(`Weight file ${binPath} length ${buf.length} != ${expected}`);
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const flat = new Float32Array(TOTAL_PARAMS);
  for (let i = 0; i < TOTAL_PARAMS; i++) {
    const val = view.getFloat32(i * 4, true);
    if (!Number.isFinite(val)) {
      throw new Error(`Non-finite weight in ${binPath} at index ${i}`);
    }
    flat[i] = val;
  }
  return flat;
}

function weightsFlatToDict(flat, meta) {
  const out = {
    version: 1,
    obsDim: OBS_DIM,
    hidden1: H1,
    hidden2: H2,
    actionDim: ACTION_SPACE_SIZE,
    source: meta.source,
    trainedSteps: meta.trainedSteps,
    trainedEpisodes: meta.trainedEpisodes,
    valueTrust: meta.valueTrust,
  };
  let offset = 0;
  for (const [name, len] of WEIGHT_SPECS) {
    const slice = flat.subarray(offset, offset + len);
    out[name] = encodeFloat32Base64(slice);
    offset += len;
  }
  return out;
}

function loadWeightsDictFromBin(binPath, meta = { source: 'self_play', trainedSteps: 0, trainedEpisodes: 0, valueTrust: 0.55 }) {
  return weightsFlatToDict(readWeightBin(binPath), meta);
}

function permuteSampleMoveSlots(obs, mask, action, perm) {
  if (perm[0] === 0 && perm[1] === 1 && perm[2] === 2 && perm[3] === 3) {
    return { obs, mask, action };
  }
  const nextObs = new Float32Array(obs);
  const nextMask = new Float32Array(mask);
  for (let oldSlot = 0; oldSlot < 4; oldSlot++) {
    const newSlot = perm[oldSlot];
    const srcOff = MOVE_OBS_OFFSET + oldSlot * MOVE_OBS_STRIDE;
    const dstOff = MOVE_OBS_OFFSET + newSlot * MOVE_OBS_STRIDE;
    for (let k = 0; k < MOVE_OBS_STRIDE; k++) {
      nextObs[dstOff + k] = obs[srcOff + k];
    }
    for (let base = 0; base < 16; base += 4) {
      nextMask[base + newSlot] = mask[base + oldSlot];
    }
  }
  const nextAction = action < 16 ? (action & ~3) + perm[action & 3] : action;
  return { obs: nextObs, mask: nextMask, action: nextAction };
}

function writeBcRecordInto(buf, byteOffset, obs, mask, action, value) {
  const view = new DataView(buf.buffer, buf.byteOffset + byteOffset, BC_RECORD_BYTES);
  let pos = 0;
  for (let i = 0; i < OBS_DIM; i++) {
    view.setFloat32(pos, obs[i], true);
    pos += 4;
  }
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    view.setFloat32(pos, mask[i], true);
    pos += 4;
  }
  view.setInt32(pos, action, true);
  pos += 4;
  view.setFloat32(pos, value, true);
}

function writePpoRecordInto(buf, byteOffset, rec) {
  const view = new DataView(buf.buffer, buf.byteOffset + byteOffset, PPO_RECORD_BYTES);
  let pos = 0;
  for (let i = 0; i < OBS_DIM; i++) {
    view.setFloat32(pos, rec.obs[i], true);
    pos += 4;
  }
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    view.setFloat32(pos, rec.mask[i], true);
    pos += 4;
  }
  view.setInt32(pos, rec.action, true);
  pos += 4;
  view.setFloat32(pos, rec.oldLogProb, true);
  pos += 4;
  view.setFloat32(pos, rec.adv, true);
  pos += 4;
  view.setFloat32(pos, rec.ret, true);
}

// ---------- Worker Modes ----------

function runBcWorker(episodes, outBinPath) {
  const bc = collectBehavioralCloningEpisodes({
    episodes,
    format: 'mixed',
    teamMode: 'mixed',
    lookahead: true,
  });

  const n = bc.samples.length;
  const fd = fs.openSync(outBinPath, 'w');
  try {
    const hdr = Buffer.allocUnsafe(16);
    const hv = new DataView(hdr.buffer, hdr.byteOffset, 16);
    hv.setUint32(0, n, true);
    hv.setUint32(4, Math.round(bc.winRate * episodes), true);
    hv.setUint32(8, episodes, true);
    hv.setUint32(12, OBS_DIM, true);
    fs.writeSync(fd, hdr);

    const chunkSize = 1024;
    const chunkBuf = Buffer.allocUnsafe(chunkSize * BC_RECORD_BYTES);
    let idx = 0;
    while (idx < n) {
      const count = Math.min(chunkSize, n - idx);
      for (let k = 0; k < count; k++) {
        const s = bc.samples[idx + k];
        writeBcRecordInto(chunkBuf, k * BC_RECORD_BYTES, s.obs, s.mask, s.action, s.value);
      }
      fs.writeSync(fd, chunkBuf, 0, count * BC_RECORD_BYTES);
      idx += count;
    }
  } finally {
    fs.closeSync(fd);
  }
}

function readBcWorkerFile(binPath) {
  const buf = fs.readFileSync(binPath);
  const hv = new DataView(buf.buffer, buf.byteOffset, 16);
  const n = hv.getUint32(0, true);
  const wins = hv.getUint32(4, true);
  const episodes = hv.getUint32(8, true);
  const samples = new Array(n);
  for (let i = 0; i < n; i++) {
    const off = 16 + i * BC_RECORD_BYTES;
    const view = new DataView(buf.buffer, buf.byteOffset + off, BC_RECORD_BYTES);
    const obs = new Float32Array(OBS_DIM);
    for (let j = 0; j < OBS_DIM; j++) obs[j] = view.getFloat32(j * 4, true);
    const mask = new Float32Array(ACTION_SPACE_SIZE);
    for (let j = 0; j < ACTION_SPACE_SIZE; j++) {
      mask[j] = view.getFloat32((OBS_DIM + j) * 4, true);
    }
    const action = view.getInt32((OBS_DIM + ACTION_SPACE_SIZE) * 4, true);
    const value = view.getFloat32((OBS_DIM + ACTION_SPACE_SIZE + 1) * 4, true);
    samples[i] = { obs, mask, action, value };
  }
  return { wins, episodes, samples };
}

function pickFromWeights(oppSpec) {
  const entries = [
    ['casual', oppSpec.casual ?? 0.15],
    ['smart', oppSpec.smart ?? 0.45],
    ['self_play', oppSpec.self_play ?? 0.4],
  ];
  let r = Math.random();
  for (const [k, w] of entries) {
    if (r < w) return k;
    r -= w;
  }
  return 'smart';
}

function sampleActionFromProbs(probs, mask) {
  let firstLegal = -1;
  const r = Math.random();
  let cum = 0;
  for (let i = 0; i < probs.length; i++) {
    if (mask[i] > 0) {
      if (firstLegal === -1) firstLegal = i;
      cum += probs[i];
      if (r <= cum && probs[i] > 0) return i;
    }
  }
  return firstLegal >= 0 ? firstLegal : 0;
}

function runRolloutWorker(steps, agentWeightsBin, oppWeightsBin, oppSpecJson, outBinPath) {
  const oppSpec = JSON.parse(oppSpecJson);
  const agentWeights = loadWeightsDictFromBin(agentWeightsBin);
  const oppWeights = loadWeightsDictFromBin(oppWeightsBin);
  const agentModel = createNeuralModel(agentWeights);
  setActiveNeuralModel(agentWeights);
  setOpponentNeuralModel(createNeuralModel(oppWeights));

  const env = new HeadlessBattleEnv();
  let cur = env.reset({
    format: 'mixed',
    teamMode: 'mixed',
    opponentType: pickFromWeights(oppSpec),
  });

  const recs = new Array(steps);
  let episodesDone = 0;
  let winScore = 0;

  for (let t = 0; t < steps; t++) {
    const obsArr = new Float32Array(cur.obs);
    const maskArr = new Float32Array(cur.mask);
    const { logits, value } = agentModel.forward(obsArr);
    const probs = maskedSoftmax(logits, maskArr, 1.0);
    const action = sampleActionFromProbs(probs, maskArr);
    const oldLogProb = Math.log(Math.max(1e-12, probs[action]));

    const stepOut = env.step(action);
    recs[t] = {
      obs: obsArr,
      mask: maskArr,
      action,
      oldLogProb,
      value,
      reward: stepOut.reward,
      done: stepOut.done ? 1 : 0,
      adv: 0,
      ret: 0,
    };

    if (stepOut.done) {
      episodesDone += 1;
      const w = stepOut.info?.winner;
      winScore += w === 'win' ? 1.0 : w === 'draw' ? 0.5 : 0.0;
      cur = env.reset({
        format: 'mixed',
        teamMode: 'mixed',
        opponentType: pickFromWeights(oppSpec),
      });
    } else {
      cur = stepOut;
    }
  }

  let lastVal = 0;
  if (steps > 0 && recs[steps - 1].done === 0) {
    lastVal = agentModel.forward(new Float32Array(cur.obs)).value;
  }

  const gamma = 0.99;
  const gaeLambda = 0.95;
  let lastGae = 0;
  for (let t = steps - 1; t >= 0; t--) {
    const nonTerminal = 1 - recs[t].done;
    const nextVal = t === steps - 1 ? lastVal : recs[t + 1].value;
    const delta = recs[t].reward + gamma * nextVal * nonTerminal - recs[t].value;
    lastGae = delta + gamma * gaeLambda * nonTerminal * lastGae;
    recs[t].adv = lastGae;
    recs[t].ret = lastGae + recs[t].value;
  }

  const fd = fs.openSync(outBinPath, 'w');
  try {
    const hdr = Buffer.allocUnsafe(16);
    const hv = new DataView(hdr.buffer, hdr.byteOffset, 16);
    hv.setUint32(0, steps, true);
    hv.setUint32(4, episodesDone, true);
    hv.setUint32(8, Math.round(winScore * 1000), true);
    hv.setUint32(12, OBS_DIM, true);
    fs.writeSync(fd, hdr);

    const chunkSize = 1024;
    const chunkBuf = Buffer.allocUnsafe(chunkSize * PPO_RECORD_BYTES);
    let idx = 0;
    while (idx < steps) {
      const count = Math.min(chunkSize, steps - idx);
      for (let k = 0; k < count; k++) {
        writePpoRecordInto(chunkBuf, k * PPO_RECORD_BYTES, recs[idx + k]);
      }
      fs.writeSync(fd, chunkBuf, 0, count * PPO_RECORD_BYTES);
      idx += count;
    }
  } finally {
    fs.closeSync(fd);
  }
}

function readRolloutWorkerFile(binPath) {
  const buf = fs.readFileSync(binPath);
  const hv = new DataView(buf.buffer, buf.byteOffset, 16);
  const steps = hv.getUint32(0, true);
  const episodesDone = hv.getUint32(4, true);
  const winsFixed = hv.getUint32(8, true);
  const recs = new Array(steps);
  for (let i = 0; i < steps; i++) {
    const off = 16 + i * PPO_RECORD_BYTES;
    const view = new DataView(buf.buffer, buf.byteOffset + off, PPO_RECORD_BYTES);
    const obs = new Float32Array(OBS_DIM);
    for (let j = 0; j < OBS_DIM; j++) obs[j] = view.getFloat32(j * 4, true);
    const mask = new Float32Array(ACTION_SPACE_SIZE);
    for (let j = 0; j < ACTION_SPACE_SIZE; j++) {
      mask[j] = view.getFloat32((OBS_DIM + j) * 4, true);
    }
    const base = (OBS_DIM + ACTION_SPACE_SIZE) * 4;
    const action = view.getInt32(base, true);
    const oldLogProb = view.getFloat32(base + 4, true);
    const adv = view.getFloat32(base + 8, true);
    const ret = view.getFloat32(base + 12, true);
    recs[i] = { obs, mask, action, oldLogProb, adv, ret };
  }
  return { steps, episodesDone, winScore: winsFixed / 1000, recs };
}

// ---------- Spawn & Parity Helpers ----------

function spawnAsync(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', TS_LOADER, THIS_FILE, ...args], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Worker exited ${code}: ${stderr}`));
    });
  });
}

function verifyNativeParity(nativeBin, weightsBin, obsPath) {
  const rng = makeRng(424242);
  const obs = new Float32Array(OBS_DIM);
  for (let i = 0; i < OBS_DIM; i++) {
    obs[i] = rng() * 2 - 1;
  }
  const obsBuf = Buffer.allocUnsafe(OBS_DIM * 4);
  const ov = new DataView(obsBuf.buffer, obsBuf.byteOffset, obsBuf.byteLength);
  for (let i = 0; i < OBS_DIM; i++) ov.setFloat32(i * 4, obs[i], true);
  fs.writeFileSync(obsPath, obsBuf);

  const cppOut = execFileSync(nativeBin, ['--mode', 'check', '--in-weights', weightsBin, '--obs', obsPath], {
    encoding: 'utf-8',
  });
  const parsed = JSON.parse(cppOut.trim());

  const dict = loadWeightsDictFromBin(weightsBin);
  const tsModel = createNeuralModel(dict);
  const tsRes = tsModel.forward(obs);

  let maxDiff = Math.abs(tsRes.value - parsed.value);
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    const diff = Math.abs(tsRes.logits[i] - parsed.logits[i]);
    if (diff > maxDiff) maxDiff = diff;
  }
  if (!Number.isFinite(maxDiff) || maxDiff >= 1e-5) {
    throw new Error(`C++/TS numerical parity check failed: maxDiff=${maxDiff}`);
  }
  return maxDiff;
}

// ---------- Validation Gauntlet (Deterministic Mirrored Eval) ----------

function initEvalTeam(customMons, prefix, activeCount) {
  return customMons.map((rawP, idx) => {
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
        return { move: moveObj, currentPp: moveObj.maxPp || moveObj.pp };
      }),
      isFainted: false,
      turnsOnField: idx < activeCount ? 1 : 0,
      activeSpriteUrl: spec.spriteUrl,
    };
  });
}

function sampleEvalTeam(rng, req, idx) {
  const full =
    idx % 2 === 0
      ? buildCpuTeam(ARCHETYPE_IDS[Math.floor(rng() * ARCHETYPE_IDS.length)])
      : buildRandomRegMCTeam(rng);
  const copy = [...full];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, req);
}

function selectPureNnActions(model, myTeam, myActive, oppTeam, oppActive, field, format, isHost) {
  const publicOpp = sanitizeOpponentTeamForPublicInfo(oppTeam, oppActive);
  const aliveMy = myActive.filter((idx) => isMonAlive(myTeam[idx]));
  if (aliveMy.length === 0) return [];
  const chosen = [];
  let slot0Context;
  for (let pos = 0; pos < aliveMy.length; pos++) {
    const legal = getLegalSlotActions({
      myTeam,
      myActiveIndices: myActive,
      oppTeam: publicOpp,
      oppActiveIndices: oppActive,
      fieldConditions: field,
      format,
      actorAlivePos: pos,
      playerId: isHost ? 'host' : 'cpu',
      slot0Context,
    });
    const obs = encodeBattleObservation({
      myTeam,
      myActiveIndices: myActive,
      oppTeam: publicOpp,
      oppActiveIndices: oppActive,
      fieldConditions: field,
      format,
      actorAlivePos: pos,
      isMySideHost: isHost,
      slot0Context,
    });
    const { logits } = model.forward(obs);
    let bestIdx = -1;
    let bestLogit = -Infinity;
    for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
      if (legal.mask[i] > 0 && legal.actions[i] && logits[i] > bestLogit) {
        bestLogit = logits[i];
        bestIdx = i;
      }
    }
    const act = (bestIdx >= 0 ? legal.actions[bestIdx] : null) || legal.actions.find((a) => a !== null);
    if (act) {
      chosen.push(act);
      if (pos === 0 && aliveMy.length > 1) {
        slot0Context =
          act.type === 'SWITCH'
            ? {
                queuedProtect: false,
                queuedRedirect: false,
                queuedSpeedControl: false,
                queuedMega: false,
                reservedSwitchTeamIdx: act.switchToTeamIndex ?? null,
              }
            : {
                queuedProtect:
                  PROTECT_MOVE_IDS_SET.has(act.moveId || '') ||
                  act.moveId === 'wide_guard' ||
                  act.moveId === 'quick_guard',
                queuedRedirect: act.moveId === 'follow_me' || act.moveId === 'rage_powder',
                queuedSpeedControl: SPEED_CONTROL_MOVE_IDS_SET.has(act.moveId || ''),
                queuedMega: Boolean(act.megaEvolve),
                reservedSwitchTeamIdx: null,
              };
      }
    }
  }
  return chosen;
}

function playGauntletPair(team1, team2, format, agentMode, oppDiff, model) {
  let scoreSum = 0;
  for (let side = 0; side < 2; side++) {
    const aIsHost = side === 0;
    const customA = side === 0 ? team1 : team2;
    const customB = side === 0 ? team2 : team1;
    const activeCount = format === 'Singles' ? 1 : 2;
    const initSlots = format === 'Singles' ? [0] : [0, 1];
    let teamA = initEvalTeam(customA, 'ev_a_', activeCount);
    let teamB = initEvalTeam(customB, 'ev_b_', activeCount);
    let activeA = [...initSlots];
    let activeB = [...initSlots];
    const hostLeads = (aIsHost ? activeA : activeB).map((i) => (aIsHost ? teamA : teamB)[i]);
    const guestLeads = (aIsHost ? activeB : activeA).map((i) => (aIsHost ? teamB : teamA)[i]);
    let field = resolveLeadEntranceAbilities(hostLeads, guestLeads, {}, () => {});
    let outcome = 0.5;

    for (let turn = 0; turn < 60; turn++) {
      const publicB0 = sanitizeOpponentTeamForPublicInfo(teamB, activeB);
      const publicA0 = sanitizeOpponentTeamForPublicInfo(teamA, activeA);

      const firstBenchA = teamA.findIndex((p, i) => !activeA.includes(i) && isMonAlive(p));
      if (firstBenchA !== -1) {
        const prefA = chooseCpuReplacement({
          cpuTeam: teamA,
          cpuActiveIndices: activeA,
          playerTeam: publicB0,
          playerActiveIndices: activeB,
          difficulty: 'master',
          fieldConditions: field,
          format,
          isCpuHost: aIsHost,
        });
        if (prefA !== -1 && prefA !== firstBenchA && !activeA.includes(prefA)) {
          const reorderedA = [...teamA];
          const tmp = reorderedA[firstBenchA];
          reorderedA[firstBenchA] = reorderedA[prefA];
          reorderedA[prefA] = tmp;
          teamA = reorderedA;
        }
      }

      const firstBenchB = teamB.findIndex((p, i) => !activeB.includes(i) && isMonAlive(p));
      if (firstBenchB !== -1) {
        const prefB = chooseCpuReplacement({
          cpuTeam: teamB,
          cpuActiveIndices: activeB,
          playerTeam: publicA0,
          playerActiveIndices: activeA,
          difficulty: oppDiff,
          fieldConditions: field,
          format,
          isCpuHost: !aIsHost,
        });
        if (prefB !== -1 && prefB !== firstBenchB && !activeB.includes(prefB)) {
          const reorderedB = [...teamB];
          const tmp = reorderedB[firstBenchB];
          reorderedB[firstBenchB] = reorderedB[prefB];
          reorderedB[prefB] = tmp;
          teamB = reorderedB;
        }
      }

      const publicB = sanitizeOpponentTeamForPublicInfo(teamB, activeB);
      const publicA = sanitizeOpponentTeamForPublicInfo(teamA, activeA);
      const actsA =
        agentMode === 'pure'
          ? selectPureNnActions(model, teamA, activeA, publicB, activeB, field, format, aIsHost)
          : chooseNeuralTurnActions({
              cpuTeam: teamA,
              cpuActiveIndices: activeA,
              playerTeam: publicB,
              playerActiveIndices: activeB,
              fieldConditions: field,
              format,
              isCpuHost: aIsHost,
              deterministic: true,
              model,
            });
      const actsB = chooseCpuTurnActions({
        cpuTeam: teamB,
        cpuActiveIndices: activeB,
        playerTeam: publicA,
        playerActiveIndices: activeA,
        fieldConditions: field,
        format,
        difficulty: oppDiff,
        isCpuHost: !aIsHost,
        deterministic: oppDiff !== 'casual',
      });

      const res = aIsHost
        ? resolveTurnCore(actsA, actsB, teamA, teamB, field, [...activeA], [...activeB], format)
        : resolveTurnCore(actsB, actsA, teamB, teamA, field, [...activeB], [...activeA], format);

      teamA = aIsHost ? res.nextHostTeam : res.nextGuestTeam;
      teamB = aIsHost ? res.nextGuestTeam : res.nextHostTeam;
      activeA = aIsHost ? res.nextHostActive : res.nextGuestActive;
      activeB = aIsHost ? res.nextGuestActive : res.nextHostActive;
      field = res.activeField;

      if (res.winner) {
        if (res.winner === 'Draw') outcome = 0.5;
        else if ((aIsHost && res.winner === 'Player') || (!aIsHost && res.winner === 'Opponent')) {
          outcome = 1.0;
        } else {
          outcome = 0.0;
        }
        break;
      }
    }
    scoreSum += outcome;
  }
  return scoreSum;
}

function evaluateGauntlet(weightsBin) {
  const dict = loadWeightsDictFromBin(weightsBin, {
    source: 'self_play',
    trainedSteps: 0,
    trainedEpisodes: 0,
    valueTrust: 0.55,
  });
  const model = createNeuralModel(dict);
  setActiveNeuralModel(dict);

  const origRandom = Math.random;
  try {
    const teamRng = makeRng(90210);
    const battleRng = makeRng(77123);
    Math.random = battleRng;

    let pureCasScore = 0;
    for (let p = 0; p < 10; p++) {
      const fmt = p % 3 === 0 ? 'Singles' : 'Doubles';
      const req = fmt === 'Singles' ? 3 : 4;
      pureCasScore += playGauntletPair(sampleEvalTeam(teamRng, req, p), sampleEvalTeam(teamRng, req, p + 1), fmt, 'pure', 'casual', model);
    }

    let pureSmartScore = 0;
    for (let p = 0; p < 10; p++) {
      const fmt = p % 3 === 0 ? 'Singles' : 'Doubles';
      const req = fmt === 'Singles' ? 3 : 4;
      pureSmartScore += playGauntletPair(sampleEvalTeam(teamRng, req, p + 20), sampleEvalTeam(teamRng, req, p + 21), fmt, 'pure', 'smart', model);
    }

    let masterSmartScore = 0;
    for (let p = 0; p < 10; p++) {
      const fmt = p % 3 === 0 ? 'Singles' : 'Doubles';
      const req = fmt === 'Singles' ? 3 : 4;
      masterSmartScore += playGauntletPair(sampleEvalTeam(teamRng, req, p + 40), sampleEvalTeam(teamRng, req, p + 41), fmt, 'master', 'smart', model);
    }

    const pureVsCasual = pureCasScore / 20;
    const pureVsSmart = pureSmartScore / 20;
    const masterVsSmart = masterSmartScore / 20;
    const composite = pureVsSmart + 0.5 * pureVsCasual;
    return { pureVsCasual, pureVsSmart, masterVsSmart, composite };
  } finally {
    Math.random = origRandom;
  }
}

// ---------- Main Parallel Orchestrator ----------

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) return Number(process.argv[idx + 1]);
  return fallback;
}

async function main() {
  if (process.argv[2] === '--worker-bc') {
    const episodes = Number(process.argv[3]);
    const outBin = process.argv[4];
    runBcWorker(episodes, outBin);
    return;
  }
  if (process.argv[2] === '--worker-rollout') {
    const steps = Number(process.argv[3]);
    const agentBin = process.argv[4];
    const oppBin = process.argv[5];
    const oppSpecJson = process.argv[6];
    const outBin = process.argv[7];
    runRolloutWorker(steps, agentBin, oppBin, oppSpecJson, outBin);
    return;
  }

  const tStart = Date.now();
  const bcEpisodes = parseArg('--bc-episodes', 6000);
  const bcEpochs = parseArg('--bc-epochs', 24);
  const ppoIters = parseArg('--ppo-iters', 16);
  const stepsPerIter = parseArg('--steps-per-iter', 4096);
  const numWorkers = parseArg('--workers', 4);

  const runId = `${process.pid}_${Date.now()}`;
  const nativeBin = `/tmp/pkmn_train_native_${runId}`;
  const bcDataBin = `/tmp/pkmn_bc_data_${runId}.bin`;
  const wBcBin = `/tmp/pkmn_w_bc_${runId}.bin`;
  const wCurBin = `/tmp/pkmn_w_cur_${runId}.bin`;
  const wBestBin = `/tmp/pkmn_w_best_${runId}.bin`;
  const adamBin = `/tmp/pkmn_adam_${runId}.bin`;
  const rolloutDataBin = `/tmp/pkmn_ppo_rollout_${runId}.bin`;
  const obsCheckBin = `/tmp/pkmn_obs_check_${runId}.bin`;
  const tempFiles = [nativeBin, bcDataBin, wBcBin, wCurBin, wBestBin, adamBin, rolloutDataBin, obsCheckBin];

  try {
    console.log(`[LocalTrainer] Compiling ${NATIVE_SRC} with -O3 -march=native -fopenmp...`);
    execFileSync(
      'g++',
      ['-O3', '-march=native', '-fopenmp', '-std=c++17', NATIVE_SRC, '-o', nativeBin],
      { stdio: 'inherit' }
    );

    // Stage 1: Parallel Behavioral Cloning Data Collection
    console.log(`[Stage 1: BC] Launching ${numWorkers} parallel Node workers (${bcEpisodes} total episodes)...`);
    const tBcGen = Date.now();
    const basePerWorker = Math.floor(bcEpisodes / numWorkers);
    const remEps = bcEpisodes % numWorkers;
    const workerBins = [];
    const bcJobs = [];
    for (let w = 0; w < numWorkers; w++) {
      const eps = basePerWorker + (w < remEps ? 1 : 0);
      if (eps <= 0) continue;
      const wBin = `/tmp/pkmn_bc_w${w}_${runId}.bin`;
      workerBins.push(wBin);
      tempFiles.push(wBin);
      bcJobs.push(spawnAsync(['--worker-bc', String(eps), wBin]));
    }
    await Promise.all(bcJobs);

    let allSamples = [];
    let bcWins = 0;
    let bcEpCount = 0;
    for (const wb of workerBins) {
      const res = readBcWorkerFile(wb);
      for (const s of res.samples) allSamples.push(s);
      bcWins += res.wins;
      bcEpCount += res.episodes;
      fs.unlinkSync(wb);
    }

    const splitIdx = Math.max(1, Math.floor(allSamples.length * 0.85));
    const rawTrain = allSamples.slice(0, splitIdx);
    const valSet = allSamples.slice(splitIdx);
    const nTrainAug = rawTrain.length * MOVE_PERMUTATIONS.length;
    const nVal = valSet.length;

    console.log(
      `[Stage 1: BC] Collected ${allSamples.length.toLocaleString()} steps in ${((Date.now() - tBcGen) / 1000).toFixed(1)}s ` +
        `(Teacher win rate: ${((bcWins / Math.max(1, bcEpCount)) * 100).toFixed(1)}% | 4x aug train=${nTrainAug.toLocaleString()}, val=${nVal.toLocaleString()})`
    );

    // Stream augmented BC train + raw val to binary
    const bcFd = fs.openSync(bcDataBin, 'w');
    try {
      const hdr = Buffer.allocUnsafe(16);
      const hv = new DataView(hdr.buffer, hdr.byteOffset, 16);
      hv.setUint32(0, nTrainAug, true);
      hv.setUint32(4, nVal, true);
      hv.setUint32(8, OBS_DIM, true);
      hv.setUint32(12, ACTION_SPACE_SIZE, true);
      fs.writeSync(bcFd, hdr);

      const chunkCap = 2048;
      const chunkBuf = Buffer.allocUnsafe(chunkCap * BC_RECORD_BYTES);
      let chunkUsed = 0;
      const flushChunk = () => {
        if (chunkUsed > 0) {
          fs.writeSync(bcFd, chunkBuf, 0, chunkUsed * BC_RECORD_BYTES);
          chunkUsed = 0;
        }
      };

      for (const s of rawTrain) {
        for (const perm of MOVE_PERMUTATIONS) {
          const p = permuteSampleMoveSlots(s.obs, s.mask, s.action, perm);
          writeBcRecordInto(chunkBuf, chunkUsed * BC_RECORD_BYTES, p.obs, p.mask, p.action, s.value);
          chunkUsed += 1;
          if (chunkUsed >= chunkCap) flushChunk();
        }
      }
      for (const s of valSet) {
        writeBcRecordInto(chunkBuf, chunkUsed * BC_RECORD_BYTES, s.obs, s.mask, s.action, s.value);
        chunkUsed += 1;
        if (chunkUsed >= chunkCap) flushChunk();
      }
      flushChunk();
    } finally {
      fs.closeSync(bcFd);
    }
    allSamples = []; // Free JS sample memory before C++ trainer runs

    console.log(`[Stage 1: BC] Training OpenMP C++ MLP for ${bcEpochs} epochs...`);
    const bcTrainProc = spawnSync(
      nativeBin,
      [
        '--mode', 'bc',
        '--data', bcDataBin,
        '--out-weights', wBcBin,
        '--epochs', String(bcEpochs),
        '--batch', '256',
        '--lr', '0.0025',
        '--decay', '0.001',
      ],
      { stdio: 'inherit' }
    );
    if (bcTrainProc.status !== 0) {
      throw new Error(`Native BC trainer failed with status ${bcTrainProc.status}`);
    }
    fs.unlinkSync(bcDataBin);

    const maxDiff = verifyNativeParity(nativeBin, wBcBin, obsCheckBin);
    console.log(`[Parity Check] C++ <-> TypeScript maxDiff = ${maxDiff.toExponential(2)} (< 1e-5 PASS)`);

    fs.copyFileSync(wBcBin, wCurBin);
    fs.copyFileSync(wBcBin, wBestBin);

    const bcEval = evaluateGauntlet(wBcBin);
    let bestScore = bcEval.composite;
    console.log(
      `[Gauntlet @ BC] Pure NN vs Casual=${(bcEval.pureVsCasual * 100).toFixed(1)}% | ` +
        `Pure NN vs Smart=${(bcEval.pureVsSmart * 100).toFixed(1)}% | ` +
        `Master vs Smart=${(bcEval.masterVsSmart * 100).toFixed(1)}% | score=${bestScore.toFixed(3)} *BEST*`
    );

    // Stage 2: League Self-Play Masked PPO
    const snapshotPool = [];
    const initSnap = `/tmp/pkmn_snap_0_${runId}.bin`;
    fs.copyFileSync(wBcBin, initSnap);
    snapshotPool.push(initSnap);
    tempFiles.push(initSnap);

    const oppSpecJson = JSON.stringify({ casual: 0.15, smart: 0.45, self_play: 0.4 });
    let totalRlSteps = 0;
    let totalRlEpisodes = 0;

    console.log(`[Stage 2: PPO] Running ${ppoIters} iterations x ${stepsPerIter} steps across ${numWorkers} workers...`);
    for (let iter = 1; iter <= ppoIters; iter++) {
      const iterStart = Date.now();
      const baseSteps = Math.floor(stepsPerIter / numWorkers);
      const remSteps = stepsPerIter % numWorkers;
      const rolloutBins = [];
      const rolloutJobs = [];

      for (let w = 0; w < numWorkers; w++) {
        const st = baseSteps + (w < remSteps ? 1 : 0);
        if (st <= 0) continue;
        const rBin = `/tmp/pkmn_ppo_w${w}_${runId}.bin`;
        const oppSnap = snapshotPool[Math.floor(Math.random() * snapshotPool.length)];
        rolloutBins.push(rBin);
        tempFiles.push(rBin);
        rolloutJobs.push(
          spawnAsync(['--worker-rollout', String(st), wCurBin, oppSnap, oppSpecJson, rBin])
        );
      }
      await Promise.all(rolloutJobs);

      const mergedRecs = [];
      let iterEpisodes = 0;
      let iterWins = 0;
      for (const rb of rolloutBins) {
        const wr = readRolloutWorkerFile(rb);
        for (const r of wr.recs) mergedRecs.push(r);
        iterEpisodes += wr.episodesDone;
        iterWins += wr.winScore;
        fs.unlinkSync(rb);
      }
      totalRlSteps += mergedRecs.length;
      totalRlEpisodes += iterEpisodes;

      // Normalize advantages across full batch
      let advMean = 0;
      for (const r of mergedRecs) advMean += r.adv;
      advMean /= Math.max(1, mergedRecs.length);
      let advVar = 0;
      for (const r of mergedRecs) {
        const d = r.adv - advMean;
        advVar += d * d;
      }
      const advStd = Math.sqrt(advVar / Math.max(1, mergedRecs.length)) + 1e-8;
      for (const r of mergedRecs) r.adv = (r.adv - advMean) / advStd;

      // Write merged PPO rollout batch
      const ppoFd = fs.openSync(rolloutDataBin, 'w');
      try {
        const hdr = Buffer.allocUnsafe(16);
        const hv = new DataView(hdr.buffer, hdr.byteOffset, 16);
        hv.setUint32(0, mergedRecs.length, true);
        hv.setUint32(4, OBS_DIM, true);
        hv.setUint32(8, ACTION_SPACE_SIZE, true);
        hv.setUint32(12, 0, true);
        fs.writeSync(ppoFd, hdr);

        const chunkCap = 1024;
        const chunkBuf = Buffer.allocUnsafe(chunkCap * PPO_RECORD_BYTES);
        let idx = 0;
        while (idx < mergedRecs.length) {
          const count = Math.min(chunkCap, mergedRecs.length - idx);
          for (let k = 0; k < count; k++) {
            writePpoRecordInto(chunkBuf, k * PPO_RECORD_BYTES, mergedRecs[idx + k]);
          }
          fs.writeSync(ppoFd, chunkBuf, 0, count * PPO_RECORD_BYTES);
          idx += count;
        }
      } finally {
        fs.closeSync(ppoFd);
      }

      const frac = (iter - 1) / Math.max(1, ppoIters - 1);
      const cosine = 0.5 * (1 + Math.cos(Math.PI * frac));
      const ppoLr = 5.0e-5 + (2.0e-4 - 5.0e-5) * cosine;

      const ppoOutStr = execFileSync(
        nativeBin,
        [
          '--mode', 'ppo',
          '--in-weights', wCurBin,
          '--data', rolloutDataBin,
          '--out-weights', wCurBin,
          '--adam', adamBin,
          '--epochs', '4',
          '--batch', '256',
          '--lr', ppoLr.toFixed(7),
          '--clip', '0.2',
          '--ent', '0.015',
          '--vcoef', '0.5',
          '--decay', '0.0001',
          '--target-kl', '0.03',
          '--seed', String(iter * 101 + 7),
        ],
        { encoding: 'utf-8' }
      ).trim();
      const metrics = JSON.parse(ppoOutStr.split('\n').pop());
      const epWr = iterEpisodes > 0 ? (iterWins / iterEpisodes) * 100 : 0;
      const iterSec = ((Date.now() - iterStart) / 1000).toFixed(1);
      console.log(
        `  PPO ${String(iter).padStart(2)}/${ppoIters} | steps=${totalRlSteps.toLocaleString()} eps=${totalRlEpisodes} ` +
          `| wr=${epWr.toFixed(1)}% | pg=${metrics.pgLoss.toFixed(4)} v=${metrics.vLoss.toFixed(4)} ` +
          `ent=${metrics.entropy.toFixed(3)} kl=${metrics.approxKL.toFixed(4)} ep=${metrics.epochsRun} (${iterSec}s)`
      );

      if (iter % 3 === 0) {
        const snapPath = `/tmp/pkmn_snap_${iter}_${runId}.bin`;
        fs.copyFileSync(wCurBin, snapPath);
        tempFiles.push(snapPath);
        snapshotPool.push(snapPath);
        if (snapshotPool.length > 6) {
          const oldSnap = snapshotPool.shift();
          if (oldSnap && fs.existsSync(oldSnap)) fs.unlinkSync(oldSnap);
        }
      }

      if (iter % 4 === 0 || iter === ppoIters) {
        const ev = evaluateGauntlet(wCurBin);
        const improved = ev.composite > bestScore;
        if (improved) {
          bestScore = ev.composite;
          fs.copyFileSync(wCurBin, wBestBin);
        }
        console.log(
          `  [Gauntlet @ Iter ${iter}] Pure NN vs Casual=${(ev.pureVsCasual * 100).toFixed(1)}% | ` +
            `Pure NN vs Smart=${(ev.pureVsSmart * 100).toFixed(1)}% | ` +
            `Master vs Smart=${(ev.masterVsSmart * 100).toFixed(1)}% | score=${ev.composite.toFixed(3)}` +
            (improved ? ' *BEST*' : '')
        );
      }
    }

    const finalDiff = verifyNativeParity(nativeBin, wBestBin, obsCheckBin);
    const totalTrainedSteps = nTrainAug + totalRlSteps;
    const totalTrainedEpisodes = bcEpCount + totalRlEpisodes;
    const exportWeights = loadWeightsDictFromBin(wBestBin, {
      source: 'self_play',
      trainedSteps: totalTrainedSteps,
      trainedEpisodes: totalTrainedEpisodes,
      valueTrust: 0.4,
    });

    const outTsPath = path.resolve(REPO_ROOT, 'src/engine/neuralWeights.ts');
    const tsBody = `export interface NeuralWeightsData {
  version: number;
  obsDim: number;
  hidden1: number;
  hidden2: number;
  actionDim: number;
  source: 'bootstrap' | 'colab_gpu' | 'kaggle_gpu' | 'self_play';
  trainedSteps: number;
  trainedEpisodes: number;
  valueTrust: number;
  fc1W: string;
  fc1B: string;
  ln1W: string;
  ln1B: string;
  fc2W: string;
  fc2B: string;
  ln2W: string;
  ln2B: string;
  policyW: string;
  policyB: string;
  valueW: string;
  valueB: string;
}

export const NEURAL_WEIGHTS: NeuralWeightsData = ${JSON.stringify(exportWeights, null, 2)};
`;
    fs.writeFileSync(outTsPath, tsBody, 'utf-8');
    console.log(
      `[Export] Wrote best weights to ${outTsPath} | source=${exportWeights.source} | ` +
        `episodes=${totalTrainedEpisodes.toLocaleString()} | steps=${totalTrainedSteps.toLocaleString()} | ` +
        `parity maxDiff=${finalDiff.toExponential(2)} | total=${((Date.now() - tStart) / 1000).toFixed(1)}s`
    );
  } finally {
    for (const f of tempFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
