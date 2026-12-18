// Fast C++17 + OpenMP/AVX2 trainer for Pokemon Champions MLP (318 -> 160 -> 96 -> (20, 1))
// Exact forward/LayerNorm/Tanh parity with src/engine/neuralAi.ts and ml/train_ppo.py

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <numeric>
#include <random>
#include <string>
#include <vector>

#ifdef _OPENMP
#include <omp.h>
#endif

namespace {

constexpr int OBS_DIM = 318;
constexpr int H1 = 160;
constexpr int H2 = 96;
constexpr int ACT_DIM = 20;
constexpr float LN_EPS = 1e-5f;

constexpr int FC1W_SZ = H1 * OBS_DIM;  // 50880
constexpr int FC1B_SZ = H1;            // 160
constexpr int LN1W_SZ = H1;            // 160
constexpr int LN1B_SZ = H1;            // 160
constexpr int FC2W_SZ = H2 * H1;       // 15360
constexpr int FC2B_SZ = H2;            // 96
constexpr int LN2W_SZ = H2;            // 96
constexpr int LN2B_SZ = H2;            // 96
constexpr int POLW_SZ = ACT_DIM * H2;  // 1920
constexpr int POLB_SZ = ACT_DIM;       // 20
constexpr int VALW_SZ = H2;            // 96
constexpr int VALB_SZ = 1;             // 1

constexpr int TOTAL_PARAMS =
    FC1W_SZ + FC1B_SZ + LN1W_SZ + LN1B_SZ +
    FC2W_SZ + FC2B_SZ + LN2W_SZ + LN2B_SZ +
    POLW_SZ + POLB_SZ + VALW_SZ + VALB_SZ;  // 69045

struct ParamBlock {
  float fc1W[FC1W_SZ];
  float fc1B[FC1B_SZ];
  float ln1W[LN1W_SZ];
  float ln1B[LN1B_SZ];
  float fc2W[FC2W_SZ];
  float fc2B[FC2B_SZ];
  float ln2W[LN2W_SZ];
  float ln2B[LN2B_SZ];
  float policyW[POLW_SZ];
  float policyB[POLB_SZ];
  float valueW[VALW_SZ];
  float valueB[VALB_SZ];

