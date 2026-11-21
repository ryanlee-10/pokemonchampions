import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  canTargetDoublesAlly,
  checkEntranceAbilities,
  computeEffectiveSpeed,
  getMoveRestriction,
  getProtectSuccessRate,
  resetVolatileStatus,
  resolveLeadEntranceAbilities,
  resolveTurnCore,
  type LogMeta
} from '../src/engine/battleEngine';
import { makeActiveMon } from './helpers';

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
});

describe('battleEngine — Core Regulation Set M-C Turn Mechanics', () => {
  describe('1-Mega-per-team enforcement', () => {
    it('allows only 1 Mega Evolution per team in Doubles when two teammates request megaEvolve', () => {
      Math.random = () => 0.5;

      const chomp = makeActiveMon({
        instanceId: 'host_chomp',
        speciesId: 'garchomp',
        item: 'garchompite',
        maxStats: { speed: 160 },
        moves: ['protect'],
      });
      const mence = makeActiveMon({
        instanceId: 'host_mence',
        speciesId: 'salamence',
        item: 'salamencite',
        maxStats: { speed: 120 },
        moves: ['protect'],
      });
      const oppLucario = makeActiveMon({
        instanceId: 'guest_lucario',
        speciesId: 'lucario',
        item: 'lucarionite',
        maxStats: { speed: 140 },
        moves: ['protect'],
      });
      const oppFiller = makeActiveMon({
        instanceId: 'guest_arch',
        speciesId: 'archaludon',
        item: 'none',
        maxStats: { speed: 90 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1, megaEvolve: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'protect', targetSlot: -1, megaEvolve: true },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1, megaEvolve: true },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'protect', targetSlot: -1 },
        ],
        [chomp, mence],
        [oppLucario, oppFiller],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );

      // Strictly 1 Mega Evolution on Host team (Mega Salamence base 120 Spe outspeeds Mega Garchomp base 92 Spe via Mega Speed look-ahead)
      const hostMegas = res.nextHostTeam.filter((p) => p.isMegaEvolved);
      assert.equal(hostMegas.length, 1, 'Host team must have strictly 1 Mega Evolved Pokémon');
      assert.equal(res.nextHostTeam[1].isMegaEvolved, true);
      assert.equal(res.nextHostTeam[0].isMegaEvolved, false);

      // Opposing team still gets its own independent 1 Mega Evolution
      assert.equal(res.nextGuestTeam[0].isMegaEvolved, true);
    });

    it('blocks a second Mega Evolution on a subsequent turn in Singles', () => {
      Math.random = () => 0.5;

      const alreadyMega = makeActiveMon({
        instanceId: 'host_mega',
        speciesId: 'garchomp',
        item: 'garchompite',
        isMegaEvolved: true,
        moves: ['protect'],
      });
      const secondMegaCandidate = makeActiveMon({
        instanceId: 'host_mence',
        speciesId: 'salamence',
        item: 'salamencite',
        isMegaEvolved: false,
        moves: ['protect'],
      });
      const opp = makeActiveMon({
        instanceId: 'guest_mon',
        speciesId: 'archaludon',
        moves: ['protect'],
      });

      // Slot 1 (Salamence) is active while Garchomp on bench has already Mega Evolved
      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1, megaEvolve: true }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [alreadyMega, secondMegaCandidate],
        [opp],
        {},
        [1],
        [0],
        'Singles'
      );

      assert.equal(res.nextHostTeam[1].isMegaEvolved, false);
      assert.equal(res.nextHostTeam[1].ability, secondMegaCandidate.ability);
    });
  });

  describe('Wish delayed healing', () => {
    it('does not heal on Turn 1, then heals the active slot recipient at the end of Turn 2 (including after switching)', () => {
      Math.random = () => 0.5;

      const wisher = makeActiveMon({
        instanceId: 'host_wisher',
        speciesId: 'floette_eternal',
        maxStats: { hp: 200, speed: 120 },
        currentHp: 120,
        moves: ['wish', 'protect'],
      });
      const damagedAlly = makeActiveMon({
        instanceId: 'host_ally',
        speciesId: 'garchomp',
        maxStats: { hp: 200, speed: 100 },
        currentHp: 50,
        moves: ['protect'],
      });
      const opp = makeActiveMon({
        instanceId: 'guest_mon',
        speciesId: 'archaludon',
        maxStats: { hp: 200, speed: 80 },
        moves: ['swords_dance'],
      });

      // Turn 1: Cast Wish (50% of wisher's 200 max HP = 100 heal)
      const turn1 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'wish', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [wisher, damagedAlly],
        [opp],
        {},
        [0],
        [0],
        'Singles'
      );

      // No healing on Turn 1; wish pending with 1 turn left
      assert.equal(turn1.nextHostTeam[0].currentHp, 120);
      assert.deepEqual(turn1.activeField.wishSlots1?.[0], { turns: 1, heal: 100 });

      // Turn 2: Switch to damaged ally in slot 0 -> ally receives the 100 HP Wish heal at end of turn
      const turn2 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'SWITCH', switchToTeamIndex: 1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        turn1.nextHostTeam,
        turn1.nextGuestTeam,
        turn1.activeField,
        [...turn1.nextHostActive],
        [...turn1.nextGuestActive],
        'Singles'
      );

      assert.equal(turn2.nextHostActive[0], 1);
      assert.equal(turn2.nextHostTeam[1].currentHp, 150, 'Damaged teammate switching into Wish slot should heal +100 HP (50 -> 150)');
      assert.equal(turn2.activeField.wishSlots1, undefined, 'Wish slot should clear after resolving');
      assert.ok(turn2.turnLogs.some((l) => l.text.includes('wish came true')));
    });
  });

  describe('Strength Sap & Contrary interaction', () => {
    it('heals user by target effective Attack and drops target Attack by 1 stage', () => {
      Math.random = () => 0.5;

      const sinistcha = makeActiveMon({
        instanceId: 'host_sinistcha',
        speciesId: 'sinistcha',
        maxStats: { hp: 200, speed: 120 },
        currentHp: 40,
        moves: ['strength_sap'],
      });
      const attackerTarget = makeActiveMon({
        instanceId: 'guest_chomp',
        speciesId: 'garchomp',
        ability: 'Rough Skin',
        maxStats: { hp: 200, attack: 120, speed: 80 },
        statStages: { attack: 1 }, // effective Atk = floor(120 * 1.5) = 180, capped at max HP 200
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'strength_sap', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [sinistcha],
        [attackerTarget],
        {},
        [0],
        [0],
        'Singles'
      );

      // 40 + 180 = 220 -> capped at maxStats.hp (200)
      assert.equal(res.nextHostTeam[0].currentHp, 200);
      // Target was +1, Strength Sap drops -1 -> 0, then opponent used Swords Dance (+2) -> +2
      // Let's verify Strength Sap log dropped Attack before Swords Dance
      const sapStatLog = res.turnLogs.find(
        (l) => l.meta?.kind === 'stat' && l.meta.id === 'guest_chomp' && l.meta.dir === 'down'
      );
      assert.ok(sapStatLog, 'Strength Sap should emit an Attack drop log on normal target');
      assert.equal(res.nextGuestTeam[0].statStages.attack, 2);
    });

    it('heals user AND raises target Attack by +1 when target has Contrary', () => {
      Math.random = () => 0.5;

      const sinistcha = makeActiveMon({
        instanceId: 'host_sinistcha',
        speciesId: 'sinistcha',
        maxStats: { hp: 250, speed: 120 },
        currentHp: 50,
        moves: ['strength_sap'],
      });
      const contraryTarget = makeActiveMon({
        instanceId: 'guest_contrary',
        speciesId: 'staraptor',
        ability: 'Contrary',
        maxStats: { hp: 200, attack: 140, speed: 80 },
        moves: ['iron_defense'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'strength_sap', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'iron_defense', targetSlot: -1 }],
        [sinistcha],
        [contraryTarget],
        {},
        [0],
        [0],
        'Singles'
      );

      // Heals by target's 140 Attack: 50 + 140 = 190
      assert.equal(res.nextHostTeam[0].currentHp, 190);
      // Contrary inverts -1 Attack drop into +1 Attack boost!
      assert.equal(res.nextGuestTeam[0].statStages.attack, 1);
    });
  });

  describe('Gale Wings priority (full HP vs damaged)', () => {
    it('grants +1 priority to Flying moves at full HP, moving before a faster opponent', () => {
      Math.random = () => 0.5;

      const talonflame = makeActiveMon({
        instanceId: 'host_talon',
        speciesId: 'talonflame',
        nickname: 'Talonflame',
        ability: 'Gale Wings',
        maxStats: { hp: 160, attack: 110, speed: 100 }, // slower than opponent (200)
        currentHp: 160, // FULL HP
        moves: ['brave_bird', 'flare_blitz'],
      });
      const fastOpp = makeActiveMon({
        instanceId: 'guest_fast',
        speciesId: 'archaludon',
        nickname: 'FastOpp',
        ability: 'Inner Focus',
        maxStats: { hp: 300, defense: 140, speed: 200 },
        moves: ['swords_dance'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'brave_bird', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [talonflame],
        [fastOpp],
        {},
        [0],
        [0],
        'Singles'
      );

      const moveLogs = res.turnLogs.filter((l) => l.meta?.kind === 'move');
      assert.equal(moveLogs.length, 2);
      assert.equal(moveLogs[0].meta?.id, 'host_talon', 'Gale Wings at full HP should act before faster opponent');
      assert.equal(moveLogs[1].meta?.id, 'guest_fast');
    });

    it('loses +1 priority when damaged (below max HP), moving after a faster opponent', () => {
      Math.random = () => 0.5;

      const damagedTalonflame = makeActiveMon({
        instanceId: 'host_talon',
        speciesId: 'talonflame',
        nickname: 'Talonflame',
        ability: 'Gale Wings',
        maxStats: { hp: 160, attack: 110, speed: 100 }, // slower than opponent (200)
        currentHp: 159, // 1 HP below full
        moves: ['brave_bird'],
      });
      const fastOpp = makeActiveMon({
        instanceId: 'guest_fast',
        speciesId: 'archaludon',
        nickname: 'FastOpp',
        ability: 'Inner Focus',
        maxStats: { hp: 300, defense: 140, speed: 200 },
        moves: ['swords_dance'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'brave_bird', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [damagedTalonflame],
        [fastOpp],
        {},
        [0],
        [0],
        'Singles'
      );

      const moveLogs = res.turnLogs.filter((l) => l.meta?.kind === 'move');
      assert.equal(moveLogs.length, 2);
      assert.equal(moveLogs[0].meta?.id, 'guest_fast', 'Faster opponent should move first when Talonflame is damaged');
      assert.equal(moveLogs[1].meta?.id, 'host_talon');
    });

    it('does not boost priority for non-Flying moves even at full HP', () => {
      Math.random = () => 0.5;

      const talonflame = makeActiveMon({
        instanceId: 'host_talon',
        speciesId: 'talonflame',
        ability: 'Gale Wings',
        maxStats: { hp: 160, attack: 110, speed: 100 },
        currentHp: 160,
        moves: ['flare_blitz'],
      });
      const fastOpp = makeActiveMon({
        instanceId: 'guest_fast',
        speciesId: 'archaludon',
        ability: 'Inner Focus',
        maxStats: { hp: 300, defense: 140, speed: 200 },
        moves: ['swords_dance'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flare_blitz', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [talonflame],
        [fastOpp],
        {},
        [0],
        [0],
        'Singles'
      );

      const moveLogs = res.turnLogs.filter((l) => l.meta?.kind === 'move');
      assert.equal(moveLogs[0].meta?.id, 'guest_fast');
      assert.equal(moveLogs[1].meta?.id, 'host_talon');
    });
  });

  describe('Emergency Exit switch-out below 50% HP', () => {
    it('switches Golisopod out to a bench teammate when damage drops it from >50% to <=50% HP', () => {
      Math.random = () => 0.5; // deterministic mid roll, no crit

      const attacker = makeActiveMon({
        instanceId: 'host_atk',
        speciesId: 'raichu',
        types: ['Electric'],
        ability: 'Static',
        maxStats: { hp: 160, spAtk: 130, speed: 50 },
        moves: ['thunderbolt'],
      });
      const golisopod = makeActiveMon({
        instanceId: 'guest_golisopod',
        speciesId: 'golisopod',
        nickname: 'Golisopod',
        ability: 'Emergency Exit',
        maxStats: { hp: 200, spDef: 110, speed: 120 },
        currentHp: 140, // > 100 (50% threshold)
        moves: ['swords_dance'],
      });
      const benchPartner = makeActiveMon({
        instanceId: 'guest_bench',
        speciesId: 'garchomp',
        nickname: 'Garchomp',
        ability: 'Rough Skin',
        maxStats: { hp: 200, speed: 120 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'thunderbolt', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [attacker],
        [golisopod, benchPartner],
        {},
        [0],
        [0],
        'Singles'
      );

      const postGolisopod = res.nextGuestTeam[0];
      assert.ok(postGolisopod.currentHp > 0 && postGolisopod.currentHp <= 100, `Golisopod HP (${postGolisopod.currentHp}) should be in (0, 100]`);
      assert.equal(res.nextGuestActive[0], 1, 'Emergency Exit should switch active slot to bench index 1');
      assert.equal(postGolisopod.statStages.attack, 0, 'Retreating via Emergency Exit should reset volatile stat stages');
      assert.ok(
        res.turnLogs.some((l) => l.text.includes('Emergency Exit')),
        'Log should announce Emergency Exit'
      );
    });

    it('does not trigger Emergency Exit if Golisopod was already at or below 50% HP before taking the hit', () => {
      Math.random = () => 0.5;

      const weakAttacker = makeActiveMon({
        instanceId: 'host_weak',
        speciesId: 'floette_eternal',
        types: ['Normal'],
        ability: 'Symbiosis',
        maxStats: { hp: 160, spAtk: 50, speed: 180 },
        moves: ['flamethrower'],
      });
      const alreadyLowGolisopod = makeActiveMon({
        instanceId: 'guest_golisopod',
        speciesId: 'golisopod',
        ability: 'Emergency Exit',
        maxStats: { hp: 200, spDef: 140, speed: 60 },
        currentHp: 100, // already at exactly 50%
        moves: ['swords_dance'],
      });
      const benchPartner = makeActiveMon({
        instanceId: 'guest_bench',
        speciesId: 'garchomp',
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [weakAttacker],
        [alreadyLowGolisopod, benchPartner],
        {},
        [0],
        [0],
        'Singles'
      );

      assert.ok(res.nextGuestTeam[0].currentHp > 0);
      assert.equal(res.nextGuestActive[0], 0, 'Emergency Exit should not trigger when already <=50% HP');
    });

    it('cancels the retreated Pokémon queued move when forced off the field mid-turn (regression for #9)', () => {
      Math.random = () => 0.5;

      const fasterAttacker = makeActiveMon({
        instanceId: 'host_fast_atk',
        speciesId: 'raichu',
        types: ['Electric'],
        ability: 'Static',
        maxStats: { hp: 160, spAtk: 130, speed: 180 }, // moves BEFORE Golisopod
        moves: ['thunderbolt'],
      });
      const slowerGolisopod = makeActiveMon({
        instanceId: 'guest_slow_goli',
        speciesId: 'golisopod',
        nickname: 'Golisopod',
        ability: 'Emergency Exit',
        maxStats: { hp: 200, spDef: 110, speed: 60 },
        currentHp: 140,
        statStages: { attack: 2 },
        moves: ['swords_dance'],
      });
      const benchPartner = makeActiveMon({
        instanceId: 'guest_bench',
        speciesId: 'garchomp',
        nickname: 'Garchomp',
        ability: 'Rough Skin',
        maxStats: { hp: 200, speed: 120 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'thunderbolt', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [fasterAttacker],
        [slowerGolisopod, benchPartner],
        {},
        [0],
        [0],
        'Singles'
      );

      assert.equal(res.nextGuestActive[0], 1, 'Golisopod should retreat to bench');
      assert.equal(
        res.nextGuestTeam[0].statStages.attack,
        0,
        'Retreated Golisopod must keep reset stat stages and NOT execute Swords Dance from bench'
      );
      assert.equal(
        res.turnLogs.some((l) => l.meta?.kind === 'move' && l.meta.id === 'guest_slow_goli'),
        false,
        'Retreated Golisopod must not emit a move action after leaving the field'
      );
    });
  });

  describe('Weather & Terrain move logs, extending items, and Terrain Seeds', () => {
    it('grassy_terrain emits strictly one field-change log, respects Terrain Extender (8 turns), and activates Grassy Seed', () => {
      Math.random = () => 0.5;

      const setter = makeActiveMon({
        instanceId: 'host_setter',
        speciesId: 'sinistcha',
        nickname: 'Sinistcha',
        ability: 'Heatproof',
        item: 'terrain_extender',
        maxStats: { hp: 200, speed: 120 },
        moves: ['grassy_terrain'],
      });
      const oppWithSeed = makeActiveMon({
        instanceId: 'guest_seed',
        speciesId: 'garchomp',
        nickname: 'Garchomp',
        ability: 'Rough Skin',
        item: 'grassy_seed',
        maxStats: { hp: 200, speed: 90 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'grassy_terrain', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [setter],
        [oppWithSeed],
        {},
        [0],
        [0],
        'Singles'
      );

      const grassyLogs = res.turnLogs.filter((l) => l.text.toLowerCase().includes('turned grassy'));
      assert.equal(grassyLogs.length, 1, 'Grassy Terrain must emit strictly one field-change log line');
      assert.equal(grassyLogs[0].meta?.kind, 'field');
      assert.equal(res.activeField.terrain, 'Grassy');
      assert.equal(res.activeField.terrainTurns, 8, 'Terrain Extender must set Grassy Terrain for 8 turns');

      // Grassy Seed should activate once, consuming the item and raising Defense by +1
      assert.equal(res.nextGuestTeam[0].itemConsumed, true, 'Grassy Seed should be marked consumed');
      assert.equal(res.nextGuestTeam[0].statStages.defense, 1, 'Grassy Seed should boost Defense by +1');
      const seedLogs = res.turnLogs.filter((l) => l.text.toLowerCase().includes('grassy seed'));
      assert.equal(seedLogs.length, 1, 'Grassy Seed should log strictly once');
    });

    it('rain_dance emits strictly one field-change log and respects Damp Rock (8 turns)', () => {
      Math.random = () => 0.5;

      const rainSetter = makeActiveMon({
        instanceId: 'host_rain',
        speciesId: 'floette_eternal',
        nickname: 'Floette',
        ability: 'Symbiosis',
        item: 'damp_rock',
        maxStats: { hp: 200, speed: 120 },
        moves: ['rain_dance'],
      });
      const opp = makeActiveMon({
        instanceId: 'guest_opp',
        speciesId: 'garchomp',
        ability: 'Rough Skin',
        maxStats: { hp: 200, speed: 90 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'rain_dance', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [rainSetter],
        [opp],
        {},
        [0],
        [0],
        'Singles'
      );

      const rainLogs = res.turnLogs.filter((l) => l.text.toLowerCase().includes('heavy rain began to fall'));
      assert.equal(rainLogs.length, 1, 'Rain Dance must emit strictly one field-change log line');
      assert.equal(rainLogs[0].meta?.kind, 'field');
      assert.equal(res.activeField.weather, 'Rain');
      assert.equal(res.activeField.weatherTurns, 8, 'Damp Rock must set Rain for 8 turns');
    });

    it('sunny_day emits strictly one field-change log and respects Heat Rock (8 turns)', () => {
      Math.random = () => 0.5;

      const sunSetter = makeActiveMon({
        instanceId: 'host_sun',
        speciesId: 'talonflame',
        nickname: 'Talonflame',
        ability: 'Flame Body',
        item: 'heat_rock',
        maxStats: { hp: 200, speed: 130 },
        moves: ['sunny_day'],
      });
      const opp = makeActiveMon({
        instanceId: 'guest_opp',
        speciesId: 'archaludon',
        ability: 'Stamina',
        maxStats: { hp: 200, speed: 90 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'sunny_day', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [sunSetter],
        [opp],
        {},
        [0],
        [0],
        'Singles'
      );

      const sunLogs = res.turnLogs.filter((l) => l.text.toLowerCase().includes('sunlight turned harsh'));
      assert.equal(sunLogs.length, 1, 'Sunny Day must emit strictly one field-change log line');
      assert.equal(sunLogs[0].meta?.kind, 'field');
      assert.equal(res.activeField.weather, 'Sun');
      assert.equal(res.activeField.weatherTurns, 8, 'Heat Rock must set Sun for 8 turns');
    });
  });

  describe('Clear Amulet & Intimidate interaction', () => {
    it('prevents Intimidate Attack drop and does NOT emit a dir: "down" stat log', () => {
      Math.random = () => 0.5;

      const intimidator = makeActiveMon({
        instanceId: 'host_intimidate',
        speciesId: 'salamence',
        nickname: 'Salamence',
        ability: 'Intimidate',
        moves: ['protect'],
      });
      const clearAmuletFoe = makeActiveMon({
        instanceId: 'guest_amulet',
        speciesId: 'garchomp',
        nickname: 'Garchomp',
        ability: 'Rough Skin',
        item: 'clear_amulet',
        moves: ['protect'],
      });

      const directLogs: { text: string; meta?: LogMeta }[] = [];
      checkEntranceAbilities(
        intimidator,
        {},
        (text, meta) => directLogs.push({ text, meta }),
        [clearAmuletFoe],
        [intimidator]
      );

      assert.equal(clearAmuletFoe.statStages.attack, 0, 'Clear Amulet must keep Attack stage at 0');
      assert.equal(
        directLogs.some((l) => l.meta?.kind === 'stat' && l.meta.dir === 'down'),
        false,
        'Clear Amulet preventing Intimidate must NOT emit a dir: "down" stat log'
      );
      assert.ok(
        directLogs.some((l) => l.text.includes('Clear Amulet')),
        'Clear Amulet prevention message should be logged'
      );

      // Also verify on mid-turn switch-in via resolveTurnCore
      const lead = makeActiveMon({
        instanceId: 'host_lead',
        speciesId: 'archaludon',
        ability: 'Stamina',
        moves: ['protect'],
      });
      const benchIntimidator = makeActiveMon({
        instanceId: 'host_bench_intimidate',
        speciesId: 'salamence',
        nickname: 'Salamence',
        ability: 'Intimidate',
        moves: ['protect'],
      });
      const foeAmulet = makeActiveMon({
        instanceId: 'guest_amulet_turn',
        speciesId: 'garchomp',
        nickname: 'Garchomp',
        ability: 'Rough Skin',
        item: 'clear_amulet',
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'SWITCH', switchToTeamIndex: 1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [lead, benchIntimidator],
        [foeAmulet],
        {},
        [0],
        [0],
        'Singles'
      );

      assert.equal(res.nextGuestTeam[0].statStages.attack, 0);
      assert.equal(
        res.turnLogs.some((l) => l.meta?.kind === 'stat' && l.meta.dir === 'down'),
        false,
        'Switch-in Intimidate blocked by Clear Amulet must NOT emit a dir: "down" stat log'
      );
    });
  });

  describe('Turn-0 lead entrance ability Speed order & duplicate Surge/Weather suppression', () => {
    it('triggers Grassy Surge ONLY once for the faster Rillaboom when two Rillabooms lead simultaneously', () => {
      const slowHostRilla = makeActiveMon({
        instanceId: 'host_rilla',
        speciesId: 'rillaboom',
        nickname: 'SlowRilla',
        ability: 'Grassy Surge',
        maxStats: { speed: 105 },
      });
      const fastGuestRilla = makeActiveMon({
        instanceId: 'guest_rilla',
        speciesId: 'rillaboom',
        nickname: 'FastRilla',
        ability: 'Grassy Surge',
        maxStats: { speed: 140 },
      });

      const logs: { text: string; id?: string; kind?: string }[] = [];
      const field = resolveLeadEntranceAbilities(
        [slowHostRilla],
        [fastGuestRilla],
        {},
        (text, meta) => logs.push({ text, id: meta?.id, kind: meta?.kind })
      );

      assert.equal(field.terrain, 'Grassy');
      const surgeProcs = logs.filter((l) => l.kind === 'ability' && l.text.includes('Grassy Surge'));
      const fieldProcs = logs.filter((l) => l.kind === 'field' && l.text.includes('turned grassy'));
      assert.equal(surgeProcs.length, 1, 'Only ONE Grassy Surge should activate when two Rillabooms lead');
      assert.equal(surgeProcs[0].id, 'guest_rilla', 'Faster Rillaboom must activate Grassy Surge first');
      assert.equal(fieldProcs.length, 1, 'Grassy Terrain message must only appear once');
    });

    it('breaks a Speed tie between two Rillabooms 50/50 and still only procs once', () => {
      const rillaA = makeActiveMon({
        instanceId: 'rilla_a',
        speciesId: 'rillaboom',
        nickname: 'RillaA',
        ability: 'Grassy Surge',
        maxStats: { speed: 120 },
      });
      const rillaB = makeActiveMon({
        instanceId: 'rilla_b',
        speciesId: 'rillaboom',
        nickname: 'RillaB',
        ability: 'Grassy Surge',
        maxStats: { speed: 120 },
      });

      // Case 1: tiebreaker favors rillaB (lower tie value)
      const seq1 = [0.8, 0.2];
      let i1 = 0;
      Math.random = () => seq1[i1++] ?? 0.5;
      const logs1: { text: string; id?: string; kind?: string }[] = [];
      resolveLeadEntranceAbilities([rillaA], [rillaB], {}, (text, meta) => logs1.push({ text, id: meta?.id, kind: meta?.kind }));
      const procs1 = logs1.filter((l) => l.kind === 'ability');
      assert.equal(procs1.length, 1);
      assert.equal(procs1[0].id, 'rilla_b');

      // Case 2: tiebreaker favors rillaA
      const seq2 = [0.1, 0.9];
      let i2 = 0;
      Math.random = () => seq2[i2++] ?? 0.5;
      const logs2: { text: string; id?: string; kind?: string }[] = [];
      resolveLeadEntranceAbilities([rillaA], [rillaB], {}, (text, meta) => logs2.push({ text, id: meta?.id, kind: meta?.kind }));
      const procs2 = logs2.filter((l) => l.kind === 'ability');
      assert.equal(procs2.length, 1);
      assert.equal(procs2[0].id, 'rilla_a');
    });

    it('runs different Weather setters in Speed order so the slower setter wins the weather war', () => {
      const fastPelipper = makeActiveMon({
        instanceId: 'fast_pel',
        speciesId: 'pelipper',
        nickname: 'Pelipper',
        ability: 'Drizzle',
        maxStats: { speed: 95 },
      });
      const slowTorkoal = makeActiveMon({
        instanceId: 'slow_tork',
        speciesId: 'torkoal',
        nickname: 'Torkoal',
        ability: 'Drought',
        maxStats: { speed: 40 },
      });

      const logs: { text: string; id?: string; kind?: string }[] = [];
      const field = resolveLeadEntranceAbilities(
        [slowTorkoal],
        [fastPelipper],
        {},
        (text, meta) => logs.push({ text, id: meta?.id, kind: meta?.kind })
      );

      const abOrder = logs.filter((l) => l.kind === 'ability').map((l) => l.id);
      assert.deepEqual(abOrder, ['fast_pel', 'slow_tork'], 'Faster Pelipper must activate Drizzle before slower Torkoal activates Drought');
      assert.equal(field.weather, 'Sun', 'Slower Torkoal must overwrite Rain and win the weather war');
    });
  });

  describe('Full Speed Order & Speed-modifying Abilities (Dynamic Gen 8/9/Champions)', () => {
    it('accurately computes Speed for Quick Feet, Surge Surfer, Swift Swim, Cloud Nine suppression, Unburden, and Choice Scarf', () => {
      const quickFeetPara = makeActiveMon({ speciesId: 'sneasler', ability: 'Quick Feet', status: 'Paralysis', maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(quickFeetPara, {}, true, false), 150, 'Quick Feet must boost 1.5x when paralyzed instead of halving');

      const surgeSurfer = makeActiveMon({ speciesId: 'raichu', ability: 'Surge Surfer', maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(surgeSurfer, { terrain: 'Electric' }, true, false), 200);
      assert.equal(computeEffectiveSpeed(surgeSurfer, { terrain: 'None' }, true, false), 100);

      const swiftSwimmer = makeActiveMon({ speciesId: 'basculegion', ability: 'Swift Swim', maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(swiftSwimmer, { weather: 'Rain' }, true, false), 200);
      assert.equal(computeEffectiveSpeed(swiftSwimmer, { weather: 'Rain' }, true, true), 100, 'Cloud Nine must suppress Swift Swim');

      const scarfed = makeActiveMon({ speciesId: 'garchomp', item: 'choice_scarf', itemConsumed: false, maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(scarfed, {}, true, false), 150);
      const consumedScarf = makeActiveMon({ speciesId: 'garchomp', item: 'choice_scarf', itemConsumed: true, maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(consumedScarf, {}, true, false), 100, 'Consumed/knocked Choice Scarf must not boost Speed');

      const unburdenMon = makeActiveMon({ speciesId: 'hawlucha', ability: 'Unburden', itemConsumed: true, maxStats: { speed: 100 } });
      assert.equal(computeEffectiveSpeed(unburdenMon, {}, true, false), 200);
    });

    it('updates turn order dynamically mid-turn when Tailwind is set in Doubles', () => {
      Math.random = () => 0.5;
      const whimsicott = makeActiveMon({
        instanceId: 'p1_whim',
        speciesId: 'whimsicott',
        nickname: 'Whimsicott',
        ability: 'Prankster',
        maxStats: { hp: 160, speed: 130 },
        moves: ['tailwind'],
      });
      const slowAlly = makeActiveMon({
        instanceId: 'p1_garch',
        speciesId: 'garchomp',
        nickname: 'AllyChomp',
        maxStats: { hp: 200, speed: 100 },
        moves: ['dragon_claw'],
      });
      const fastOpp = makeActiveMon({
        instanceId: 'p2_drag',
        speciesId: 'dragapult',
        nickname: 'OppPult',
        maxStats: { hp: 200, speed: 160 },
        moves: ['dragon_claw'],
      });
      const fillerOpp = makeActiveMon({
        instanceId: 'p2_inc',
        speciesId: 'incineroar',
        nickname: 'OppIncin',
        maxStats: { hp: 200, speed: 80 },
        moves: ['protect'],
      });

      const res = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'tailwind', targetSlot: -1 },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 0 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'protect', targetSlot: -1 },
        ],
        [whimsicott, slowAlly],
        [fastOpp, fillerOpp],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );

      const moveOrder = res.turnLogs.filter((l) => l.meta?.kind === 'move').map((l) => l.meta?.id);
      const allyIdx = moveOrder.indexOf('p1_garch');
      const oppIdx = moveOrder.indexOf('p2_drag');
      assert.ok(allyIdx !== -1 && oppIdx !== -1);
      assert.ok(allyIdx < oppIdx, 'Under dynamic Speed order, Prankster Tailwind must let 100->200 Spe ally move BEFORE 160 Spe foe on the same turn');
    });

    it('forces Stall Pokémon to move last in their priority bracket even with higher Speed', () => {
      Math.random = () => 0.5;
      const fastStall = makeActiveMon({
        instanceId: 'p1_sab',
        speciesId: 'sableye',
        nickname: 'StallSableye',
        ability: 'Stall',
        maxStats: { hp: 200, speed: 180 },
        moves: ['foul_play'],
      });
      const slowOpp = makeActiveMon({
        instanceId: 'p2_tork',
        speciesId: 'torkoal',
        nickname: 'SlowTorkoal',
        maxStats: { hp: 200, speed: 40 },
        moves: ['flamethrower'],
      });

      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'foul_play', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [fastStall],
        [slowOpp],
        {},
        [0],
        [0],
        'Singles'
      );

      const moveOrder = res.turnLogs.filter((l) => l.meta?.kind === 'move').map((l) => l.meta?.id);
      assert.deepEqual(moveOrder, ['p2_tork', 'p1_sab']);
    });
  });

  describe('Shared Helpers: getMoveRestriction, getProtectSuccessRate, canTargetDoublesAlly', () => {
    it('reports all move restriction reasons (0 PP, Choice lock, Assault Vest, Taunt, Encore, Disabled)', () => {
      const mon = {
        ...makeActiveMon({
          speciesId: 'garchomp',
          item: 'choice_scarf',
          moves: ['earthquake', 'dragon_claw', 'protect', 'swords_dance'],
        }),
        lockedMoveId: 'earthquake',
      };
      assert.deepEqual(getMoveRestriction(mon, 'earthquake'), { blocked: false });
      assert.equal(getMoveRestriction(mon, 'dragon_claw').blocked, true);
      assert.equal(getMoveRestriction(mon, 'dragon_claw').reason, 'choice');

      // 0 PP takes precedence
      mon.moves[0].currentPp = 0;
      assert.equal(getMoveRestriction(mon, 'earthquake').reason, 'no_pp');

      // Assault Vest blocks Status moves
      const avMon = makeActiveMon({
        speciesId: 'incineroar',
        item: 'assault_vest',
        moves: ['flare_blitz', 'protect'],
      });
      assert.equal(getMoveRestriction(avMon, 'flare_blitz').blocked, false);
      assert.equal(getMoveRestriction(avMon, 'protect').reason, 'assault_vest');

      // Taunt, Encore, Disabled
      const taunted = {
        ...makeActiveMon({ speciesId: 'archaludon', moves: ['protect', 'flash_cannon'] }),
        tauntTurns: 2,
      };
      assert.equal(getMoveRestriction(taunted, 'protect').reason, 'taunt');
      assert.equal(getMoveRestriction(taunted, 'flash_cannon').blocked, false);

      const encored = {
        ...makeActiveMon({ speciesId: 'archaludon', moves: ['protect', 'flash_cannon'] }),
        encoreTurns: 2,
        encoreMoveId: 'protect',
      };
      assert.equal(getMoveRestriction(encored, 'protect').blocked, false);
      assert.equal(getMoveRestriction(encored, 'flash_cannon').reason, 'encore');

      const disabled = {
        ...makeActiveMon({ speciesId: 'archaludon', moves: ['protect', 'flash_cannon'] }),
        disabledMoveId: 'flash_cannon',
        disabledMoveTurns: 3,
      };
      assert.equal(getMoveRestriction(disabled, 'flash_cannon').reason, 'disabled');
      assert.equal(getMoveRestriction(disabled, 'protect').blocked, false);
    });

    it('computes 1/3^n Protect decay and identifies Doubles ally-targetable moves', () => {
      assert.equal(getProtectSuccessRate(undefined), 1);
      assert.equal(getProtectSuccessRate(0), 1);
      assert.ok(Math.abs(getProtectSuccessRate(1) - 1 / 3) < 1e-9);
      assert.ok(Math.abs(getProtectSuccessRate(2) - 1 / 9) < 1e-9);
      assert.ok(Math.abs(getProtectSuccessRate(3) - 1 / 27) < 1e-9);

      for (const id of ['pollen_puff', 'milk_drink', 'heal_pulse', 'helping_hand', 'coaching', 'after_you']) {
        assert.equal(canTargetDoublesAlly(id), true, `${id} must be ally-targetable in Doubles`);
      }
      assert.equal(canTargetDoublesAlly('earthquake'), false);
      assert.equal(canTargetDoublesAlly('flamethrower'), false);
    });
  });

  describe('Choice Items (Scarf/Band/Specs) & Assault Vest Engine Mechanics', () => {
    it('applies 1.5x Attack for Choice Band, 1.5x Sp. Atk for Choice Specs, locks first move used, and clears lock on switch/Knock Off', () => {
      Math.random = () => 0.5;

      const neutralAtk = makeActiveMon({
        instanceId: 'atk_none',
        speciesId: 'garchomp',
        item: 'none',
        maxStats: { hp: 300, attack: 140, spAtk: 140, speed: 120 },
        moves: ['dragon_claw', 'flamethrower'],
      });
      const bandAtk = makeActiveMon({
        instanceId: 'atk_band',
        speciesId: 'garchomp',
        item: 'choice_band',
        maxStats: { hp: 300, attack: 140, spAtk: 140, speed: 120 },
        moves: ['dragon_claw', 'flamethrower'],
      });
      const specsAtk = makeActiveMon({
        instanceId: 'atk_specs',
        speciesId: 'garchomp',
        item: 'choice_specs',
        maxStats: { hp: 300, attack: 140, spAtk: 140, speed: 120 },
        moves: ['dragon_claw', 'flamethrower'],
      });
      const makeTarget = () => makeActiveMon({
        instanceId: 'def_dummy',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        maxStats: { hp: 500, defense: 120, spDef: 120, speed: 60 },
        moves: ['knock_off', 'swords_dance'],
      });

      const basePhys = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [neutralAtk],
        [makeTarget()],
        {},
        [0],
        [0],
        'Singles'
      );
      const bandPhys = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [bandAtk],
        [makeTarget()],
        {},
        [0],
        [0],
        'Singles'
      );
      const basePhysDmg = 500 - basePhys.nextGuestTeam[0].currentHp;
      const bandPhysDmg = 500 - bandPhys.nextGuestTeam[0].currentHp;
      assert.ok(bandPhysDmg > Math.floor(basePhysDmg * 1.4), `Choice Band (${bandPhysDmg}) must deal ~1.5x physical damage vs base (${basePhysDmg})`);
      assert.equal(bandPhys.nextHostTeam[0].lockedMoveId, 'dragon_claw', 'Choice Band must lock lockedMoveId on first move used');

      // Turn 2: Attempting a different move while Choice-locked must fail
      const blockedTurn = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'knock_off', targetSlot: 0 }],
        bandPhys.nextHostTeam,
        bandPhys.nextGuestTeam,
        bandPhys.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(blockedTurn.turnLogs.some((l) => l.text.includes('locked into')), true);
      // Knock Off removed Choice Band AND cleared lockedMoveId
      assert.equal(blockedTurn.nextHostTeam[0].item, 'none');
      assert.equal(blockedTurn.nextHostTeam[0].lockedMoveId, undefined, 'Knock Off must clear Choice lockedMoveId');

      // Choice Specs 1.5x Special Attack + lock
      const baseSpec = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [neutralAtk],
        [makeTarget()],
        {},
        [0],
        [0],
        'Singles'
      );
      const specsSpec = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [specsAtk],
        [makeTarget()],
        {},
        [0],
        [0],
        'Singles'
      );
      const baseSpecDmg = 500 - baseSpec.nextGuestTeam[0].currentHp;
      const specsSpecDmg = 500 - specsSpec.nextGuestTeam[0].currentHp;
      assert.ok(specsSpecDmg > Math.floor(baseSpecDmg * 1.4), `Choice Specs (${specsSpecDmg}) must deal ~1.5x special damage vs base (${baseSpecDmg})`);
      assert.equal(specsSpec.nextHostTeam[0].lockedMoveId, 'flamethrower');

      // Choice Scarf locks move and clears on switch-out
      const scarfMon = makeActiveMon({
        instanceId: 'atk_scarf',
        speciesId: 'garchomp',
        item: 'choice_scarf',
        maxStats: { hp: 300, speed: 100 },
        moves: ['dragon_claw', 'flamethrower'],
      });
      const scarfRes = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [scarfMon],
        [makeTarget()],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(scarfRes.nextHostTeam[0].lockedMoveId, 'dragon_claw');
      resetVolatileStatus(scarfRes.nextHostTeam[0]);
      assert.equal(scarfRes.nextHostTeam[0].lockedMoveId, undefined, 'resetVolatileStatus must clear lockedMoveId');
    });

    it('applies 1.5x Sp. Def for Assault Vest and blocks Status category moves', () => {
      Math.random = () => 0.5;

      const spAttacker = makeActiveMon({
        instanceId: 'p1_spatk',
        speciesId: 'raichu',
        types: ['Fire'],
        ability: 'Inner Focus',
        maxStats: { hp: 300, spAtk: 150, speed: 120 },
        moves: ['flamethrower'],
      });
      const plainDef = makeActiveMon({
        instanceId: 'p2_plain',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        item: 'none',
        maxStats: { hp: 500, spDef: 100, speed: 80 },
        moves: ['protect'],
      });
      const avDef = makeActiveMon({
        instanceId: 'p2_av',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        item: 'assault_vest',
        maxStats: { hp: 500, spDef: 100, speed: 80 },
        moves: ['protect', 'swords_dance'],
      });

      const vsPlain = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [spAttacker],
        [{ ...plainDef, moves: avDef.moves.map((m) => ({ ...m })) }],
        {},
        [0],
        [0],
        'Singles'
      );
      const vsAv = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [spAttacker],
        [avDef],
        {},
        [0],
        [0],
        'Singles'
      );

      const plainDmg = 500 - vsPlain.nextGuestTeam[0].currentHp;
      const avDmg = 500 - vsAv.nextGuestTeam[0].currentHp;
      assert.ok(avDmg < Math.ceil(plainDmg * 0.72), `Assault Vest (${avDmg}) must reduce special damage by ~1/1.5x vs plain (${plainDmg})`);
      assert.equal(vsAv.nextGuestTeam[0].statStages.attack, 0, 'Assault Vest must prevent Status move Swords Dance from executing');
      assert.equal(vsAv.turnLogs.some((l) => l.text.includes('Assault Vest prevents')), true);
    });
  });

  describe('Consecutive Protect Decay (1/3^n)', () => {
    it('increments consecutiveProtectCount on success, decays at 1/3^n, and resets on failure or non-protect move', () => {
      const protector = makeActiveMon({
        instanceId: 'p1_prot',
        speciesId: 'archaludon',
        ability: 'Inner Focus',
        maxStats: { hp: 300, speed: 120 },
        moves: ['protect', 'flash_cannon'],
      });
      const opp = makeActiveMon({
        instanceId: 'p2_opp',
        speciesId: 'garchomp',
        ability: 'Inner Focus',
        maxStats: { hp: 300, speed: 100 },
        moves: ['swords_dance'],
      });

      // Turn 1: First Protect (100% success) -> count becomes 1
      Math.random = () => 0.5;
      const t1 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [protector],
        [opp],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(t1.nextHostTeam[0].consecutiveProtectCount, 1);

      // Turn 2: Second Protect with roll 0.2 (< 1/3) -> succeeds, count becomes 2
      Math.random = () => 0.2;
      const t2 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        t1.nextHostTeam,
        t1.nextGuestTeam,
        t1.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(t2.nextHostTeam[0].consecutiveProtectCount, 2);

      // Turn 3: Third Protect with roll 0.2 (>= 1/9) -> FAILS and resets count to 0
      Math.random = () => 0.2;
      const t3 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        t2.nextHostTeam,
        t2.nextGuestTeam,
        t2.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(t3.nextHostTeam[0].consecutiveProtectCount, 0);
      assert.equal(t3.nextHostTeam[0].lastMoveFailed, true);
      assert.ok(t3.turnLogs.some((l) => l.text.includes('but it failed!')));

      // Non-protect move resets count to 0
      const t4 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flash_cannon', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        t1.nextHostTeam,
        t1.nextGuestTeam,
        t1.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(t4.nextHostTeam[0].consecutiveProtectCount, 0);
    });
  });

  describe('Doubles AllAdjacent Friendly Fire & Ally Targeting', () => {
    it('Earthquake hits grounded active ally in Doubles, while Levitate ally is immune', () => {
      Math.random = () => 0.5;

      const eqUser = makeActiveMon({
        instanceId: 'p1_chomp',
        speciesId: 'garchomp',
        ability: 'Rough Skin',
        maxStats: { hp: 300, attack: 160, speed: 150 },
        moves: ['earthquake'],
      });
      const groundedAlly = makeActiveMon({
        instanceId: 'p1_grounded',
        speciesId: 'incineroar',
        types: ['Fire', 'Dark'],
        ability: 'Intimidate',
        maxStats: { hp: 300, defense: 100, speed: 80 },
        moves: ['swords_dance'],
      });
      const levitateAlly = makeActiveMon({
        instanceId: 'p1_levitate',
        speciesId: 'incineroar',
        types: ['Fire', 'Dark'],
        ability: 'Levitate',
        maxStats: { hp: 300, defense: 100, speed: 80 },
        moves: ['swords_dance'],
      });
      const opp1 = makeActiveMon({
        instanceId: 'p2_a',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        maxStats: { hp: 400, defense: 120, speed: 60 },
        moves: ['swords_dance'],
      });
      const opp2 = makeActiveMon({
        instanceId: 'p2_b',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        maxStats: { hp: 400, defense: 120, speed: 50 },
        moves: ['swords_dance'],
      });

      const resGrounded = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'earthquake', targetSlot: 0 },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [eqUser, groundedAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.ok(resGrounded.nextHostTeam[1].currentHp < 300, 'Grounded ally must take friendly-fire damage from Earthquake');
      assert.ok(resGrounded.nextGuestTeam[0].currentHp < 400);
      assert.ok(resGrounded.nextGuestTeam[1].currentHp < 400);

      const resLevitate = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'earthquake', targetSlot: 0 },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [eqUser, levitateAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(resLevitate.nextHostTeam[1].currentHp, 300, 'Levitate ally must take 0 damage from ally Earthquake');
      assert.ok(resLevitate.turnLogs.some((l) => l.text.includes('Levitate')));
    });

    it('heals active ally with pollen_puff (respecting Heal Block), heal_pulse (75% Mega Launcher), and milk_drink when targetAlly is true', () => {
      Math.random = () => 0.5;

      const healer = makeActiveMon({
        instanceId: 'p1_healer',
        speciesId: 'floette_eternal',
        ability: 'Mega Launcher',
        maxStats: { hp: 200, speed: 150 },
        moves: ['pollen_puff', 'heal_pulse', 'milk_drink'],
      });
      const injuredAlly = makeActiveMon({
        instanceId: 'p1_ally',
        speciesId: 'garchomp',
        maxStats: { hp: 200, speed: 100 },
        currentHp: 40,
        moves: ['swords_dance'],
      });
      const opp1 = makeActiveMon({ instanceId: 'p2_1', speciesId: 'archaludon', maxStats: { hp: 200, speed: 50 }, moves: ['swords_dance'] });
      const opp2 = makeActiveMon({ instanceId: 'p2_2', speciesId: 'archaludon', maxStats: { hp: 200, speed: 40 }, moves: ['swords_dance'] });

      // 1. Pollen Puff ally heal -> +50% max HP (40 -> 140)
      const puffRes = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'pollen_puff', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [healer, injuredAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(puffRes.nextHostTeam[1].currentHp, 140, 'Pollen Puff with targetAlly: true must heal ally by 50% max HP');

      // 2. Pollen Puff blocked by Heal Block
      const healBlockedAlly = { ...injuredAlly, healBlockTurns: 2 };
      const blockedPuff = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'pollen_puff', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [healer, healBlockedAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(blockedPuff.nextHostTeam[1].currentHp, 40, 'Pollen Puff ally heal must be blocked by Heal Block');

      // 3. Heal Pulse with Mega Launcher heals 75% max HP (40 + 150 = 190)
      const pulseRes = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'heal_pulse', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [healer, injuredAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(pulseRes.nextHostTeam[1].currentHp, 190, 'Heal Pulse with Mega Launcher must heal ally by 75% max HP');

      // 4. Milk Drink with targetAlly heals ally 50% max HP (40 + 100 = 140)
      const milkRes = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'milk_drink', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [healer, injuredAlly],
        [opp1, opp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(milkRes.nextHostTeam[1].currentHp, 140, 'Milk Drink with targetAlly: true must heal ally by 50% max HP');
    });

    it('supports after_you turn-order boost, helping_hand, coaching, and Telepathy ally immunity in Doubles', () => {
      Math.random = () => 0.5;

      const fastSupport = makeActiveMon({
        instanceId: 'p1_sup',
        speciesId: 'whimsicott',
        ability: 'Telepathy',
        maxStats: { hp: 200, speed: 180 },
        moves: ['after_you', 'helping_hand', 'coaching'],
      });
      const slowPartner = makeActiveMon({
        instanceId: 'p1_slow',
        speciesId: 'torkoal',
        maxStats: { hp: 200, attack: 140, speed: 30 },
        moves: ['earthquake'],
      });
      const midOpp1 = makeActiveMon({ instanceId: 'p2_1', speciesId: 'archaludon', maxStats: { hp: 300, speed: 120 }, moves: ['swords_dance'] });
      const midOpp2 = makeActiveMon({ instanceId: 'p2_2', speciesId: 'archaludon', maxStats: { hp: 300, speed: 110 }, moves: ['swords_dance'] });

      // After You lets 30-Spe Torkoal act immediately after 180-Spe Whimsicott, BEFORE 120-Spe opponents,
      // AND Whimsicott's Telepathy protects it from Torkoal's Earthquake!
      const afterYouRes = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'after_you', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'earthquake', targetSlot: 0 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [fastSupport, slowPartner],
        [midOpp1, midOpp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );

      const order = afterYouRes.turnLogs.filter((l) => l.meta?.kind === 'move').map((l) => l.meta?.id);
      assert.deepEqual(order.slice(0, 2), ['p1_sup', 'p1_slow'], 'After You must make slow ally act immediately after user');
      assert.equal(afterYouRes.nextHostTeam[0].currentHp, 200, 'Telepathy must protect ally from ally Earthquake');

      // Coaching buffs ally's Attack and Defense by +1
      const coachRes = resolveTurnCore(
        [
          { playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'coaching', targetAlly: true },
          { playerId: 'p1', actorIndex: 1, type: 'MOVE', moveId: 'earthquake', targetSlot: 0 },
        ],
        [
          { playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
          { playerId: 'p2', actorIndex: 1, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 },
        ],
        [fastSupport, slowPartner],
        [midOpp1, midOpp2],
        {},
        [0, 1],
        [0, 1],
        'Doubles'
      );
      assert.equal(coachRes.nextHostTeam[1].statStages.attack, 1);
      assert.equal(coachRes.nextHostTeam[1].statStages.defense, 1);
    });
  });

  describe('Status Depth: Yawn drowsiness, Sleep 1-3 turn countdown, and Freeze thaw', () => {
    it('yawn inflicts drowsiness on Turn 1 and Sleep (1-3 turns) at end of Turn 2', () => {
      Math.random = () => 0.5; // rollSleepTurns => 1 + floor(1.5) = 2

      const yawner = makeActiveMon({
        instanceId: 'p1_yawn',
        speciesId: 'floette_eternal',
        maxStats: { hp: 200, speed: 120 },
        moves: ['yawn', 'swords_dance'],
      });
      const target = makeActiveMon({
        instanceId: 'p2_target',
        speciesId: 'archaludon',
        ability: 'Inner Focus',
        maxStats: { hp: 200, speed: 80 },
        moves: ['swords_dance'],
      });

      // Turn 1: Yawn makes target drowsy (yawnTurns: 2 -> end of turn decrements to 1, NOT asleep yet)
      const t1 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'yawn', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [yawner],
        [target],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(t1.nextGuestTeam[0].status, undefined, 'Yawn must NOT inflict Sleep immediately on Turn 1');
      assert.equal(t1.nextGuestTeam[0].yawnTurns, 1, 'End of Turn 1 should leave yawnTurns at 1');
      assert.ok(t1.turnLogs.some((l) => l.text.toLowerCase().includes('drowsy')));

      // Turn 2: End of Turn 2 decrements yawnTurns 1 -> 0 and inflicts Sleep with 1-3 sleepTurns
      const t2 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        t1.nextHostTeam,
        t1.nextGuestTeam,
        t1.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(t2.nextGuestTeam[0].status, 'Sleep', 'Target must fall asleep at end of Turn 2');
      assert.equal(t2.nextGuestTeam[0].yawnTurns, undefined);
      assert.ok(
        t2.nextGuestTeam[0].sleepTurns !== undefined &&
          t2.nextGuestTeam[0].sleepTurns >= 1 &&
          t2.nextGuestTeam[0].sleepTurns <= 3,
        'Sleep must assign sleepTurns in [1, 3]'
      );
    });

    it('decrements Sleep each turn before acting and wakes up automatically when sleepTurns <= 0', () => {
      Math.random = () => 0.5;

      const sleeper = {
        ...makeActiveMon({
          instanceId: 'p1_sleep',
          speciesId: 'garchomp',
          status: 'Sleep',
          maxStats: { hp: 200, speed: 120 },
          moves: ['swords_dance'],
        }),
        sleepTurns: 2,
      };
      const opp = makeActiveMon({
        instanceId: 'p2_opp',
        speciesId: 'archaludon',
        maxStats: { hp: 200, speed: 80 },
        moves: ['swords_dance'],
      });

      // Turn 1: sleepTurns 2 -> 1 (still asleep, cannot use Swords Dance)
      const t1 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [sleeper],
        [opp],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(t1.nextHostTeam[0].status, 'Sleep');
      assert.equal(t1.nextHostTeam[0].sleepTurns, 1);
      assert.equal(t1.nextHostTeam[0].statStages.attack, 0, 'Asleep Pokémon must not execute Swords Dance');

      // Turn 2: sleepTurns 1 -> 0 (wakes up automatically and executes Swords Dance!)
      const t2 = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        t1.nextHostTeam,
        t1.nextGuestTeam,
        t1.activeField,
        [0],
        [0],
        'Singles'
      );
      assert.equal(t2.nextHostTeam[0].status, undefined, 'Pokémon must wake up when sleepTurns reaches 0');
      assert.equal(t2.nextHostTeam[0].sleepTurns, undefined);
      assert.equal(t2.nextHostTeam[0].statStages.attack, 2, 'Woken Pokémon must immediately execute its queued move');
    });

    it('thaws Freeze immediately when using a thawing move (flare_blitz) OR when hit by Fire-type / scald', () => {
      Math.random = () => 0.5; // >= 0.2 so natural thaw does not trigger

      // Case 1: Frozen attacker uses Flare Blitz -> thaws immediately and deals damage
      const frozenAttacker = makeActiveMon({
        instanceId: 'p1_frz',
        speciesId: 'incineroar',
        status: 'Freeze',
        maxStats: { hp: 300, attack: 140, speed: 120 },
        moves: ['flare_blitz', 'dragon_claw'],
      });
      const dummyDef = makeActiveMon({
        instanceId: 'p2_def',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        maxStats: { hp: 400, defense: 120, speed: 60 },
        moves: ['swords_dance'],
      });

      const thawSelf = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flare_blitz', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [frozenAttacker],
        [dummyDef],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(thawSelf.nextHostTeam[0].status, undefined, 'Using Flare Blitz must immediately thaw Freeze');
      assert.ok(thawSelf.nextGuestTeam[0].currentHp < 400, 'Thawed Flare Blitz must deal damage');

      // Case 2: Frozen defender hit by Scald -> thaws immediately
      const scaldUser = makeActiveMon({
        instanceId: 'p1_scald',
        speciesId: 'raichu',
        types: ['Water'],
        ability: 'Inner Focus',
        maxStats: { hp: 300, spAtk: 100, speed: 150 },
        moves: ['scald', 'flamethrower'],
      });
      const frozenDef = makeActiveMon({
        instanceId: 'p2_frz',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        status: 'Freeze',
        maxStats: { hp: 400, spDef: 120, speed: 60 },
        moves: ['swords_dance'],
      });

      const thawByScald = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'scald', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [scaldUser],
        [frozenDef],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.notEqual(thawByScald.nextGuestTeam[0].status, 'Freeze', 'Scald hit must thaw frozen target');
      assert.equal(thawByScald.nextGuestTeam[0].statStages.attack, 2, 'Thawed slower defender should be able to act on the same turn');

      // Case 3: Frozen defender hit by Fire-type damaging move (Flamethrower) -> thaws immediately
      const thawByFire = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'flamethrower', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [scaldUser],
        [frozenDef],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.notEqual(thawByFire.nextGuestTeam[0].status, 'Freeze', 'Fire-type damaging move must thaw frozen target');
    });
  });
});
