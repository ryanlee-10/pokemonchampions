"""PyTorch GPU trainer (BC warm-start + League Self-Play Masked PPO) for Pokémon Champions.

Matches src/engine/neuralAi.ts layer-for-layer:
  Linear(318, 160) -> LayerNorm(160, eps=1e-5) -> Tanh
  -> Linear(160, 96) -> LayerNorm(96, eps=1e-5) -> Tanh
  -> Policy Linear(96, 20) & Value Tanh(Linear(96, 1))
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import random
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from pokemon_env import DEFAULT_REPO_ROOT, PokemonBattleEnv, SubprocBattleVecEnv


OBS_DIM = 318
HIDDEN1 = 160
HIDDEN2 = 96
ACTION_DIM = 20


class PokemonPolicyValueNet(nn.Module):
    def __init__(
        self,
        obs_dim: int = OBS_DIM,
        hidden1: int = HIDDEN1,
        hidden2: int = HIDDEN2,
        action_dim: int = ACTION_DIM,
    ) -> None:
        super().__init__()
        self.obs_dim = obs_dim
        self.hidden1 = hidden1
        self.hidden2 = hidden2
        self.action_dim = action_dim

        self.fc1 = nn.Linear(obs_dim, hidden1)
        self.ln1 = nn.LayerNorm(hidden1, eps=1e-5)
        self.fc2 = nn.Linear(hidden1, hidden2)
        self.ln2 = nn.LayerNorm(hidden2, eps=1e-5)
        self.policy = nn.Linear(hidden2, action_dim)
        self.value = nn.Linear(hidden2, 1)

        # Orthogonal init for stable PPO & BC convergence
        for mod in (self.fc1, self.fc2):
            nn.init.orthogonal_(mod.weight, gain=np.sqrt(2.0))
            nn.init.zeros_(mod.bias)
        nn.init.orthogonal_(self.policy.weight, gain=0.05)
        nn.init.zeros_(self.policy.bias)
        nn.init.orthogonal_(self.value.weight, gain=1.0)
        nn.init.zeros_(self.value.bias)

    def forward(self, obs: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        h1 = torch.tanh(self.ln1(self.fc1(obs)))
        h2 = torch.tanh(self.ln2(self.fc2(h1)))
        logits = self.policy(h2)
        val = torch.tanh(self.value(h2)).squeeze(-1)
        return logits, val


def _tensor_to_b64_f32(t: torch.Tensor) -> str:
    arr = np.asarray(t.detach().cpu().numpy(), dtype="<f4").reshape(-1)
    return base64.b64encode(arr.tobytes()).decode("ascii")


def _b64_f32_to_tensor(b64: str, shape: Tuple[int, ...]) -> torch.Tensor:
    raw = base64.b64decode(b64.encode("ascii"))
    arr = np.frombuffer(raw, dtype="<f4").copy().reshape(shape)
    return torch.from_numpy(arr)


def export_weights_dict(
    model: PokemonPolicyValueNet,
    source: str,
    trained_steps: int,
    trained_episodes: int,
    value_trust: float = 0.72,
) -> Dict[str, Any]:
    return {
        "version": 1,
        "obsDim": model.obs_dim,
        "hidden1": model.hidden1,
        "hidden2": model.hidden2,
        "actionDim": model.action_dim,
        "source": source,
        "trainedSteps": int(trained_steps),
        "trainedEpisodes": int(trained_episodes),
        "valueTrust": float(value_trust),
        "fc1W": _tensor_to_b64_f32(model.fc1.weight),
        "fc1B": _tensor_to_b64_f32(model.fc1.bias),
        "ln1W": _tensor_to_b64_f32(model.ln1.weight),
        "ln1B": _tensor_to_b64_f32(model.ln1.bias),
        "fc2W": _tensor_to_b64_f32(model.fc2.weight),
        "fc2B": _tensor_to_b64_f32(model.fc2.bias),
        "ln2W": _tensor_to_b64_f32(model.ln2.weight),
        "ln2B": _tensor_to_b64_f32(model.ln2.bias),
        "policyW": _tensor_to_b64_f32(model.policy.weight),
        "policyB": _tensor_to_b64_f32(model.policy.bias),
        "valueW": _tensor_to_b64_f32(model.value.weight),
        "valueB": _tensor_to_b64_f32(model.value.bias),
    }


def load_weights_dict(model: PokemonPolicyValueNet, weights: Dict[str, Any]) -> None:
    with torch.no_grad():
        model.fc1.weight.copy_(_b64_f32_to_tensor(weights["fc1W"], (model.hidden1, model.obs_dim)))
        model.fc1.bias.copy_(_b64_f32_to_tensor(weights["fc1B"], (model.hidden1,)))
        model.ln1.weight.copy_(_b64_f32_to_tensor(weights["ln1W"], (model.hidden1,)))
        model.ln1.bias.copy_(_b64_f32_to_tensor(weights["ln1B"], (model.hidden1,)))
        model.fc2.weight.copy_(_b64_f32_to_tensor(weights["fc2W"], (model.hidden2, model.hidden1)))
        model.fc2.bias.copy_(_b64_f32_to_tensor(weights["fc2B"], (model.hidden2,)))
        model.ln2.weight.copy_(_b64_f32_to_tensor(weights["ln2W"], (model.hidden2,)))
        model.ln2.bias.copy_(_b64_f32_to_tensor(weights["ln2B"], (model.hidden2,)))
        model.policy.weight.copy_(_b64_f32_to_tensor(weights["policyW"], (model.action_dim, model.hidden2)))
        model.policy.bias.copy_(_b64_f32_to_tensor(weights["policyB"], (model.action_dim,)))
        model.value.weight.copy_(_b64_f32_to_tensor(weights["valueW"], (1, model.hidden2)))
        model.value.bias.copy_(_b64_f32_to_tensor(weights["valueB"], (1,)))


def load_weights_from_ts(ts_path: Path) -> Dict[str, Any]:
    text = ts_path.read_text(encoding="utf-8")
    marker_idx = text.find("export const NEURAL_WEIGHTS")
    if marker_idx < 0:
        raise ValueError(f"Could not find 'export const NEURAL_WEIGHTS' in {ts_path}")
    eq_idx = text.find("=", marker_idx)
    start = text.find("{", eq_idx if eq_idx >= 0 else marker_idx)
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError(f"Could not locate JSON object in {ts_path}")
    return json.loads(text[start : end + 1])


def write_ts_weights(weights: Dict[str, Any], out_path: Path) -> None:
    ts_body = f"""export interface NeuralWeightsData {{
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
}}