  float* flat() { return fc1W; }
  const float* flat() const { return fc1W; }
};

static_assert(sizeof(ParamBlock) == TOTAL_PARAMS * sizeof(float), "ParamBlock must be tightly packed");

struct BcRecord {
  float obs[OBS_DIM];
  float mask[ACT_DIM];
  int32_t action;
  float value;
};
static_assert(sizeof(BcRecord) == (OBS_DIM + ACT_DIM + 2) * 4, "BcRecord size mismatch");

struct PpoRecord {
  float obs[OBS_DIM];
  float mask[ACT_DIM];
  int32_t action;
  float oldLogProb;
  float adv;
  float ret;
};
static_assert(sizeof(PpoRecord) == (OBS_DIM + ACT_DIM + 4) * 4, "PpoRecord size mismatch");

struct ForwardCache {
  float invStd1;
  float xhat1[H1];
  float h1[H1];
  float invStd2;
  float xhat2[H2];
  float h2[H2];
  float logits[ACT_DIM];
  float val;
};

void forwardWithCache(const float* obs, const ParamBlock& p, ForwardCache& c) {
  float z1[H1];
  for (int o = 0; o < H1; ++o) {
    float acc = p.fc1B[o];
    const float* row = p.fc1W + o * OBS_DIM;
    for (int i = 0; i < OBS_DIM; ++i) {
      acc += row[i] * obs[i];
    }
    z1[o] = acc;
  }

  float mean1 = 0.0f;
  for (int i = 0; i < H1; ++i) mean1 += z1[i];
  mean1 /= static_cast<float>(H1);

  float var1 = 0.0f;
  for (int i = 0; i < H1; ++i) {
    float d = z1[i] - mean1;
    var1 += d * d;
  }
  const float invStd1 = 1.0f / std::sqrt(var1 / static_cast<float>(H1) + LN_EPS);
  c.invStd1 = invStd1;
  for (int i = 0; i < H1; ++i) {
    float xh = (z1[i] - mean1) * invStd1;
    c.xhat1[i] = xh;
    c.h1[i] = std::tanh(xh * p.ln1W[i] + p.ln1B[i]);
  }

  float z2[H2];
  for (int o = 0; o < H2; ++o) {
    float acc = p.fc2B[o];
    const float* row = p.fc2W + o * H1;
    for (int i = 0; i < H1; ++i) {
      acc += row[i] * c.h1[i];
    }
    z2[o] = acc;
  }

  float mean2 = 0.0f;
  for (int i = 0; i < H2; ++i) mean2 += z2[i];
  mean2 /= static_cast<float>(H2);

  float var2 = 0.0f;
  for (int i = 0; i < H2; ++i) {
    float d = z2[i] - mean2;
    var2 += d * d;
  }
  const float invStd2 = 1.0f / std::sqrt(var2 / static_cast<float>(H2) + LN_EPS);
  c.invStd2 = invStd2;
  for (int i = 0; i < H2; ++i) {
    float xh = (z2[i] - mean2) * invStd2;
    c.xhat2[i] = xh;
    c.h2[i] = std::tanh(xh * p.ln2W[i] + p.ln2B[i]);
  }

  for (int a = 0; a < ACT_DIM; ++a) {
    float acc = p.policyB[a];
    const float* row = p.policyW + a * H2;
    for (int i = 0; i < H2; ++i) {
      acc += row[i] * c.h2[i];
    }
    c.logits[a] = acc;
  }

  float vRaw = p.valueB[0];
  for (int i = 0; i < H2; ++i) {
    vRaw += p.valueW[i] * c.h2[i];
  }
  c.val = std::tanh(vRaw);
}

void maskedSoftmax(const float* logits, const float* mask, float* probs) {
  float maxL = -1e30f;
  int legalCount = 0;
  for (int a = 0; a < ACT_DIM; ++a) {
    probs[a] = 0.0f;
    if (mask[a] > 0.0f) {
      if (logits[a] > maxL) maxL = logits[a];
      ++legalCount;
    }
  }
  if (legalCount == 0) return;

  float sumExp = 0.0f;
  for (int a = 0; a < ACT_DIM; ++a) {
    if (mask[a] > 0.0f) {
      float diff = std::max(-40.0f, std::min(40.0f, logits[a] - maxL));
      float e = std::exp(diff);
      probs[a] = e;
      sumExp += e;
    }
  }
  if (sumExp > 0.0f) {
    float inv = 1.0f / sumExp;
    for (int a = 0; a < ACT_DIM; ++a) {
      if (mask[a] > 0.0f) probs[a] *= inv;
    }
  } else {
    float u = 1.0f / static_cast<float>(legalCount);
    for (int a = 0; a < ACT_DIM; ++a) {
      if (mask[a] > 0.0f) probs[a] = u;
    }
  }
}

void backpropHeadToTrunk(
    const float* obs,
    const ParamBlock& p,
    const ForwardCache& c,
    const float* mask,
    const float* dLogits,
    float dVRaw,
    ParamBlock& grad) {
  float dh2[H2];
  std::memset(dh2, 0, sizeof(dh2));

  for (int a = 0; a < ACT_DIM; ++a) {
    if (mask[a] <= 0.0f) continue;
    const float dl = dLogits[a];
    grad.policyB[a] += dl;
    float* gRow = grad.policyW + a * H2;
    const float* wRow = p.policyW + a * H2;
    for (int i = 0; i < H2; ++i) {
      gRow[i] += dl * c.h2[i];
      dh2[i] += wRow[i] * dl;
    }
  }

  grad.valueB[0] += dVRaw;
  for (int i = 0; i < H2; ++i) {
    grad.valueW[i] += dVRaw * c.h2[i];
    dh2[i] += p.valueW[i] * dVRaw;
  }

  float dxhat2[H2];
  float s1_2 = 0.0f;
  float s2_2 = 0.0f;
  for (int i = 0; i < H2; ++i) {
    float dy2 = dh2[i] * (1.0f - c.h2[i] * c.h2[i]);
    grad.ln2B[i] += dy2;
    grad.ln2W[i] += dy2 * c.xhat2[i];
    float dxh = dy2 * p.ln2W[i];
    dxhat2[i] = dxh;
    s1_2 += dxh;
    s2_2 += dxh * c.xhat2[i];
  }

  float dh1[H1];
  std::memset(dh1, 0, sizeof(dh1));
  const float lnScale2 = c.invStd2 / static_cast<float>(H2);
  for (int o = 0; o < H2; ++o) {
    float dz2 = lnScale2 * (static_cast<float>(H2) * dxhat2[o] - s1_2 - c.xhat2[o] * s2_2);
    grad.fc2B[o] += dz2;
    float* gRow = grad.fc2W + o * H1;
    const float* wRow = p.fc2W + o * H1;
    for (int i = 0; i < H1; ++i) {
      gRow[i] += dz2 * c.h1[i];
      dh1[i] += wRow[i] * dz2;
    }
  }

  float dxhat1[H1];
  float s1_1 = 0.0f;
  float s2_1 = 0.0f;
  for (int i = 0; i < H1; ++i) {
    float dy1 = dh1[i] * (1.0f - c.h1[i] * c.h1[i]);
    grad.ln1B[i] += dy1;
    grad.ln1W[i] += dy1 * c.xhat1[i];
    float dxh = dy1 * p.ln1W[i];
    dxhat1[i] = dxh;
    s1_1 += dxh;
    s2_1 += dxh * c.xhat1[i];
  }

  const float lnScale1 = c.invStd1 / static_cast<float>(H1);
  for (int o = 0; o < H1; ++o) {
    float dz1 = lnScale1 * (static_cast<float>(H1) * dxhat1[o] - s1_1 - c.xhat1[o] * s2_1);
    grad.fc1B[o] += dz1;
    float* gRow = grad.fc1W + o * OBS_DIM;
    for (int i = 0; i < OBS_DIM; ++i) {
      gRow[i] += dz1 * obs[i];
    }
  }
}

std::vector<float> buildDecayMask(float decay) {
  std::vector<float> d(TOTAL_PARAMS, 0.0f);
  int off = 0;
  std::fill_n(d.data() + off, FC1W_SZ, decay);
  off += FC1W_SZ + FC1B_SZ + LN1W_SZ + LN1B_SZ;
  std::fill_n(d.data() + off, FC2W_SZ, decay);
  off += FC2W_SZ + FC2B_SZ + LN2W_SZ + LN2B_SZ;
  std::fill_n(d.data() + off, POLW_SZ, decay);
  off += POLW_SZ + POLB_SZ;
  std::fill_n(d.data() + off, VALW_SZ, decay);
  return d;
}

void initWeights(ParamBlock& p, uint32_t seed) {
  std::memset(&p, 0, sizeof(p));
  std::mt19937 rng(seed);
  std::normal_distribution<float> norm(0.0f, 1.0f);

  auto fillMat = [&](float* dst, int len, float scale, int inDim) {
    float s = scale / std::sqrt(static_cast<float>(inDim));
    for (int i = 0; i < len; ++i) dst[i] = norm(rng) * s;
  };

  fillMat(p.fc1W, FC1W_SZ, 1.2f, OBS_DIM);
  fillMat(p.fc2W, FC2W_SZ, 1.2f, H1);
  fillMat(p.policyW, POLW_SZ, 0.2f, H2);
  fillMat(p.valueW, VALW_SZ, 0.5f, H2);
  for (int i = 0; i < LN1W_SZ; ++i) p.ln1W[i] = 1.0f;
  for (int i = 0; i < LN2W_SZ; ++i) p.ln2W[i] = 1.0f;
}

bool loadWeights(const std::string& path, ParamBlock& p) {
  std::ifstream in(path, std::ios::binary);
  if (!in) return false;
  in.read(reinterpret_cast<char*>(&p), sizeof(ParamBlock));
  return in.gcount() == sizeof(ParamBlock);
}

bool saveWeights(const std::string& path, const ParamBlock& p) {
  std::ofstream out(path, std::ios::binary);
  if (!out) return false;
  out.write(reinterpret_cast<const char*>(&p), sizeof(ParamBlock));
  return static_cast<bool>(out);
}

struct AdamState {
  uint32_t step = 0;
  std::vector<float> m;
  std::vector<float> v;

