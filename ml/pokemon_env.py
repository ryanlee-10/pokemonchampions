"""Python bridge & vectorized environment for headless Pokémon Champions RL."""

from __future__ import annotations

import atexit
import json
import os
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

try:
    import numpy as np  # type: ignore

    HAS_NUMPY = True
except ImportError:
    np = None  # type: ignore
    HAS_NUMPY = False


DEFAULT_REPO_ROOT = Path(__file__).resolve().parent.parent


class PokemonBattleEnv:
    """Single-process JSON-lines bridge to ml/battle_env_server.mjs."""

    def __init__(
        self,
        repo_root: Optional[os.PathLike[str] | str] = None,
        node_bin: str = "node",
        format: str = "mixed",
        opponent_type: str = "smart",
        team_mode: str = "mixed",
    ) -> None:
        self.repo_root = Path(repo_root) if repo_root else DEFAULT_REPO_ROOT
        self.node_bin = node_bin
        self.default_format = format
        self.default_opponent_type = opponent_type
        self.default_team_mode = team_mode
        self._closed = False

        cmd = [
            self.node_bin,
            "--import",
            "./tests/ts-loader.mjs",
            "./ml/battle_env_server.mjs",
            "--server",
        ]
        self._proc = subprocess.Popen(
            cmd,
            cwd=str(self.repo_root),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        atexit.register(self.close)

        meta = self.info()
        self.obs_dim: int = int(meta["obsDim"])
        self.action_dim: int = int(meta["actionDim"])

    def _rpc(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if self._closed or self._proc.poll() is not None:
            stderr_tail = ""
            if self._proc.stderr is not None:
                try:
                    stderr_tail = self._proc.stderr.read()
                except Exception:
                    pass
            raise RuntimeError(f"battle_env_server process is not running. stderr={stderr_tail}")

        assert self._proc.stdin is not None
        assert self._proc.stdout is not None
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

        line = self._proc.stdout.readline()
        if not line:
            stderr_tail = ""
            if self._proc.stderr is not None:
                try:
                    stderr_tail = self._proc.stderr.read()
                except Exception:
                    pass
            raise RuntimeError(f"EOF from battle_env_server. stderr={stderr_tail}")

        resp = json.loads(line)
        if not resp.get("ok", False):
            raise RuntimeError(f"battle_env_server error: {resp.get('error')}")
        return resp

    def info(self) -> Dict[str, Any]:
        return self._rpc({"cmd": "info"})

    def reset(
        self,
        format: Optional[str] = None,
        opponent_type: Optional[str] = None,
        team_mode: Optional[str] = None,
        agent_is_host: Optional[bool] = None,
    ) -> Tuple[Any, Any, Dict[str, Any]]:
        req: Dict[str, Any] = {
            "cmd": "reset",
            "format": format if format is not None else self.default_format,
            "opponentType": opponent_type if opponent_type is not None else self.default_opponent_type,
            "teamMode": team_mode if team_mode is not None else self.default_team_mode,
        }
        if agent_is_host is not None:
            req["agentIsHost"] = bool(agent_is_host)
        resp = self._rpc(req)
        obs = np.asarray(resp["obs"], dtype=np.float32) if HAS_NUMPY else resp["obs"]
        mask = np.asarray(resp["mask"], dtype=np.float32) if HAS_NUMPY else resp["mask"]
        return obs, mask, resp.get("info", {})

    def step(self, action: int) -> Tuple[Any, Any, float, bool, Dict[str, Any]]:
        resp = self._rpc({"cmd": "step", "action": int(action)})
        obs = np.asarray(resp["obs"], dtype=np.float32) if HAS_NUMPY else resp["obs"]
        mask = np.asarray(resp["mask"], dtype=np.float32) if HAS_NUMPY else resp["mask"]
        reward = float(resp["reward"])
        done = bool(resp["done"])
        return obs, mask, reward, done, resp.get("info", {})

    def collect_bc(
        self,
        episodes: int = 100,
        format: str = "mixed",
        team_mode: str = "mixed",
        lookahead: bool = True,
    ) -> Dict[str, Any]:
        return self._rpc(
            {
                "cmd": "collect_bc",
                "episodes": int(episodes),
                "format": format,
                "teamMode": team_mode,
                "lookahead": bool(lookahead),
            }
        )

    def set_weights(self, weights: Dict[str, Any], set_active: bool = False) -> None:
        self._rpc({"cmd": "set_weights", "weights": weights, "setActive": bool(set_active)})

    def eval_forward(
        self, obs: Sequence[float], weights: Optional[Dict[str, Any]] = None
    ) -> Tuple[List[float], float]:
        req: Dict[str, Any] = {"cmd": "eval_forward", "obs": [float(x) for x in obs]}
        if weights is not None:
            req["weights"] = weights
        resp = self._rpc(req)
        return resp["logits"], float(resp["value"])

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if self._proc.stdin:
                self._proc.stdin.close()
        except Exception:
            pass
        if self._proc.poll() is None:
            self._proc.terminate()
            try:
                self._proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                self._proc.kill()


class SubprocBattleVecEnv:
    """Vectorized pool of parallel PokemonBattleEnv Node workers with auto-reset."""

    def __init__(
        self,
        num_envs: int = 4,
        repo_root: Optional[os.PathLike[str] | str] = None,
        node_bin: str = "node",
        format: str = "mixed",
        opponent_types: Optional[Sequence[str]] = None,
        team_mode: str = "mixed",
    ) -> None:
        if not HAS_NUMPY:
            raise ImportError("numpy is required for SubprocBattleVecEnv")

        self.num_envs = int(num_envs)
        pool = list(opponent_types) if opponent_types else ["smart"]
        self.envs: List[PokemonBattleEnv] = [
            PokemonBattleEnv(
                repo_root=repo_root,
                node_bin=node_bin,
                format=format,
                opponent_type=pool[i % len(pool)],
                team_mode=team_mode,
            )
            for i in range(self.num_envs)
        ]
        self.obs_dim = self.envs[0].obs_dim
        self.action_dim = self.envs[0].action_dim

    def reset_all(
        self,
        format: Optional[str] = None,
        opponent_types: Optional[Sequence[str]] = None,
    ) -> Tuple[Any, Any, List[Dict[str, Any]]]:
        obs_list = []
        mask_list = []
        infos = []
        for idx, env in enumerate(self.envs):
            opp = opponent_types[idx % len(opponent_types)] if opponent_types else None
            o, m, info = env.reset(format=format, opponent_type=opp)
            obs_list.append(o)
            mask_list.append(m)
            infos.append(info)
        return np.stack(obs_list), np.stack(mask_list), infos

    def set_opponent_pool(self, opponent_types: Sequence[str]) -> None:
        for idx, env in enumerate(self.envs):
            env.default_opponent_type = opponent_types[idx % len(opponent_types)]

    def set_weights_all(self, weights: Dict[str, Any]) -> None:
        for env in self.envs:
            env.set_weights(weights)

    def step_async_sync(
        self, actions: Sequence[int]
    ) -> Tuple[Any, Any, Any, Any, List[Dict[str, Any]]]:
        """Sends all step commands across workers before reading responses for parallel execution."""
        for env, act in zip(self.envs, actions):
            assert env._proc.stdin is not None
            env._proc.stdin.write(json.dumps({"cmd": "step", "action": int(act)}) + "\n")
            env._proc.stdin.flush()

        obs_list = []
        mask_list = []
        rewards = np.zeros(self.num_envs, dtype=np.float32)
        dones = np.zeros(self.num_envs, dtype=bool)
        infos: List[Dict[str, Any]] = []

        for idx, env in enumerate(self.envs):
            assert env._proc.stdout is not None
            line = env._proc.stdout.readline()
            if not line:
                raise RuntimeError(f"Worker {idx} closed unexpectedly")
            resp = json.loads(line)
            if not resp.get("ok", False):
                raise RuntimeError(f"Worker {idx} error: {resp.get('error')}")

            done = bool(resp["done"])
            rewards[idx] = float(resp["reward"])
            dones[idx] = done
            info = resp.get("info", {})

            if done:
                info["terminal_obs"] = np.asarray(resp["obs"], dtype=np.float32)
                next_obs, next_mask, _ = env.reset()
                obs_list.append(next_obs)
                mask_list.append(next_mask)
            else:
                obs_list.append(np.asarray(resp["obs"], dtype=np.float32))
                mask_list.append(np.asarray(resp["mask"], dtype=np.float32))
            infos.append(info)

        return np.stack(obs_list), np.stack(mask_list), rewards, dones, infos

    def close(self) -> None:
        for env in self.envs:
            env.close()