export const NEURAL_WEIGHTS: NeuralWeightsData = {json.dumps(weights, indent=2)};
"""
    out_path.write_text(ts_body, encoding="utf-8")


def masked_categorical(logits: torch.Tensor, mask: torch.Tensor) -> torch.distributions.Categorical:
    masked_logits = logits.masked_fill(mask <= 0, -1e9)
    return torch.distributions.Categorical(logits=masked_logits)


def collect_bc_parallel(
    repo_root: Path,
    episodes: int,
    num_workers: int,
    format: str,
    team_mode: str,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, float]:
    per_worker = [episodes // num_workers] * num_workers
    for i in range(episodes % num_workers):
        per_worker[i] += 1
    per_worker = [c for c in per_worker if c > 0]

    def _run_worker(ep_count: int) -> Dict[str, Any]:
        env = PokemonBattleEnv(repo_root=repo_root, format=format, team_mode=team_mode)
        try:
            return env.collect_bc(episodes=ep_count, format=format, team_mode=team_mode, lookahead=True)
        finally:
            env.close()

    all_samples: List[Dict[str, Any]] = []
    wins = 0.0
    total_eps = 0
    with ThreadPoolExecutor(max_workers=len(per_worker)) as ex:
        for res in ex.map(_run_worker, per_worker):
            all_samples.extend(res["samples"])
            wins += res["winRate"] * res["episodes"]
            total_eps += res["episodes"]

    obs = np.asarray([s["obs"] for s in all_samples], dtype=np.float32)
    mask = np.asarray([s["mask"] for s in all_samples], dtype=np.float32)
    act = np.asarray([s["action"] for s in all_samples], dtype=np.int64)
    val = np.asarray([s["value"] for s in all_samples], dtype=np.float32)
    return obs, mask, act, val, wins / max(1, total_eps)


MOVE_OBS_OFFSET = 230
MOVE_OBS_STRIDE = 22
MOVE_PERMUTATIONS = (
    (0, 1, 2, 3),
    (1, 2, 3, 0),
    (2, 3, 0, 1),
    (3, 0, 1, 2),
)


def _augment_bc_move_slots(
    obs_np: np.ndarray,
    mask_np: np.ndarray,
    act_np: np.ndarray,
    val_np: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    obs_parts = [obs_np]
    mask_parts = [mask_np]
    act_parts = [act_np]
    val_parts = [val_np]

    move_sel = act_np < 16
    move_bases = (act_np[move_sel] // 4) * 4 if np.any(move_sel) else None
    move_old_slots = (act_np[move_sel] & 3) if np.any(move_sel) else None

    for perm in MOVE_PERMUTATIONS[1:]:
        o = obs_np.copy()
        m = mask_np.copy()
        for old_slot in range(4):
            new_slot = perm[old_slot]
            src_s = MOVE_OBS_OFFSET + old_slot * MOVE_OBS_STRIDE
            dst_s = MOVE_OBS_OFFSET + new_slot * MOVE_OBS_STRIDE
            o[:, dst_s : dst_s + MOVE_OBS_STRIDE] = obs_np[:, src_s : src_s + MOVE_OBS_STRIDE]
            for base in (0, 4, 8, 12):
                m[:, base + new_slot] = mask_np[:, base + old_slot]

        a = act_np.copy()
        if move_bases is not None and move_old_slots is not None:
            perm_arr = np.asarray(perm, dtype=np.int64)
            a[move_sel] = move_bases + perm_arr[move_old_slots]

        obs_parts.append(o)
        mask_parts.append(m)
        act_parts.append(a)
        val_parts.append(val_np)

    return (
        np.concatenate(obs_parts, axis=0),
        np.concatenate(mask_parts, axis=0),
        np.concatenate(act_parts, axis=0),
        np.concatenate(val_parts, axis=0),
    )


def run_bc_warmstart(
    model: PokemonPolicyValueNet,
    device: torch.device,
    repo_root: Path,
    episodes: int,
    epochs: int,
    batch_size: int,
    lr: float,
    num_workers: int,
    format: str,
    team_mode: str,
) -> Tuple[int, int, List[Dict[str, float]]]:
    print(f"[Stage 1: BC] Collecting {episodes} teacher battles across {num_workers} Node workers...")
    t0 = time.time()
    obs_np, mask_np, act_np, val_np, teacher_wr = collect_bc_parallel(
        repo_root=repo_root,
        episodes=episodes,
        num_workers=max(1, num_workers),
        format=format,
        team_mode=team_mode,
    )
    raw_count = len(obs_np)
    obs_np, mask_np, act_np, val_np = _augment_bc_move_slots(obs_np, mask_np, act_np, val_np)
    print(
        f"[Stage 1: BC] Collected {raw_count:,} steps (4x move-slot augmented -> {len(obs_np):,}) in {time.time() - t0:.1f}s "
        f"(teacher win rate vs smart/casual: {teacher_wr * 100:.1f}%)"
    )

    obs_t = torch.from_numpy(obs_np).to(device)
    mask_t = torch.from_numpy(mask_np).to(device)
    act_t = torch.from_numpy(act_np).to(device)
    val_t = torch.from_numpy(val_np).to(device)

    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    n = obs_t.shape[0]
    history: List[Dict[str, float]] = []

    model.train()
    for epoch in range(1, epochs + 1):
        perm = torch.randperm(n, device=device)
        total_pi_loss = 0.0
        total_v_loss = 0.0
        correct = 0
        batches = 0

        for start in range(0, n, batch_size):
            idx = perm[start : start + batch_size]
            logits, val = model(obs_t[idx])
            masked_logits = logits.masked_fill(mask_t[idx] <= 0, -1e9)
            pi_loss = F.cross_entropy(masked_logits, act_t[idx])
            v_loss = F.mse_loss(val, val_t[idx])
            loss = pi_loss + 0.5 * v_loss

            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()

            total_pi_loss += float(pi_loss.item())
            total_v_loss += float(v_loss.item())
            preds = masked_logits.argmax(dim=-1)
            correct += int((preds == act_t[idx]).sum().item())
            batches += 1

        acc = correct / max(1, n)
        avg_pi = total_pi_loss / max(1, batches)
        avg_v = total_v_loss / max(1, batches)
        history.append({"epoch": epoch, "pi_loss": avg_pi, "v_loss": avg_v, "acc": acc})
        if epoch == 1 or epoch % max(1, epochs // 5) == 0 or epoch == epochs:
            print(
                f"  BC Epoch {epoch:02d}/{epochs:02d} | pi_loss={avg_pi:.4f} | "
                f"v_loss={avg_v:.4f} | acc={acc * 100:.1f}%"
            )

    return n, episodes, history


def run_ppo_self_play(
    model: PokemonPolicyValueNet,
    device: torch.device,
    repo_root: Path,
    total_timesteps: int,
    num_envs: int,
    rollout_steps: int,
    ppo_epochs: int,
    minibatch_size: int,
    lr: float,
    format: str,
    team_mode: str,
    source_tag: str,
    checkpoint_dir: Path,
    initial_steps: int,
    initial_episodes: int,
) -> Tuple[int, int, List[Dict[str, float]]]:
    if total_timesteps <= 0:
        return initial_steps, initial_episodes, []

    print(
        f"[Stage 2: League PPO] Starting {total_timesteps:,} steps across {num_envs} parallel envs on {device}..."
    )
    opponent_pool = ["smart", "smart", "self_play", "casual"]
    vec_env = SubprocBattleVecEnv(
        num_envs=num_envs,
        repo_root=repo_root,
        format=format,
        opponent_types=opponent_pool,
        team_mode=team_mode,
    )

    snapshot_pool: List[Dict[str, Any]] = [
        export_weights_dict(model, source_tag, initial_steps, initial_episodes, value_trust=0.55)
    ]
    vec_env.set_weights_all(snapshot_pool[0])

    optimizer = torch.optim.Adam(model.parameters(), lr=lr, eps=1e-5)
    gamma = 0.99
    gae_lambda = 0.95
    clip_eps = 0.2

    obs_np, mask_np, _ = vec_env.reset_all(format=format, opponent_types=opponent_pool)
    global_steps = initial_steps
    episodes_done = initial_episodes
    recent_wins: List[float] = []
    recent_returns: List[float] = []
    env_returns = np.zeros(num_envs, dtype=np.float32)
    history: List[Dict[str, float]] = []
    best_win_rate = -1.0
    best_state: Optional[Dict[str, torch.Tensor]] = None

    num_updates = max(1, total_timesteps // (num_envs * rollout_steps))
    t_start = time.time()

    try:
        for update in range(1, num_updates + 1):
            frac = 1.0 - (update - 1) / max(1, num_updates)
            for pg in optimizer.param_groups:
                pg["lr"] = max(1e-5, lr * (0.25 + 0.75 * frac))
            ent_coef = 0.008 + 0.022 * frac

            obs_buf = np.zeros((rollout_steps, num_envs, OBS_DIM), dtype=np.float32)
            mask_buf = np.zeros((rollout_steps, num_envs, ACTION_DIM), dtype=np.float32)
            act_buf = np.zeros((rollout_steps, num_envs), dtype=np.int64)
            logp_buf = np.zeros((rollout_steps, num_envs), dtype=np.float32)
            rew_buf = np.zeros((rollout_steps, num_envs), dtype=np.float32)
            done_buf = np.zeros((rollout_steps, num_envs), dtype=np.float32)
            val_buf = np.zeros((rollout_steps, num_envs), dtype=np.float32)

            model.eval()
            for step in range(rollout_steps):
                obs_buf[step] = obs_np
                mask_buf[step] = mask_np

                with torch.no_grad():
                    obs_t = torch.from_numpy(obs_np).to(device)
                    mask_t = torch.from_numpy(mask_np).to(device)
                    logits, val = model(obs_t)
                    dist = masked_categorical(logits, mask_t)
                    action = dist.sample()
                    logp = dist.log_prob(action)

                act_np = action.cpu().numpy()
                act_buf[step] = act_np
                logp_buf[step] = logp.cpu().numpy()
                val_buf[step] = val.cpu().numpy()

                next_obs, next_mask, rewards, dones, infos = vec_env.step_async_sync(act_np)
                rew_buf[step] = rewards
                done_buf[step] = dones.astype(np.float32)
                env_returns += rewards
                global_steps += num_envs

                for idx, d in enumerate(dones):
                    if d:
                        episodes_done += 1
                        w = infos[idx].get("winner")
                        recent_wins.append(1.0 if w == "win" else 0.5 if w == "draw" else 0.0)
                        recent_returns.append(float(env_returns[idx]))
                        env_returns[idx] = 0.0
                        if len(recent_wins) > 200:
                            recent_wins.pop(0)
                            recent_returns.pop(0)

                obs_np, mask_np = next_obs, next_mask

            with torch.no_grad():
                _, next_val_t = model(torch.from_numpy(obs_np).to(device))
                next_val = next_val_t.cpu().numpy()

            adv_buf = np.zeros_like(rew_buf)
            last_gae = np.zeros(num_envs, dtype=np.float32)
            for t in reversed(range(rollout_steps)):
                nonterminal = 1.0 - done_buf[t]
                next_values = next_val if t == rollout_steps - 1 else val_buf[t + 1]
                delta = rew_buf[t] + gamma * next_values * nonterminal - val_buf[t]
                last_gae = delta + gamma * gae_lambda * nonterminal * last_gae
                adv_buf[t] = last_gae
            ret_buf = adv_buf + val_buf

            b_obs = torch.from_numpy(obs_buf.reshape(-1, OBS_DIM)).to(device)
            b_mask = torch.from_numpy(mask_buf.reshape(-1, ACTION_DIM)).to(device)
            b_act = torch.from_numpy(act_buf.reshape(-1)).to(device)
            b_logp = torch.from_numpy(logp_buf.reshape(-1)).to(device)
            b_adv = torch.from_numpy(adv_buf.reshape(-1)).to(device)
            b_ret = torch.from_numpy(ret_buf.reshape(-1)).to(device)
            b_adv = (b_adv - b_adv.mean()) / (b_adv.std() + 1e-8)

            batch_total = b_obs.shape[0]
            model.train()
            pi_losses = []
            v_losses = []
            entropies = []

            for _ in range(ppo_epochs):
                perm = torch.randperm(batch_total, device=device)
                kl_divs = []
                for start in range(0, batch_total, minibatch_size):
                    mb = perm[start : start + minibatch_size]
                    logits, new_val = model(b_obs[mb])
                    dist = masked_categorical(logits, b_mask[mb])
                    new_logp = dist.log_prob(b_act[mb])
                    entropy = dist.entropy().mean()

                    log_ratio = new_logp - b_logp[mb]
                    ratio = torch.exp(log_ratio)
                    with torch.no_grad():
                        approx_kl = ((ratio - 1.0) - log_ratio).mean().item()
                        kl_divs.append(float(approx_kl))

                    pg_loss1 = -b_adv[mb] * ratio
                    pg_loss2 = -b_adv[mb] * torch.clamp(ratio, 1.0 - clip_eps, 1.0 + clip_eps)
                    pg_loss = torch.max(pg_loss1, pg_loss2).mean()
                    v_loss = 0.5 * F.mse_loss(new_val, b_ret[mb])
                    loss = pg_loss + v_loss - ent_coef * entropy

                    optimizer.zero_grad()
                    loss.backward()
                    nn.utils.clip_grad_norm_(model.parameters(), 0.5)
                    optimizer.step()

                    pi_losses.append(float(pg_loss.item()))
                    v_losses.append(float(v_loss.item()))
                    entropies.append(float(entropy.item()))

                if kl_divs and float(np.mean(kl_divs)) > 0.025:
                    break

            win_rate = float(np.mean(recent_wins)) if recent_wins else 0.0
            mean_ret = float(np.mean(recent_returns)) if recent_returns else 0.0

            if len(recent_wins) >= 40 and win_rate >= best_win_rate:
                best_win_rate = win_rate
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}

            if update % 4 == 0 or update == num_updates:
                snap = export_weights_dict(model, source_tag, global_steps, episodes_done, value_trust=0.55)
                snapshot_pool.append(snap)
                if len(snapshot_pool) > 8:
                    snapshot_pool.pop(0)
                chosen_opp_weights = random.choice(snapshot_pool)
                vec_env.set_weights_all(chosen_opp_weights)
                torch.save(model.state_dict(), checkpoint_dir / "latest.pt")

            stat = {
                "update": update,
                "steps": global_steps,
                "episodes": episodes_done,
                "win_rate": win_rate,
                "mean_return": mean_ret,
                "pi_loss": float(np.mean(pi_losses)),
                "v_loss": float(np.mean(v_losses)),
                "entropy": float(np.mean(entropies)),
            }
            history.append(stat)

            if update == 1 or update % max(1, num_updates // 10) == 0 or update == num_updates:
                elapsed = max(1e-3, time.time() - t_start)
                sps = (global_steps - initial_steps) / elapsed
                print(
                    f"  Update {update:03d}/{num_updates:03d} | steps={global_steps:,} | "
                    f"eps={episodes_done} | win_rate={win_rate * 100:.1f}% | "
                    f"ret={mean_ret:+.3f} | v_loss={stat['v_loss']:.4f} | {sps:.0f} steps/s"
                )
    finally:
        vec_env.close()

    if best_state is not None:
        model.load_state_dict(best_state)
        model.to(device)
        print(f"[Stage 2: League PPO] Restored best checkpoint (win_rate={best_win_rate * 100:.1f}%)")

    return global_steps, episodes_done, history


def verify_ts_parity(model: PokemonPolicyValueNet, weights: Dict[str, Any], repo_root: Path) -> None:
    model_cpu = PokemonPolicyValueNet()
    model_cpu.load_state_dict(model.state_dict())
    model_cpu.eval()

    env = PokemonBattleEnv(repo_root=repo_root)
    try:
        obs0, _, _ = env.reset(format="Doubles")
        samples = [obs0, np.random.randn(OBS_DIM).astype(np.float32)]
        max_diff = 0.0
        for s in samples:
            with torch.no_grad():
                pt_logits, pt_val = model_cpu(torch.from_numpy(s).unsqueeze(0))
                pt_logits_np = pt_logits.squeeze(0).numpy()
                pt_val_f = float(pt_val.item())
            ts_logits, ts_val = env.eval_forward(s.tolist(), weights=weights)
            diff_logits = float(np.max(np.abs(pt_logits_np - np.asarray(ts_logits, dtype=np.float32))))
            diff_val = abs(pt_val_f - ts_val)
            max_diff = max(max_diff, diff_logits, diff_val)

        print(f"[Parity Check] Max |PyTorch - TypeScript| = {max_diff:.2e}")
        if max_diff >= 1e-5:
            raise RuntimeError(f"PyTorch <-> TypeScript parity check failed: max_diff={max_diff}")
    finally:
        env.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Pokémon Champions AI on GPU (BC + Self-Play PPO)")
    parser.add_argument("--repo-root", type=str, default=str(DEFAULT_REPO_ROOT))
    parser.add_argument("--preset", choices=["quick", "standard", "deep", "ultra"], default="standard")
    parser.add_argument("--bc-episodes", type=int, default=None)
    parser.add_argument("--bc-epochs", type=int, default=None)
    parser.add_argument("--total-timesteps", type=int, default=None)
    parser.add_argument("--num-envs", type=int, default=None)
    parser.add_argument("--rollout-steps", type=int, default=128)
    parser.add_argument("--ppo-epochs", type=int, default=4)
    parser.add_argument("--minibatch-size", type=int, default=256)
    parser.add_argument("--bc-lr", type=float, default=1.5e-3)
    parser.add_argument("--ppo-lr", type=float, default=None)
    parser.add_argument("--format", choices=["mixed", "Singles", "Doubles"], default="mixed")
    parser.add_argument("--team-mode", choices=["mixed", "archetype", "random"], default="mixed")
    parser.add_argument(
        "--source",
        choices=["colab_gpu", "kaggle_gpu", "self_play", "bootstrap"],
        default="colab_gpu",
    )
    parser.add_argument("--resume-ts", type=str, default=None, help="Resume from an existing src/engine/neuralWeights.ts file")
    parser.add_argument("--resume-json", type=str, default=None)
    parser.add_argument("--verify-parity", action="store_true")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    presets = {
        "quick": {"bc_episodes": 120, "bc_epochs": 10, "total_timesteps": 24_576},
        "standard": {"bc_episodes": 400, "bc_epochs": 16, "total_timesteps": 98_304},
        "deep": {"bc_episodes": 1000, "bc_epochs": 22, "total_timesteps": 262_144},
        "ultra": {"bc_episodes": 1500, "bc_epochs": 24, "total_timesteps": 524_288},
    }
    cfg = presets[args.preset]
    is_resuming = bool(args.resume_ts or args.resume_json)
    bc_episodes = (
        args.bc_episodes
        if args.bc_episodes is not None
        else (0 if is_resuming else cfg["bc_episodes"])
    )
    bc_epochs = args.bc_epochs if args.bc_epochs is not None else cfg["bc_epochs"]
    total_timesteps = args.total_timesteps if args.total_timesteps is not None else cfg["total_timesteps"]
    ppo_lr = args.ppo_lr if args.ppo_lr is not None else (1.5e-4 if is_resuming else 3e-4)
    num_envs = args.num_envs if args.num_envs is not None else min(8, max(2, os.cpu_count() or 4))

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)

    repo_root = Path(args.repo_root).resolve()
    checkpoint_dir = repo_root / "ml" / "checkpoints"
    checkpoint_dir.mkdir(parents=True, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device} | Preset: {args.preset} | Num envs: {num_envs} | PPO LR: {ppo_lr}")

    steps = 0
    episodes = 0
    model = PokemonPolicyValueNet().to(device)
    if args.resume_ts:
        w = load_weights_from_ts(Path(args.resume_ts))
        load_weights_dict(model, w)
        model.to(device)
        steps = int(w.get("trainedSteps", 0))
        episodes = int(w.get("trainedEpisodes", 0))
        print(
            f"Resumed weights from {args.resume_ts} "
            f"(source={w.get('source', 'unknown')}, episodes={episodes:,}, steps={steps:,})"
        )
    elif args.resume_json:
        w = json.loads(Path(args.resume_json).read_text(encoding="utf-8"))
        load_weights_dict(model, w)
        model.to(device)
        steps = int(w.get("trainedSteps", 0))
        episodes = int(w.get("trainedEpisodes", 0))
        print(
            f"Resumed weights from {args.resume_json} "
            f"(source={w.get('source', 'unknown')}, episodes={episodes:,}, steps={steps:,})"
        )

    bc_history: List[Dict[str, float]] = []
    if bc_episodes > 0 and bc_epochs > 0:
        bc_steps, bc_eps, bc_history = run_bc_warmstart(
            model=model,
            device=device,
            repo_root=repo_root,
            episodes=bc_episodes,
            epochs=bc_epochs,
            batch_size=256,
            lr=args.bc_lr,
            num_workers=num_envs,
            format=args.format,
            team_mode=args.team_mode,
        )
        steps += bc_steps
        episodes += bc_eps

    steps, episodes, ppo_history = run_ppo_self_play(
        model=model,
        device=device,
        repo_root=repo_root,
        total_timesteps=total_timesteps,
        num_envs=num_envs,
        rollout_steps=args.rollout_steps,
        ppo_epochs=args.ppo_epochs,
        minibatch_size=args.minibatch_size,
        lr=ppo_lr,
        format=args.format,
        team_mode=args.team_mode,
        source_tag=args.source,
        checkpoint_dir=checkpoint_dir,
        initial_steps=steps,
        initial_episodes=episodes,
    )

    value_trust = 0.55 if total_timesteps > 0 else 0.45
    weights = export_weights_dict(
        model=model,
        source=args.source,
        trained_steps=steps,
        trained_episodes=episodes,
        value_trust=value_trust,
    )

    ts_out = repo_root / "src" / "engine" / "neuralWeights.ts"
    json_out = checkpoint_dir / "neuralWeights.json"
    pt_out = checkpoint_dir / "latest.pt"
    hist_out = checkpoint_dir / "training_history.json"

    write_ts_weights(weights, ts_out)
    json_out.write_text(json.dumps(weights, indent=2), encoding="utf-8")
    torch.save(model.state_dict(), pt_out)
    hist_out.write_text(json.dumps({"bc": bc_history, "ppo": ppo_history}, indent=2), encoding="utf-8")
    print(f"Saved weights to:\n  - {ts_out}\n  - {json_out}\n  - {pt_out}")

    if args.verify_parity:
        verify_ts_parity(model=model, weights=weights, repo_root=repo_root)


if __name__ == "__main__":
    main()