  AdamState() : m(TOTAL_PARAMS, 0.0f), v(TOTAL_PARAMS, 0.0f) {}

  bool load(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) return false;
    in.read(reinterpret_cast<char*>(&step), sizeof(uint32_t));
    in.read(reinterpret_cast<char*>(m.data()), TOTAL_PARAMS * sizeof(float));
    in.read(reinterpret_cast<char*>(v.data()), TOTAL_PARAMS * sizeof(float));
    return static_cast<bool>(in);
  }

  bool save(const std::string& path) const {
    std::ofstream out(path, std::ios::binary);
    if (!out) return false;
    out.write(reinterpret_cast<const char*>(&step), sizeof(uint32_t));
    out.write(reinterpret_cast<const char*>(m.data()), TOTAL_PARAMS * sizeof(float));
    out.write(reinterpret_cast<const char*>(v.data()), TOTAL_PARAMS * sizeof(float));
    return static_cast<bool>(out);
  }
};

void adamwStep(
    ParamBlock& params,
    const ParamBlock& grad,
    AdamState& st,
    const std::vector<float>& decayMask,
    float lr,
    float maxNorm) {
  const float* g = grad.flat();
  float* w = params.flat();

  double normSq = 0.0;
  for (int i = 0; i < TOTAL_PARAMS; ++i) {
    normSq += static_cast<double>(g[i]) * static_cast<double>(g[i]);
  }
  const float gradNorm = static_cast<float>(std::sqrt(normSq));
  const float clipScale = (gradNorm > maxNorm && gradNorm > 0.0f) ? (maxNorm / gradNorm) : 1.0f;

  st.step += 1;
  constexpr float beta1 = 0.9f;
  constexpr float beta2 = 0.999f;
  constexpr float eps = 1e-8f;
  const float bc1 = 1.0f - std::pow(beta1, static_cast<float>(st.step));
  const float bc2 = 1.0f - std::pow(beta2, static_cast<float>(st.step));

  for (int i = 0; i < TOTAL_PARAMS; ++i) {
    float gi = g[i] * clipScale;
    st.m[i] = beta1 * st.m[i] + (1.0f - beta1) * gi;
    st.v[i] = beta2 * st.v[i] + (1.0f - beta2) * gi * gi;
    float mHat = st.m[i] / bc1;
    float vHat = st.v[i] / bc2;
    float dec = decayMask[i];
    if (dec > 0.0f) w[i] -= lr * dec * w[i];
    w[i] -= lr * (mHat / (std::sqrt(vHat) + eps));
  }
}

