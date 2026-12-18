import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import {
  ACTION_SPACE_SIZE,
  OBS_DIM,
  encodeBattleObservation,
  getLegalSlotActions,
} from '../src/engine/battleEncoder';
import {
  createNeuralModel,
  maskedSoftmax,
  resetActiveNeuralModel,
} from '../src/engine/neuralAi';
import { NEURAL_WEIGHTS } from '../src/engine/neuralWeights';
import {
  buildRandomRegMCTeam,
  chooseCpuReplacement,
  chooseCpuTurnActions,
} from '../src/engine/cpuAi';
import { HELD_ITEMS } from '../src/data/items';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { MOVES_DATABASE } from '../src/data/moves';
import { makeActiveMon } from './helpers';

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
  resetActiveNeuralModel();
});

describe('neuralAi — Zero-Peeking Fairness, Legality & Inference', () => {
  it('enforces strict zero-peeking on unrevealed opponent bench Pokémon across encoder, Master, and Champion', () => {
    const cpuLead0 = makeActiveMon({
      instanceId: 'cpu_0',
      speciesId: 'incineroar',
      item: 'sitrus_berry',
      ability: 'Intimidate',
      moves: ['fake_out', 'flare_blitz', 'knock_off', 'parting_shot'],
    });
    const cpuLead1 = makeActiveMon({
      instanceId: 'cpu_1',
      speciesId: 'garchomp',
      item: 'garchompite_z',
      ability: 'Rough Skin',
      moves: ['draco_meteor', 'earth_power', 'flamethrower', 'protect'],
    });
    const cpuBench0 = makeActiveMon({
      instanceId: 'cpu_2',
      speciesId: 'rillaboom',
      item: 'miracle_seed',
      ability: 'Grassy Surge',
      moves: ['fake_out', 'grassy_glide', 'wood_hammer', 'protect'],
    });
    const cpuBench1 = makeActiveMon({
      instanceId: 'cpu_3',
      speciesId: 'gholdengo',
      item: 'leftovers',
      ability: 'Good as Gold',
      moves: ['make_it_rain', 'shadow_ball', 'nasty_plot', 'protect'],
    });

    const foeLead0 = makeActiveMon({
      instanceId: 'p1_0',
      speciesId: 'pelipper',
      item: 'focus_sash',
      ability: 'Drizzle',
      moves: ['weather_ball', 'hurricane', 'tailwind', 'protect'],
    });
    const foeLead1 = makeActiveMon({
      instanceId: 'p1_1',
      speciesId: 'archaludon',
      item: 'leftovers',
      ability: 'Stamina',
      moves: ['electro_shot', 'flash_cannon', 'draco_meteor', 'protect'],
    });

    const benchA1 = makeActiveMon({
      instanceId: 'p1_2',
      speciesId: 'amoonguss',
      item: 'rocky_helmet',
      ability: 'Regenerator',
      moves: ['spore', 'rage_powder', 'sludge_bomb', 'protect'],
    });
    const benchA2 = makeActiveMon({
      instanceId: 'p1_3',
      speciesId: 'kingambit',
      item: 'black_glasses',
      ability: 'Defiant',
      moves: ['kowtow_cleave', 'sucker_punch', 'iron_head', 'protect'],
    });

    // Completely different unrevealed bench Pokémon (different species, moves, items, HP=1)
    const benchB1 = makeActiveMon({
      instanceId: 'p1_2_alt',
      speciesId: 'garchomp',
      item: 'garchompite',
      ability: 'Rough Skin',
      currentHp: 1,
      moves: ['earthquake', 'dragon_claw', 'rock_slide', 'protect'],
    });
    const benchB2 = makeActiveMon({
      instanceId: 'p1_3_alt',
      speciesId: POKEMON_ROSTER.some((s) => s.id === 'flutter_mane') ? 'flutter_mane' : 'sneasler',
      item: 'life_orb',
      currentHp: 5,
      moves: ['close_combat', 'dire_claw', 'fake_out', 'protect'],
    });

    const cpuTeam = [cpuLead0, cpuLead1, cpuBench0, cpuBench1];
    const teamA = [foeLead0, foeLead1, benchA1, benchA2];
    const teamB = [foeLead0, foeLead1, benchB1, benchB2];
    const field = { weather: 'Rain' as const, weatherTurns: 5, terrain: 'None' as const, terrainTurns: 0 };

    const obsA = encodeBattleObservation({
      myTeam: cpuTeam,
      myActiveIndices: [0, 1],
      oppTeam: teamA,
      oppActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      actorAlivePos: 0,
      isMySideHost: false,
    });
    const obsB = encodeBattleObservation({
      myTeam: cpuTeam,
      myActiveIndices: [0, 1],
      oppTeam: teamB,
      oppActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      actorAlivePos: 0,
      isMySideHost: false,
    });

    assert.equal(obsA.length, OBS_DIM);
    assert.deepEqual(Array.from(obsA), Array.from(obsB), 'Encoder must ignore hidden opponent bench details');

    const masterA = chooseCpuTurnActions({
      cpuTeam,
      cpuActiveIndices: [0, 1],
      playerTeam: teamA,
      playerActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      difficulty: 'master',
      deterministic: true,
    });
    const masterB = chooseCpuTurnActions({
      cpuTeam,
      cpuActiveIndices: [0, 1],
      playerTeam: teamB,
      playerActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      difficulty: 'master',
      deterministic: true,
    });
    assert.deepEqual(masterA, masterB, 'Master AI actions must not depend on hidden opponent bench');

    const champA = chooseCpuTurnActions({
      cpuTeam,
      cpuActiveIndices: [0, 1],
      playerTeam: teamA,
      playerActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      difficulty: 'champion',
    });
    const champB = chooseCpuTurnActions({
      cpuTeam,
      cpuActiveIndices: [0, 1],
      playerTeam: teamB,
      playerActiveIndices: [0, 1],
      fieldConditions: field,
      format: 'Doubles',
      difficulty: 'champion',
    });
    assert.deepEqual(champA, champB, 'Champion search must not peek at hidden opponent bench');

    const repA = chooseCpuReplacement({
      cpuTeam: [ { ...cpuLead0, currentHp: 0, isFainted: true }, cpuLead1, cpuBench0, cpuBench1 ],
      cpuActiveIndices: [0, 1],
      playerTeam: teamA,
      playerActiveIndices: [0, 1],
      difficulty: 'champion',
      fieldConditions: field,
      format: 'Doubles',
    });
    const repB = chooseCpuReplacement({
      cpuTeam: [ { ...cpuLead0, currentHp: 0, isFainted: true }, cpuLead1, cpuBench0, cpuBench1 ],
      cpuActiveIndices: [0, 1],
      playerTeam: teamB,
      playerActiveIndices: [0, 1],
      difficulty: 'champion',
      fieldConditions: field,
      format: 'Doubles',
    });
    assert.equal(repA, repB, 'Neural replacement must ignore hidden opponent bench');
  });

  it('respects Choice lock, Taunt, 1-Mega-per-team, and non-colliding Doubles switches', () => {
    const choiceMon = {
      ...makeActiveMon({
        instanceId: 'cpu_choice',
        speciesId: 'garchomp',
        item: 'choice_scarf',
        moves: ['earthquake', 'dragon_claw', 'protect', 'swords_dance'],
      }),
      lockedMoveId: 'dragon_claw',
    };
    const tauntedSupport = {
      ...makeActiveMon({
        instanceId: 'cpu_taunt',
        speciesId: 'amoonguss',
        moves: ['spore', 'rage_powder', 'sludge_bomb', 'protect'],
      }),
      tauntTurns: 2,
    };
    const foe = makeActiveMon({ instanceId: 'p1_foe', speciesId: 'incineroar', moves: ['flare_blitz'] });

    for (const diff of ['master', 'champion'] as const) {
      const choiceActs = chooseCpuTurnActions({
        cpuTeam: [choiceMon],
        cpuActiveIndices: [0],
        playerTeam: [foe],
        playerActiveIndices: [0],
        fieldConditions: {},
        format: 'Singles',
        difficulty: diff,
        deterministic: true,
      });
      assert.equal(choiceActs[0].type, 'MOVE');
      assert.equal(choiceActs[0].moveId, 'dragon_claw', `${diff} must obey Choice lock`);

      const tauntActs = chooseCpuTurnActions({
        cpuTeam: [tauntedSupport],
        cpuActiveIndices: [0],
        playerTeam: [foe],
        playerActiveIndices: [0],
        fieldConditions: {},
        format: 'Singles',
        difficulty: diff,
        deterministic: true,
      });
      assert.equal(tauntActs[0].type, 'MOVE');
      assert.equal(tauntActs[0].moveId, 'sludge_bomb', `${diff} must not pick Status moves under Taunt`);
    }

    // 1-Mega-per-team & non-colliding Doubles switch masks
    const megaA = makeActiveMon({
      instanceId: 'cpu_ma',
      speciesId: 'garchomp',
      item: 'garchompite_z',
      moves: ['draco_meteor', 'earth_power', 'protect', 'flamethrower'],
    });
    const megaB = makeActiveMon({
      instanceId: 'cpu_mb',
      speciesId: 'lucario',
      item: 'lucarionite_z',
      moves: ['aura_sphere', 'flash_cannon', 'vacuum_wave', 'protect'],
    });
    const bench0 = makeActiveMon({ instanceId: 'cpu_b0', speciesId: 'incineroar', moves: ['fake_out'] });
    const bench1 = makeActiveMon({ instanceId: 'cpu_b1', speciesId: 'rillaboom', moves: ['fake_out'] });

    const foe0 = makeActiveMon({ instanceId: 'p1_0', speciesId: 'pelipper', moves: ['hurricane'] });
    const foe1 = makeActiveMon({ instanceId: 'p1_1', speciesId: 'archaludon', moves: ['flash_cannon'] });

    for (const diff of ['master', 'champion'] as const) {
      const acts = chooseCpuTurnActions({
        cpuTeam: [megaA, megaB, bench0, bench1],
        cpuActiveIndices: [0, 1],
        playerTeam: [foe0, foe1],
        playerActiveIndices: [0, 1],
        fieldConditions: {},
        format: 'Doubles',
        difficulty: diff,
        deterministic: true,
      });
      assert.equal(acts.length, 2);
      const megaCount = acts.filter((a) => a.megaEvolve).length;
      assert.ok(megaCount <= 1, `${diff} must not queue 2 Mega Evolutions in one turn`);
      if (acts[0].type === 'SWITCH' && acts[1].type === 'SWITCH') {
        assert.notEqual(
          acts[0].switchToTeamIndex,
          acts[1].switchToTeamIndex,
          `${diff} Doubles slots must never switch into the same bench Pokémon`
        );
      }
    }

    // Legal slot mask blocks duplicate switch and double Mega when slot0Context reserves them
    const legal1 = getLegalSlotActions({
      myTeam: [megaA, megaB, bench0, bench1],
      myActiveIndices: [0, 1],
      oppTeam: [foe0, foe1],
      oppActiveIndices: [0, 1],
      fieldConditions: {},
      format: 'Doubles',
      actorAlivePos: 1,
      playerId: 'cpu',
      slot0Context: {
        queuedProtect: false,
        queuedRedirect: false,
        queuedSpeedControl: false,
        queuedMega: true,
        reservedSwitchTeamIdx: 2,
      },
    });
    for (let i = 8; i < 16; i++) {
      assert.equal(legal1.mask[i], 0, 'Slot 1 must mask out Mega actions when slot 0 queued Mega');
    }
    assert.equal(legal1.mask[16], 0, 'Slot 1 must mask out bench0 (team index 2) reserved by slot 0');
    assert.equal(legal1.mask[17], 1, 'Slot 1 must still allow switching to bench1 (team index 3)');
  });

  it('decodes NEURAL_WEIGHTS, runs finite inference, and restores Math.random after Champion search', () => {
    const model = createNeuralModel(NEURAL_WEIGHTS);
    assert.equal(model.weights.obsDim, OBS_DIM);
    assert.equal(model.weights.actionDim, ACTION_SPACE_SIZE);
    assert.ok(NEURAL_WEIGHTS.trainedEpisodes > 0, 'Bootstrap weights should report trainedEpisodes > 0');

    const mon = makeActiveMon({ instanceId: 'c0', speciesId: 'garchomp', moves: ['earthquake', 'dragon_claw'] });
    const foe = makeActiveMon({ instanceId: 'p0', speciesId: 'incineroar', moves: ['flare_blitz'] });

    const obs = encodeBattleObservation({
      myTeam: [mon],
      myActiveIndices: [0],
      oppTeam: [foe],
      oppActiveIndices: [0],
      fieldConditions: {},
      format: 'Singles',
      actorAlivePos: 0,
      isMySideHost: false,
    });
    const legal = getLegalSlotActions({
      myTeam: [mon],
      myActiveIndices: [0],
      oppTeam: [foe],
      oppActiveIndices: [0],
      fieldConditions: {},
      format: 'Singles',
      actorAlivePos: 0,
      playerId: 'cpu',
    });

    const out = model.forward(obs);
    assert.equal(out.logits.length, ACTION_SPACE_SIZE);
    assert.ok(Number.isFinite(out.value) && out.value >= -1 && out.value <= 1);
    for (let i = 0; i < out.logits.length; i++) {
      assert.ok(Number.isFinite(out.logits[i]));
    }

    const probs = maskedSoftmax(out.logits, legal.mask, 1.0);
    let sum = 0;
    for (let i = 0; i < probs.length; i++) {
      sum += probs[i];
      if (legal.mask[i] === 0) assert.equal(probs[i], 0);
    }
    assert.ok(Math.abs(sum - 1.0) < 1e-5, `Masked probabilities must sum to 1.0 (got ${sum})`);

    const sentinelRandom = () => 0.42;
    Math.random = sentinelRandom;
    chooseCpuTurnActions({
      cpuTeam: [mon],
      cpuActiveIndices: [0],
      playerTeam: [foe],
      playerActiveIndices: [0],
      fieldConditions: {},
      format: 'Singles',
      difficulty: 'champion',
    });
    assert.equal(Math.random, sentinelRandom, 'Champion search must restore Math.random');
  });

  it('generates legal diverse Reg M-C teams via buildRandomRegMCTeam', () => {
    const lockedIds = new Set(HELD_ITEMS.filter((i) => i.lockedInRegMC).map((i) => i.id));
    let s = 99;
    const rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let k = 0; k < 5; k++) {
      const team = buildRandomRegMCTeam(rng);
      assert.equal(team.length, 6);
      const speciesSeen = new Set<string>();
      const itemsSeen = new Set<string>();
      for (const mon of team) {
        assert.ok(!speciesSeen.has(mon.speciesId), 'Species Clause violated');
        speciesSeen.add(mon.speciesId);

        assert.ok(!lockedIds.has(mon.item), `Locked Reg M-C item picked: ${mon.item}`);
        if (mon.item !== 'none') {
          assert.ok(!itemsSeen.has(mon.item), 'Item Clause violated');
          itemsSeen.add(mon.item);
        }

        const totalSp = Object.values(mon.evs).reduce((a, b) => a + b, 0);
        assert.ok(totalSp <= 66, `SP total ${totalSp} > 66`);
        for (const v of Object.values(mon.evs)) {
          assert.ok(v >= 0 && v <= 32, `Stat SP ${v} out of range 0..32`);
        }

        const spec = POKEMON_ROSTER.find((sp) => sp.id === mon.speciesId);
        assert.ok(spec);
        assert.ok(mon.moves.length >= 1 && mon.moves.length <= 4);
        assert.equal(new Set(mon.moves).size, mon.moves.length);
        for (const mId of mon.moves) {
          assert.ok(MOVES_DATABASE[mId] && spec.learnset.includes(mId));
        }
      }
    }
  });

  it('runs headless Node JSON-lines bridge (ml/battle_env_server.mjs) for Singles, Doubles & BC', async () => {
    const child = spawn(
      process.execPath,
      ['--import', './tests/ts-loader.mjs', './ml/battle_env_server.mjs', '--server'],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    const rl = readline.createInterface({ input: child.stdout });
    const lines: string[] = [];
    const waiters: ((line: string) => void)[] = [];
    rl.on('line', (l) => {
      const w = waiters.shift();
      if (w) w(l);
      else lines.push(l);
    });

    const rpc = async (payload: unknown) => {
      child.stdin.write(JSON.stringify(payload) + '\n');
      const raw =
        lines.length > 0
          ? lines.shift()!
          : await new Promise<string>((resolve) => waiters.push(resolve));
      const parsed = JSON.parse(raw);
      assert.equal(parsed.ok, true, `RPC error: ${parsed.error}`);
      return parsed;
    };

    try {
      const info = await rpc({ cmd: 'info' });
      assert.equal(info.obsDim, OBS_DIM);
      assert.equal(info.actionDim, ACTION_SPACE_SIZE);

      // Singles multi-turn rollout
      let stepOut = await rpc({ cmd: 'reset', format: 'Singles', opponentType: 'casual' });
      assert.equal(stepOut.obs.length, OBS_DIM);
      assert.equal(stepOut.mask.length, ACTION_SPACE_SIZE);
      for (let t = 0; t < 15 && !stepOut.done; t++) {
        const legalIdx = (stepOut.mask as number[]).findIndex((v) => v > 0);
        assert.ok(legalIdx >= 0);
        stepOut = await rpc({ cmd: 'step', action: legalIdx });
        assert.equal(stepOut.obs.length, OBS_DIM);
        assert.ok(Number.isFinite(stepOut.reward));
      }

      // Doubles sequential 2-slot step check
      const dblReset = await rpc({ cmd: 'reset', format: 'Doubles', opponentType: 'smart' });
      const idx0 = (dblReset.mask as number[]).findIndex((v) => v > 0);
      const afterSlot0 = await rpc({ cmd: 'step', action: idx0 });
      assert.equal(afterSlot0.done, false);
      assert.equal(afterSlot0.info.slotPending, true);
      assert.equal(afterSlot0.info.pendingSlot, 1);

      const idx1 = (afterSlot0.mask as number[]).findIndex((v) => v > 0);
      const afterSlot1 = await rpc({ cmd: 'step', action: idx1 });
      assert.equal(afterSlot1.info.pendingSlot, 0);
      assert.equal(afterSlot1.info.turn, 1);

      // BC collection check
      const bc = await rpc({ cmd: 'collect_bc', episodes: 2, format: 'mixed' });
      assert.equal(bc.episodes, 2);
      assert.ok(Array.isArray(bc.samples) && bc.samples.length > 0);
      for (const s of bc.samples.slice(0, 5)) {
        assert.equal(s.obs.length, OBS_DIM);
        assert.equal(s.mask[s.action], 1);
        assert.ok(Number.isFinite(s.value) && s.value >= -1 && s.value <= 1);
      }
    } finally {
      rl.close();
      child.kill();
    }
  });
});
