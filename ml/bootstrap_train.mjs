import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTION_SPACE_SIZE, OBS_DIM } from '../src/engine/battleEncoder';
import { encodeFloat32Base64 } from '../src/engine/neuralAi';
import { collectBehavioralCloningEpisodes } from './battle_env_server.mjs';

const HIDDEN1 = 160;
const HIDDEN2 = 96;
const MOVE_OBS_OFFSET = 230;
const MOVE_OBS_STRIDE = 22;
const MOVE_PERMUTATIONS = [
  [0, 1, 2, 3],
  [1, 2, 3, 0],
  [2, 3, 0, 1],
  [3, 0, 1, 2],
];

function permuteMoveSlots(sample, perm) {
  const obs = new Float32Array(sample.obs);
  const mask = new Float32Array(sample.mask);

  for (let oldSlot = 0; oldSlot < 4; oldSlot++) {
    const newSlot = perm[oldSlot];
    const srcOff = MOVE_OBS_OFFSET + oldSlot * MOVE_OBS_STRIDE;
    const dstOff = MOVE_OBS_OFFSET + newSlot * MOVE_OBS_STRIDE;
    for (let k = 0; k < MOVE_OBS_STRIDE; k++) {
      obs[dstOff + k] = sample.obs[srcOff + k];
    }
    for (let base = 0; base < 16; base += 4) {
      mask[base + newSlot] = sample.mask[base + oldSlot];
    }
  }

  const action =
    sample.action < 16
      ? (sample.action & ~3) + perm[sample.action & 3]
      : sample.action;

  return {
    obs,
    mask,
    action,
    value: sample.value,
  };
}

function makeRng(seed = 20261218) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function initWeightMatrix(rows, cols, scale, rng) {
  const arr = new Float32Array(rows * cols);
  for (let i = 0; i < arr.length; i++) {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    arr[i] = z * (scale / Math.sqrt(cols));
  }
  return arr;
}

function createParams(rng) {
  return [
    { name: 'fc1W', w: initWeightMatrix(HIDDEN1, OBS_DIM, 1.2, rng), decay: 1e-3 },
    { name: 'fc1B', w: new Float32Array(HIDDEN1), decay: 0 },
    { name: 'ln1W', w: new Float32Array(HIDDEN1).fill(1), decay: 0 },
    { name: 'ln1B', w: new Float32Array(HIDDEN1), decay: 0 },
    { name: 'fc2W', w: initWeightMatrix(HIDDEN2, HIDDEN1, 1.2, rng), decay: 1e-3 },
    { name: 'fc2B', w: new Float32Array(HIDDEN2), decay: 0 },
    { name: 'ln2W', w: new Float32Array(HIDDEN2).fill(1), decay: 0 },
    { name: 'ln2B', w: new Float32Array(HIDDEN2), decay: 0 },
    { name: 'policyW', w: initWeightMatrix(ACTION_SPACE_SIZE, HIDDEN2, 0.2, rng), decay: 1e-3 },
    { name: 'policyB', w: new Float32Array(ACTION_SPACE_SIZE), decay: 0 },
    { name: 'valueW', w: initWeightMatrix(1, HIDDEN2, 0.5, rng), decay: 1e-3 },
    { name: 'valueB', w: new Float32Array(1), decay: 0 },
  ].map((p) => ({
    ...p,
    g: new Float32Array(p.w.length),
    m: new Float32Array(p.w.length),
    v: new Float32Array(p.w.length),
  }));
}