void reduceGradBuffers(std::vector<ParamBlock>& threadGrads) {
  const int nThreads = static_cast<int>(threadGrads.size());
  if (nThreads <= 1) return;
  float* dst = threadGrads[0].flat();
  for (int t = 1; t < nThreads; ++t) {
    const float* src = threadGrads[t].flat();
    for (int i = 0; i < TOTAL_PARAMS; ++i) {
      dst[i] += src[i];
    }
  }
}

int runBcMode(
    const std::string& dataPath,
    const std::string& outPath,
    int epochs,
    int batchSize,
    float baseLr,
    float decay,
    uint32_t seed) {
  std::ifstream in(dataPath, std::ios::binary);
  if (!in) {
    std::cerr << "Failed to open BC data file: " << dataPath << "\n";
    return 1;
  }
  uint32_t header[4] = {0, 0, 0, 0};
  in.read(reinterpret_cast<char*>(header), sizeof(header));
  uint32_t nTrain = header[0];
  uint32_t nVal = header[1];
  uint32_t obsDim = header[2];
  uint32_t actDim = header[3];
  if (obsDim != OBS_DIM || actDim != ACT_DIM || nTrain == 0) {
    std::cerr << "Invalid BC data header\n";
    return 1;
  }

  std::vector<BcRecord> trainData(nTrain);
  std::vector<BcRecord> valData(nVal);
  in.read(reinterpret_cast<char*>(trainData.data()), nTrain * sizeof(BcRecord));
  if (nVal > 0) {
    in.read(reinterpret_cast<char*>(valData.data()), nVal * sizeof(BcRecord));
  }
  if (!in) {
    std::cerr << "Truncated BC data file\n";
    return 1;
  }

  ParamBlock weights;
  initWeights(weights, seed);
  ParamBlock bestWeights = weights;
  AdamState adam;
  std::vector<float> decayMask = buildDecayMask(decay);

  std::vector<int> indices(nTrain);
  std::iota(indices.begin(), indices.end(), 0);
  std::mt19937 shufRng(seed + 17);

  int maxThreads = 1;
#ifdef _OPENMP
  maxThreads = std::max(1, omp_get_max_threads());
#endif
  std::vector<ParamBlock> threadGrads(maxThreads);

  double bestCombined = 1e30;
  int bestEpoch = 0;
  constexpr float PI_F = 3.14159265358979323846f;

  std::cout << "[Native BC] nTrain=" << nTrain << " nVal=" << nVal
            << " epochs=" << epochs << " batch=" << batchSize
            << " threads=" << maxThreads << "\n" << std::flush;

  for (int epoch = 1; epoch <= epochs; ++epoch) {
    std::shuffle(indices.begin(), indices.end(), shufRng);
    float cosine = 0.5f * (1.0f + std::cos(PI_F * (static_cast<float>(epoch - 1) / std::max(1, epochs - 1))));
    float lr = baseLr * (0.1f + 0.9f * cosine);

    double epPi = 0.0;
    double epV = 0.0;
    int64_t epCorrect = 0;

    for (uint32_t start = 0; start < nTrain; start += static_cast<uint32_t>(batchSize)) {
      uint32_t end = std::min(nTrain, start + static_cast<uint32_t>(batchSize));
      int bLen = static_cast<int>(end - start);
      float invB = 1.0f / static_cast<float>(bLen);

      for (int t = 0; t < maxThreads; ++t) {
        std::memset(&threadGrads[t], 0, sizeof(ParamBlock));
      }

      double batchPi = 0.0;
      double batchV = 0.0;
      int batchCorrect = 0;

#ifdef _OPENMP
#pragma omp parallel for schedule(static) reduction(+ : batchPi, batchV, batchCorrect)
#endif
      for (int k = 0; k < bLen; ++k) {
        int tid = 0;
#ifdef _OPENMP
        tid = omp_get_thread_num();
#endif
        const BcRecord& rec = trainData[indices[start + k]];
        ForwardCache c;
        forwardWithCache(rec.obs, weights, c);

        float probs[ACT_DIM];
        maskedSoftmax(c.logits, rec.mask, probs);

        int act = std::max(0, std::min(ACT_DIM - 1, static_cast<int>(rec.action)));
        float pAct = std::max(1e-12f, probs[act]);
        batchPi += -std::log(pAct);

        float vDiff = c.val - rec.value;
        batchV += 0.5 * static_cast<double>(vDiff) * static_cast<double>(vDiff);

        int predAct = 0;
        float bestP = -1.0f;
        for (int a = 0; a < ACT_DIM; ++a) {
          if (rec.mask[a] > 0.0f && probs[a] > bestP) {
            bestP = probs[a];
            predAct = a;
          }
        }
        if (predAct == act) ++batchCorrect;

        float dLogits[ACT_DIM];
        for (int a = 0; a < ACT_DIM; ++a) {
          if (rec.mask[a] > 0.0f) {
            dLogits[a] = (probs[a] - (a == act ? 1.0f : 0.0f)) * invB;
          } else {
            dLogits[a] = 0.0f;
          }
        }
        float dVRaw = 0.5f * vDiff * (1.0f - c.val * c.val) * invB;
        backpropHeadToTrunk(rec.obs, weights, c, rec.mask, dLogits, dVRaw, threadGrads[tid]);
      }

      epPi += batchPi;
      epV += batchV;
      epCorrect += batchCorrect;

      reduceGradBuffers(threadGrads);
      adamwStep(weights, threadGrads[0], adam, decayMask, lr, 1.0f);
    }

    // Evaluate validation set in parallel
    double valPi = 0.0;
    double valV = 0.0;
    int64_t valCorrect = 0;

    if (nVal > 0) {
#ifdef _OPENMP
#pragma omp parallel for schedule(static) reduction(+ : valPi, valV, valCorrect)
#endif
      for (int i = 0; i < static_cast<int>(nVal); ++i) {
        const BcRecord& rec = valData[i];
        ForwardCache c;
        forwardWithCache(rec.obs, weights, c);
        float probs[ACT_DIM];
        maskedSoftmax(c.logits, rec.mask, probs);

        int act = std::max(0, std::min(ACT_DIM - 1, static_cast<int>(rec.action)));
        valPi += -std::log(std::max(1e-12f, probs[act]));
        float vDiff = c.val - rec.value;
        valV += 0.5 * static_cast<double>(vDiff) * static_cast<double>(vDiff);

        int predAct = 0;
        float bestP = -1.0f;
        for (int a = 0; a < ACT_DIM; ++a) {
          if (rec.mask[a] > 0.0f && probs[a] > bestP) {
            bestP = probs[a];
            predAct = a;
          }
        }
        if (predAct == act) ++valCorrect;
      }
    }

    double trPiMean = epPi / static_cast<double>(nTrain);
    double trAcc = static_cast<double>(epCorrect) / static_cast<double>(nTrain);
    double vaPiMean = nVal > 0 ? valPi / static_cast<double>(nVal) : trPiMean;
    double vaVMean = nVal > 0 ? valV / static_cast<double>(nVal) : (epV / static_cast<double>(nTrain));
    double vaAcc = nVal > 0 ? static_cast<double>(valCorrect) / static_cast<double>(nVal) : trAcc;
    double combined = vaPiMean + 0.5 * vaVMean;

    bool isBest = combined < bestCombined;
    if (isBest) {
      bestCombined = combined;
      bestEpoch = epoch;
      bestWeights = weights;
    }

    std::printf(
        "  BC Epoch %2d/%2d | train_pi=%.4f acc=%.1f%% | val_pi=%.4f val_v=%.4f val_acc=%.1f%%%s\n",
        epoch, epochs, trPiMean, trAcc * 100.0, vaPiMean, vaVMean, vaAcc * 100.0,
        isBest ? " *BEST*" : "");
    std::fflush(stdout);
  }

  if (!saveWeights(outPath, bestWeights)) {
    std::cerr << "Failed to write output weights: " << outPath << "\n";
    return 1;
  }
  std::cout << "[Native BC] Saved best epoch #" << bestEpoch
            << " (val_combined=" << bestCombined << ") to " << outPath << "\n" << std::flush;
  return 0;
}

