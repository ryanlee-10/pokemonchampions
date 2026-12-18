# Pokémon Champions — Neural AI & GPU Training Pipeline

This folder contains the headless Node.js RL simulator bridge, PyTorch GPU training pipeline, and benchmark tools for **Pokémon Champions (Regulation Set M-C)**.

## Difficulty Tiers & Fair Simultaneous Play

| Tier | Engine | Behavior |
| :--- | :--- | :--- |
| **Casual** | Heuristic (`cpuAi.ts`) | Valid moves with light randomness |
| **Tactical** | Meta Heuristic (`cpuAi.ts`) | Type matchups, Fake Out, Protect decay, Tailwind/Trick Room, Doubles focus-fire |
| **Master** | Neural Policy + Value (`neuralAi.ts`) | Fast 4×1 neural lookahead with `318 → 160 → 96 → (20, 1)` MLP + LayerNorm & voluntary switches |
| **Champion** | Neural + 1-Ply Search (`neuralAi.ts`) | Evaluates top CPU vs plausible opponent joint moves on public state only |

**Zero-Peeking Guarantee:**
- Neither the neural network nor Champion search ever sees the move the human player chose for the current turn.
- [`sanitizeOpponentTeamForPublicInfo`](../src/engine/battleEncoder.ts) strips all hidden opponent bench Pokémon (species, moves, items, stats, HP%) before encoding or lookahead simulation — only active Pokémon on the field and public Pokéball alive counts are exposed.

---

## Training on Google Colab or Kaggle (Free T4 / Pro L4 / P100 GPU)

1. Open [ml/train_colab_kaggle.ipynb](./train_colab_kaggle.ipynb) in **Google Colab** (Runtime → Change runtime type → **L4 GPU** recommended on Pro, or **T4 GPU**) or **Kaggle Notebooks** (Accelerator → **GPU T4 x2** / **P100**).
2. Run all cells (`PRESET = 'deep'` or `'ultra'`, with `RESUME_CURRENT = True` to continue from the committed `src/engine/neuralWeights.ts`). The notebook automatically:
   - Installs Node.js 22 if the notebook image has an older Node version
   - Optionally runs Stage 1 Behavioral Cloning (or resumes directly from `src/engine/neuralWeights.ts`)
   - Runs **League Self-Play Masked PPO** on GPU against Casual, Tactical, and frozen past neural checkpoints
   - Verifies exact PyTorch ↔ TypeScript numerical parity (`< 1e-5`)
   - Runs `node --import ./tests/ts-loader.mjs ml/benchmark.mjs 60`
   - Downloads `neuralWeights.ts` (Colab) or writes `/kaggle/working/neuralWeights.ts` (Kaggle)
3. Replace [`src/engine/neuralWeights.ts`](../src/engine/neuralWeights.ts) in the repository and deploy normally — inference runs 100% client-side in pure TypeScript with zero backend GPU cost.

## Running Locally / CLI

```bash
# Head-to-head AI tournament benchmark across all 4 tiers
npm run benchmark-ai

# Re-train lightweight CPU bootstrap weights in pure Node.js
node --import ./tests/ts-loader.mjs ml/bootstrap_train.mjs

# Multi-core C++ OpenMP + 4-worker League Self-Play BC+PPO trainer (CPU)
npm run train-ai-cpu

# Full PyTorch GPU training (requires torch + numpy + Node.js >= 22.6)
python3 ml/train_ppo.py --preset deep --resume-ts src/engine/neuralWeights.ts --source colab_gpu --verify-parity
```