function forwardWithCache(obs, pMap) {
  const z1 = new Float32Array(HIDDEN1);
  for (let o = 0; o < HIDDEN1; o++) {
    let acc = pMap.fc1B.w[o];
    const row = o * OBS_DIM;
    for (let i = 0; i < OBS_DIM; i++) acc += pMap.fc1W.w[row + i] * obs[i];
    z1[o] = acc;
  }

  let mean1 = 0;
  for (let i = 0; i < HIDDEN1; i++) mean1 += z1[i];
  mean1 /= HIDDEN1;
  let var1 = 0;
  for (let i = 0; i < HIDDEN1; i++) {
    const d = z1[i] - mean1;
    var1 += d * d;
  }
  const invStd1 = 1 / Math.sqrt(var1 / HIDDEN1 + 1e-5);
  const xhat1 = new Float32Array(HIDDEN1);
  const h1 = new Float32Array(HIDDEN1);
  for (let i = 0; i < HIDDEN1; i++) {
    const xh = (z1[i] - mean1) * invStd1;
    xhat1[i] = xh;
    h1[i] = Math.tanh(xh * pMap.ln1W.w[i] + pMap.ln1B.w[i]);
  }

  const z2 = new Float32Array(HIDDEN2);
  for (let o = 0; o < HIDDEN2; o++) {
    let acc = pMap.fc2B.w[o];
    const row = o * HIDDEN1;
    for (let i = 0; i < HIDDEN1; i++) acc += pMap.fc2W.w[row + i] * h1[i];
    z2[o] = acc;
  }

  let mean2 = 0;
  for (let i = 0; i < HIDDEN2; i++) mean2 += z2[i];
  mean2 /= HIDDEN2;
  let var2 = 0;
  for (let i = 0; i < HIDDEN2; i++) {
    const d = z2[i] - mean2;
    var2 += d * d;
  }
  const invStd2 = 1 / Math.sqrt(var2 / HIDDEN2 + 1e-5);
  const xhat2 = new Float32Array(HIDDEN2);
  const h2 = new Float32Array(HIDDEN2);
  for (let i = 0; i < HIDDEN2; i++) {
    const xh = (z2[i] - mean2) * invStd2;
    xhat2[i] = xh;
    h2[i] = Math.tanh(xh * pMap.ln2W.w[i] + pMap.ln2B.w[i]);
  }

  const logits = new Float32Array(ACTION_SPACE_SIZE);
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    let acc = pMap.policyB.w[a];
    const row = a * HIDDEN2;
    for (let i = 0; i < HIDDEN2; i++) acc += pMap.policyW.w[row + i] * h2[i];
    logits[a] = acc;
  }

  let vRaw = pMap.valueB.w[0];
  for (let i = 0; i < HIDDEN2; i++) vRaw += pMap.valueW.w[i] * h2[i];
  const val = Math.tanh(vRaw);

  return { invStd1, xhat1, h1, invStd2, xhat2, h2, logits, val };
}

function evaluateLoss(samples, pMap) {
  let sumPi = 0;
  let sumV = 0;
  let correct = 0;

  for (const sample of samples) {
    const { obs, mask, action, value } = sample;
    const c = forwardWithCache(obs, pMap);

    let maxLogit = -Infinity;
    for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
      if (mask[a] > 0 && c.logits[a] > maxLogit) maxLogit = c.logits[a];
    }
    const probs = new Float32Array(ACTION_SPACE_SIZE);
    let sumExp = 0;
    for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
      if (mask[a] > 0) {
        const e = Math.exp(Math.max(-40, Math.min(40, c.logits[a] - maxLogit)));
        probs[a] = e;
        sumExp += e;
      }
    }
    let predAct = 0;
    let bestP = -1;
    for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
      if (mask[a] > 0) {
        probs[a] /= sumExp;
        if (probs[a] > bestP) {
          bestP = probs[a];
          predAct = a;
        }
      }
    }

    sumPi += -Math.log(Math.max(1e-12, probs[action]));
    const vDiff = c.val - value;
    sumV += 0.5 * vDiff * vDiff;
    if (predAct === action) correct += 1;
  }

  const n = Math.max(1, samples.length);
  const piLoss = sumPi / n;
  const vLoss = sumV / n;
  return {
    piLoss,
    vLoss,
    combined: piLoss + 0.5 * vLoss,
    acc: correct / n,
  };
}