int runPpoMode(
    const std::string& inPath,
    const std::string& dataPath,
    const std::string& outPath,
    const std::string& adamPath,
    int epochs,
    int batchSize,
    float lr,
    float clipEps,
    float entCoef,
    float vCoef,
    float decay,
    float targetKL,
    uint32_t seed) {
  ParamBlock weights;
  if (!loadWeights(inPath, weights)) {
    std::cerr << "Failed to load PPO input weights: " << inPath << "\n";
    return 1;
  }

  std::ifstream in(dataPath, std::ios::binary);
  if (!in) {
    std::cerr << "Failed to open PPO rollout file: " << dataPath << "\n";
    return 1;
  }
  uint32_t header[4] = {0, 0, 0, 0};
  in.read(reinterpret_cast<char*>(header), sizeof(header));
  uint32_t nSamples = header[0];
  uint32_t obsDim = header[1];
  uint32_t actDim = header[2];
  if (obsDim != OBS_DIM || actDim != ACT_DIM || nSamples == 0) {
    std::cerr << "Invalid PPO data header\n";
    return 1;
  }

  std::vector<PpoRecord> samples(nSamples);
  in.read(reinterpret_cast<char*>(samples.data()), nSamples * sizeof(PpoRecord));
  if (!in) {
    std::cerr << "Truncated PPO data file\n";
    return 1;
  }

  AdamState adam;
  if (!adamPath.empty()) {
    adam.load(adamPath);
  }
  std::vector<float> decayMask = buildDecayMask(decay);

  std::vector<int> indices(nSamples);
  std::iota(indices.begin(), indices.end(), 0);
  std::mt19937 shufRng(seed);

  int maxThreads = 1;
#ifdef _OPENMP
  maxThreads = std::max(1, omp_get_max_threads());
#endif
  std::vector<ParamBlock> threadGrads(maxThreads);

  double sumPgLoss = 0.0;
  double sumVLoss = 0.0;
  double sumEnt = 0.0;
  double lastApproxKL = 0.0;
  double sumClipFrac = 0.0;
  int64_t totalEvalCount = 0;
  int epochsRun = 0;

  for (int ep = 1; ep <= epochs; ++ep) {
    std::shuffle(indices.begin(), indices.end(), shufRng);

    double epKL = 0.0;
    int64_t epCount = 0;

    for (uint32_t start = 0; start < nSamples; start += static_cast<uint32_t>(batchSize)) {
      uint32_t end = std::min(nSamples, start + static_cast<uint32_t>(batchSize));
      int bLen = static_cast<int>(end - start);
      float invB = 1.0f / static_cast<float>(bLen);

      for (int t = 0; t < maxThreads; ++t) {
        std::memset(&threadGrads[t], 0, sizeof(ParamBlock));
      }

      double mbPg = 0.0;
      double mbV = 0.0;
      double mbEnt = 0.0;
      double mbKL = 0.0;
      int mbClips = 0;

#ifdef _OPENMP
#pragma omp parallel for schedule(static) reduction(+ : mbPg, mbV, mbEnt, mbKL, mbClips)
#endif
      for (int k = 0; k < bLen; ++k) {
        int tid = 0;
#ifdef _OPENMP
        tid = omp_get_thread_num();
#endif
        const PpoRecord& rec = samples[indices[start + k]];
        ForwardCache c;
        forwardWithCache(rec.obs, weights, c);

        float probs[ACT_DIM];
        maskedSoftmax(c.logits, rec.mask, probs);

        float logProbs[ACT_DIM];
        float H = 0.0f;
        for (int a = 0; a < ACT_DIM; ++a) {
          if (rec.mask[a] > 0.0f) {
            float lp = std::log(std::max(1e-12f, probs[a]));
            logProbs[a] = lp;
            H -= probs[a] * lp;
          } else {
            logProbs[a] = 0.0f;
          }
        }

        int act = std::max(0, std::min(ACT_DIM - 1, static_cast<int>(rec.action)));
        float newLogProb = (rec.mask[act] > 0.0f) ? logProbs[act] : -12.0f;
        float logRatio = std::max(-20.0f, std::min(20.0f, newLogProb - rec.oldLogProb));
        float ratio = std::exp(logRatio);

        float surr1 = ratio * rec.adv;
        float clampedRatio = std::max(1.0f - clipEps, std::min(1.0f + clipEps, ratio));
        float surr2 = clampedRatio * rec.adv;
        float pgLoss = -std::min(surr1, surr2);

        bool clipped = (ratio > 1.0f + clipEps) || (ratio < 1.0f - clipEps);
        if (clipped) ++mbClips;

        bool unclippedGrad = (rec.adv >= 0.0f) ? (ratio <= 1.0f + clipEps) : (ratio >= 1.0f - clipEps);
        float pgCoeff = (rec.mask[act] > 0.0f && unclippedGrad) ? (-ratio * rec.adv) : 0.0f;

        float vDiff = c.val - rec.ret;
        mbPg += static_cast<double>(pgLoss);
        mbV += 0.5 * static_cast<double>(vDiff) * static_cast<double>(vDiff);
        mbEnt += static_cast<double>(H);
        mbKL += static_cast<double>((ratio - 1.0f) - logRatio);

        float dLogits[ACT_DIM];
        for (int a = 0; a < ACT_DIM; ++a) {
          if (rec.mask[a] > 0.0f) {
            float dPg = pgCoeff * ((a == act ? 1.0f : 0.0f) - probs[a]);
            float dEnt = entCoef * probs[a] * (logProbs[a] + H);
            dLogits[a] = (dPg + dEnt) * invB;
          } else {
            dLogits[a] = 0.0f;
          }
        }
        float dVRaw = vCoef * vDiff * (1.0f - c.val * c.val) * invB;
        backpropHeadToTrunk(rec.obs, weights, c, rec.mask, dLogits, dVRaw, threadGrads[tid]);
      }

      sumPgLoss += mbPg;
      sumVLoss += mbV;
      sumEnt += mbEnt;
      sumClipFrac += static_cast<double>(mbClips);
      totalEvalCount += bLen;
      epKL += mbKL;
      epCount += bLen;

      reduceGradBuffers(threadGrads);
      adamwStep(weights, threadGrads[0], adam, decayMask, lr, 1.0f);
    }

    epochsRun = ep;
    lastApproxKL = epCount > 0 ? (epKL / static_cast<double>(epCount)) : 0.0;
    if (targetKL > 0.0f && lastApproxKL > static_cast<double>(targetKL)) {
      break;
    }
  }

  if (!saveWeights(outPath, weights)) {
    std::cerr << "Failed to write PPO output weights: " << outPath << "\n";
    return 1;
  }
  if (!adamPath.empty()) {
    adam.save(adamPath);
  }

  double denom = static_cast<double>(std::max<int64_t>(1, totalEvalCount));
  std::printf(
      "{\"ok\":true,\"pgLoss\":%.6f,\"vLoss\":%.6f,\"entropy\":%.6f,\"approxKL\":%.6f,\"clipFrac\":%.6f,\"epochsRun\":%d}\n",
      sumPgLoss / denom,
      sumVLoss / denom,
      sumEnt / denom,
      lastApproxKL,
      sumClipFrac / denom,
      epochsRun);
  return 0;
}