function accumulateGradients(sample, pMap, batchInv) {
  const { obs, mask, action, value } = sample;
  const c = forwardWithCache(obs, pMap);

  let maxLogit = -Infinity;
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    if (mask[a] > 0 && c.logits[a] > maxLogit) maxLogit = c.logits[a];
  }
  const probs = new Float32Array(ACTION_SPACE_SIZE);
  let sumExp = 0;
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    if (mask[a] > 0) {
      const e = Math.exp(Math.max(-40, Math.min(40, c.logits[a] - maxLogit)));
      probs[a] = e;
      sumExp += e;
    }
  }
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    if (mask[a] > 0) probs[a] /= sumExp;
  }

  const piLoss = -Math.log(Math.max(1e-12, probs[action]));
  const vDiff = c.val - value;
  const vLoss = 0.5 * vDiff * vDiff;

  let predAct = 0;
  let bestP = -1;
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    if (probs[a] > bestP) {
      bestP = probs[a];
      predAct = a;
    }
  }
  const correct = predAct === action ? 1 : 0;

  const dh2 = new Float32Array(HIDDEN2);
  for (let a = 0; a < ACTION_SPACE_SIZE; a++) {
    if (mask[a] <= 0) continue;
    const dLogit = (probs[a] - (a === action ? 1 : 0)) * batchInv;
    pMap.policyB.g[a] += dLogit;
    const row = a * HIDDEN2;
    for (let i = 0; i < HIDDEN2; i++) {
      pMap.policyW.g[row + i] += dLogit * c.h2[i];
      dh2[i] += pMap.policyW.w[row + i] * dLogit;
    }
  }

  const dVRaw = 0.65 * vDiff * (1 - c.val * c.val) * batchInv;
  pMap.valueB.g[0] += dVRaw;
  for (let i = 0; i < HIDDEN2; i++) {
    pMap.valueW.g[i] += dVRaw * c.h2[i];
    dh2[i] += pMap.valueW.w[i] * dVRaw;
  }

  const dxhat2 = new Float32Array(HIDDEN2);
  let s1_2 = 0;
  let s2_2 = 0;
  for (let i = 0; i < HIDDEN2; i++) {
    const dy2 = dh2[i] * (1 - c.h2[i] * c.h2[i]);
    pMap.ln2B.g[i] += dy2;
    pMap.ln2W.g[i] += dy2 * c.xhat2[i];
    const dxh = dy2 * pMap.ln2W.w[i];
    dxhat2[i] = dxh;
    s1_2 += dxh;
    s2_2 += dxh * c.xhat2[i];
  }

  const dh1 = new Float32Array(HIDDEN1);
  const lnScale2 = c.invStd2 / HIDDEN2;
  for (let o = 0; o < HIDDEN2; o++) {
    const dz2 = lnScale2 * (HIDDEN2 * dxhat2[o] - s1_2 - c.xhat2[o] * s2_2);
    pMap.fc2B.g[o] += dz2;
    const row = o * HIDDEN1;
    for (let i = 0; i < HIDDEN1; i++) {
      pMap.fc2W.g[row + i] += dz2 * c.h1[i];
      dh1[i] += pMap.fc2W.w[row + i] * dz2;
    }
  }

  const dxhat1 = new Float32Array(HIDDEN1);
  let s1_1 = 0;
  let s2_1 = 0;
  for (let i = 0; i < HIDDEN1; i++) {
    const dy1 = dh1[i] * (1 - c.h1[i] * c.h1[i]);
    pMap.ln1B.g[i] += dy1;
    pMap.ln1W.g[i] += dy1 * c.xhat1[i];
    const dxh = dy1 * pMap.ln1W.w[i];
    dxhat1[i] = dxh;
    s1_1 += dxh;
    s2_1 += dxh * c.xhat1[i];
  }

  const lnScale1 = c.invStd1 / HIDDEN1;
  for (let o = 0; o < HIDDEN1; o++) {
    const dz1 = lnScale1 * (HIDDEN1 * dxhat1[o] - s1_1 - c.xhat1[o] * s2_1);
    pMap.fc1B.g[o] += dz1;
    const row = o * OBS_DIM;
    for (let i = 0; i < OBS_DIM; i++) {
      pMap.fc1W.g[row + i] += dz1 * obs[i];
    }
  }

  return { piLoss, vLoss, correct };
}

function adamStep(params, lr, stepNum) {
  let gradNormSq = 0;
  for (const p of params) {
    for (let i = 0; i < p.g.length; i++) {
      gradNormSq += p.g[i] * p.g[i];
    }
  }
  const gradNorm = Math.sqrt(gradNormSq);
  const clipScale = gradNorm > 1.0 ? 1.0 / gradNorm : 1.0;

  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const bc1 = 1 - Math.pow(beta1, stepNum);
  const bc2 = 1 - Math.pow(beta2, stepNum);

  for (const p of params) {
    for (let i = 0; i < p.w.length; i++) {
      const g = p.g[i] * clipScale + p.decay * p.w[i];
      p.m[i] = beta1 * p.m[i] + (1 - beta1) * g;
      p.v[i] = beta2 * p.v[i] + (1 - beta2) * g * g;
      const mHat = p.m[i] / bc1;
      const vHat = p.v[i] / bc2;
      p.w[i] -= lr * (mHat / (Math.sqrt(vHat) + eps));
      p.g[i] = 0;
    }
  }
}