int runCheckMode(const std::string& inPath, const std::string& obsPath) {
  ParamBlock weights;
  if (!loadWeights(inPath, weights)) {
    std::cerr << "Failed to load check weights: " << inPath << "\n";
    return 1;
  }
  std::ifstream in(obsPath, std::ios::binary);
  if (!in) {
    std::cerr << "Failed to open obs file: " << obsPath << "\n";
    return 1;
  }
  float obs[OBS_DIM];
  in.read(reinterpret_cast<char*>(obs), sizeof(obs));
  if (in.gcount() != sizeof(obs)) {
    std::cerr << "Invalid obs size\n";
    return 1;
  }

  ForwardCache c;
  forwardWithCache(obs, weights, c);
  std::printf("{\"logits\":[");
  for (int i = 0; i < ACT_DIM; ++i) {
    std::printf("%s%.9g", i > 0 ? "," : "", c.logits[i]);
  }
  std::printf("],\"value\":%.9g}\n", c.val);
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  std::string mode;
  std::string dataPath;
  std::string inPath;
  std::string outPath;
  std::string adamPath;
  std::string obsPath;
  int epochs = 24;
  int batchSize = 256;
  float lr = 0.0025f;
  float clipEps = 0.2f;
  float entCoef = 0.015f;
  float vCoef = 0.5f;
  float decay = 0.001f;
  float targetKL = 0.03f;
  uint32_t seed = 20261218;

  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    auto nextVal = [&]() -> std::string {
      if (i + 1 >= argc) return "";
      return argv[++i];
    };
    if (arg == "--mode") mode = nextVal();
    else if (arg == "--data") dataPath = nextVal();
    else if (arg == "--in-weights") inPath = nextVal();
    else if (arg == "--out-weights") outPath = nextVal();
    else if (arg == "--adam") adamPath = nextVal();
    else if (arg == "--obs") obsPath = nextVal();
    else if (arg == "--epochs") epochs = std::atoi(nextVal().c_str());
    else if (arg == "--batch") batchSize = std::atoi(nextVal().c_str());
    else if (arg == "--lr") lr = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--clip") clipEps = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--ent") entCoef = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--vcoef") vCoef = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--decay") decay = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--target-kl") targetKL = std::strtof(nextVal().c_str(), nullptr);
    else if (arg == "--seed") seed = static_cast<uint32_t>(std::strtoul(nextVal().c_str(), nullptr, 10));
  }

  if (mode == "bc") {
    return runBcMode(dataPath, outPath, epochs, batchSize, lr, decay, seed);
  }
  if (mode == "ppo") {
    return runPpoMode(inPath, dataPath, outPath, adamPath, epochs, batchSize, lr, clipEps, entCoef, vCoef, decay, targetKL, seed);
  }
  if (mode == "check") {
    return runCheckMode(inPath, obsPath);
  }

  std::cerr << "Unknown or missing --mode (expected bc | ppo | check)\n";
  return 1;
}