function main() {
  const t0 = Date.now();
  const episodes = Number(process.argv[2]) || 600;
  const epochs = Number(process.argv[3]) || 14;
  console.log(`[Bootstrap] Generating ${episodes} public-info Singles+Doubles teacher episodes...`);

  const bc = collectBehavioralCloningEpisodes({
    episodes,
    format: 'mixed',
    teamMode: 'mixed',
    lookahead: true,
  });

  const allSamples = bc.samples.map((s) => ({
    obs: new Float32Array(s.obs),
    mask: new Float32Array(s.mask),
    action: s.action,
    value: s.value,
  }));

  // 85% / 15% split preserving episode-level locality BEFORE move-slot augmentation
  const splitIdx = Math.max(1, Math.floor(allSamples.length * 0.85));
  const rawTrainSamples = allSamples.slice(0, splitIdx);
  const valSamples = allSamples.slice(splitIdx);

  const trainSamples = [];
  for (const s of rawTrainSamples) {
    for (const perm of MOVE_PERMUTATIONS) {
      trainSamples.push(permuteMoveSlots(s, perm));
    }
  }

  console.log(
    `[Bootstrap] Collected ${allSamples.length} transitions (rawTrain=${rawTrainSamples.length} -> 4x aug train=${trainSamples.length}, val=${valSamples.length}) in ${((Date.now() - t0) / 1000).toFixed(1)}s ` +
      `(Teacher win rate: ${(bc.winRate * 100).toFixed(1)}%)`
  );

  const rng = makeRng(20261218);
  const params = createParams(rng);
  const pMap = Object.fromEntries(params.map((p) => [p.name, p]));

  const indices = new Int32Array(trainSamples.length);
  for (let i = 0; i < trainSamples.length; i++) indices[i] = i;

  const batchSize = 128;
  const baseLr = 2.0e-3;
  let stepNum = 0;

  let bestValCombined = Infinity;
  let bestEpoch = 0;
  let bestSnapshot = params.map((p) => new Float32Array(p.w));

  for (let epoch = 1; epoch <= epochs; epoch++) {
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }

    const cosine = 0.5 * (1 + Math.cos(Math.PI * ((epoch - 1) / Math.max(1, epochs - 1))));
    const lr = baseLr * (0.15 + 0.85 * cosine);

    let epPi = 0;
    let epV = 0;
    let epCorrect = 0;

    for (let start = 0; start < indices.length; start += batchSize) {
      const end = Math.min(indices.length, start + batchSize);
      const bLen = end - start;
      const bInv = 1 / bLen;
      for (let k = start; k < end; k++) {
        const res = accumulateGradients(trainSamples[indices[k]], pMap, bInv);
        epPi += res.piLoss;
        epV += res.vLoss;
        epCorrect += res.correct;
      }
      stepNum += 1;
      adamStep(params, lr, stepNum);
    }

    const valStats = evaluateLoss(valSamples, pMap);
    const isBest = valStats.combined < bestValCombined;
    if (isBest) {
      bestValCombined = valStats.combined;
      bestEpoch = epoch;
      bestSnapshot = params.map((p) => new Float32Array(p.w));
    }

    console.log(
      `  Epoch ${String(epoch).padStart(2)}/${epochs} | ` +
        `train_pi=${(epPi / trainSamples.length).toFixed(4)} acc=${((epCorrect / trainSamples.length) * 100).toFixed(1)}% | ` +
        `val_pi=${valStats.piLoss.toFixed(4)} val_v=${valStats.vLoss.toFixed(4)} val_acc=${(valStats.acc * 100).toFixed(1)}%` +
        (isBest ? ' *BEST*' : '')
    );
  }

  // Restore best validation weights
  const bestMap = {};
  for (let i = 0; i < params.length; i++) {
    const arr = bestSnapshot[i];
    for (let j = 0; j < arr.length; j++) {
      if (!Number.isFinite(arr[j])) {
        throw new Error(`Non-finite weight detected in ${params[i].name}[${j}]`);
      }
    }
    bestMap[params[i].name] = arr;
  }

  const weightsData = {
    version: 1,
    obsDim: OBS_DIM,
    hidden1: HIDDEN1,
    hidden2: HIDDEN2,
    actionDim: ACTION_SPACE_SIZE,
    source: 'bootstrap',
    trainedSteps: trainSamples.length,
    trainedEpisodes: episodes,
    valueTrust: 0.35,
    fc1W: encodeFloat32Base64(bestMap.fc1W),
    fc1B: encodeFloat32Base64(bestMap.fc1B),
    ln1W: encodeFloat32Base64(bestMap.ln1W),
    ln1B: encodeFloat32Base64(bestMap.ln1B),
    fc2W: encodeFloat32Base64(bestMap.fc2W),
    fc2B: encodeFloat32Base64(bestMap.fc2B),
    ln2W: encodeFloat32Base64(bestMap.ln2W),
    ln2B: encodeFloat32Base64(bestMap.ln2B),
    policyW: encodeFloat32Base64(bestMap.policyW),
    policyB: encodeFloat32Base64(bestMap.policyB),
    valueW: encodeFloat32Base64(bestMap.valueW),
    valueB: encodeFloat32Base64(bestMap.valueB),
  };

  const outPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../src/engine/neuralWeights.ts'
  );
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

export const NEURAL_WEIGHTS: NeuralWeightsData = ${JSON.stringify(weightsData, null, 2)};
`;
  fs.writeFileSync(outPath, tsBody, 'utf-8');
  console.log(
    `[Bootstrap] Exported best epoch #${bestEpoch} (val_combined=${bestValCombined.toFixed(4)}) to ${outPath} in ${((Date.now() - t0) / 1000).toFixed(1)}s`
  );
}

main();
