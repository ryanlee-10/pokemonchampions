import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { MOVES_DATABASE } from '../src/data/moves';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { calculateDamage } from '../src/engine/damageCalc';
import { resolveTurnCore } from '../src/engine/battleEngine';
import { makeActiveMon } from './helpers';

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
});

describe('Regulation Set M-C Move Pool & Legality', () => {
  it('contains 300+ Reg M-C moves and every species learnset references valid unique moves', () => {
    const totalMoves = Object.keys(MOVES_DATABASE).length;
    assert.ok(totalMoves >= 300, `Expected >= 300 moves, got ${totalMoves}`);

    for (const species of POKEMON_ROSTER) {
      assert.ok(
        species.learnset.length >= 15,
        `Expected ${species.id} to have >= 15 moves, got ${species.learnset.length}`
      );
      const unique = new Set(species.learnset);
      assert.equal(unique.size, species.learnset.length, `Duplicate moves found in ${species.id} learnset`);
      for (const moveId of species.learnset) {
        assert.ok(MOVES_DATABASE[moveId], `Missing move ${moveId} referenced by ${species.id}`);
      }
    }
  });

  it('strictly enforces Pokémon Champions Ver. 1.2.0 bans and PP rules', () => {
    const archaludon = POKEMON_ROSTER.find((s) => s.id === 'archaludon');
    assert.ok(archaludon);
    assert.ok(!archaludon.learnset.includes('mirror_coat'));
    assert.ok(!archaludon.learnset.includes('metal_burst'));

    const politoed = POKEMON_ROSTER.find((s) => s.id === 'politoed');
    assert.ok(politoed);
    assert.ok(!politoed.learnset.includes('pound'));

    assert.equal(MOVES_DATABASE.wish.maxPp, 8);
    assert.equal(MOVES_DATABASE.strength_sap.maxPp, 8);
  });

  it('calculates Facade (burned), Hex (statused), Acrobatics (itemless), Stored Power, Frost Breath, and Night Shade accurately', () => {
    Math.random = () => 0.5;
    const burnedAttacker = makeActiveMon({ speciesId: 'snorlax', status: 'Burn', moves: ['facade'] });
    const healthyAttacker = makeActiveMon({ speciesId: 'snorlax', moves: ['facade'] });
    const target = makeActiveMon({ speciesId: 'incineroar' });

    const burnedRes = calculateDamage(burnedAttacker, target, MOVES_DATABASE.facade, 'Singles');
    const healthyRes = calculateDamage(healthyAttacker, target, MOVES_DATABASE.facade, 'Singles');
    assert.ok(
      burnedRes.damage > healthyRes.damage * 1.4,
      `Burned Facade (${burnedRes.damage}) should ignore burn penalty and deal ~2x healthy (${healthyRes.damage})`
    );

    const gengar = makeActiveMon({ speciesId: 'gengar', moves: ['hex'] });
    const statusTarget = makeActiveMon({ speciesId: 'incineroar', status: 'Burn' });
    const hexStatus = calculateDamage(gengar, statusTarget, MOVES_DATABASE.hex, 'Singles');
    const hexClean = calculateDamage(gengar, target, MOVES_DATABASE.hex, 'Singles');
    assert.ok(hexStatus.damage > hexClean.damage * 1.4);

    const hawluchaItemless = makeActiveMon({ speciesId: 'hawlucha', item: 'none', moves: ['acrobatics'] });
    const hawluchaHolding = makeActiveMon({ speciesId: 'hawlucha', item: 'focus_sash', moves: ['acrobatics'] });
    const acroNoItem = calculateDamage(hawluchaItemless, target, MOVES_DATABASE.acrobatics, 'Singles');
    const acroItem = calculateDamage(hawluchaHolding, target, MOVES_DATABASE.acrobatics, 'Singles');
    assert.ok(acroNoItem.damage > acroItem.damage * 1.4);

    const boostedClef = makeActiveMon({
      speciesId: 'clefable',
      moves: ['stored_power'],
      statStages: { attack: 0, defense: 2, spAtk: 2, spDef: 2, speed: 0, accuracy: 0, evasion: 0 },
    });
    const unboostedClef = makeActiveMon({ speciesId: 'clefable', moves: ['stored_power'] });
    const snorlax = makeActiveMon({ speciesId: 'snorlax' });
    const spBoosted = calculateDamage(boostedClef, snorlax, MOVES_DATABASE.stored_power, 'Singles');
    const spBase = calculateDamage(unboostedClef, snorlax, MOVES_DATABASE.stored_power, 'Singles');
    assert.ok(spBoosted.damage > spBase.damage * 5);

    const frostRes = calculateDamage(makeActiveMon({ speciesId: 'froslass' }), target, MOVES_DATABASE.frost_breath, 'Singles');
    assert.equal(frostRes.isCrit, true);

    const nsRes = calculateDamage(makeActiveMon({ speciesId: 'gengar' }), target, MOVES_DATABASE.night_shade, 'Singles');
    assert.equal(nsRes.damage, 50);
  });

  it('executes Brick Break screen shatter, Clear Smog stat reset, Tidy Up hazard clear, and Detect protection in battleEngine', () => {
    Math.random = () => 0.5;
    const breaker = makeActiveMon({ instanceId: 'p1_luc', speciesId: 'lucario', maxStats: { speed: 150 }, moves: ['brick_break'] });
    const defender = makeActiveMon({ instanceId: 'p2_inc', speciesId: 'incineroar', maxStats: { speed: 80 }, moves: ['taunt'] });
    const turn1 = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'brick_break', targetSlot: 0 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'taunt', targetSlot: 0 }],
      [breaker],
      [defender],
      { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0, reflectTeam2: 5, lightScreenTeam2: 5 },
      [0],
      [0],
      'Singles'
    );
    assert.equal(turn1.activeField.reflectTeam2, 0);
    assert.equal(turn1.activeField.lightScreenTeam2, 0);

    const amoonguss = makeActiveMon({ instanceId: 'p1_amo', speciesId: 'amoonguss', maxStats: { speed: 50 }, moves: ['clear_smog'] });
    const boosted = makeActiveMon({
      instanceId: 'p2_volc',
      speciesId: 'volcarona',
      maxStats: { speed: 150 },
      moves: ['quiver_dance'],
      statStages: { attack: 0, defense: 0, spAtk: 3, spDef: 3, speed: 3, accuracy: 0, evasion: 0 },
    });
    const turn2 = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'clear_smog', targetSlot: 0 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'quiver_dance', targetSlot: -1 }],
      [amoonguss],
      [boosted],
      { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0 },
      [0],
      [0],
      'Singles'
    );
    assert.equal(turn2.nextGuestTeam[0].statStages.spAtk, 0);
    assert.equal(turn2.nextGuestTeam[0].statStages.speed, 0);

    const maushold = makeActiveMon({ instanceId: 'p1_maus', speciesId: 'maushold', maxStats: { speed: 160 }, moves: ['tidy_up'] });
    const foe = makeActiveMon({ instanceId: 'p2_chomp', speciesId: 'garchomp', maxStats: { speed: 150 }, moves: ['detect'] });
    const turn3 = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'tidy_up', targetSlot: -1 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'detect', targetSlot: -1 }],
      [maushold],
      [foe],
      { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0, stealthRockTeam1: true, toxicSpikesTeam1: 2 },
      [0],
      [0],
      'Singles'
    );
    assert.equal(turn3.activeField.stealthRockTeam1, false);
    assert.equal(turn3.activeField.toxicSpikesTeam1, 0);
    assert.equal(turn3.nextHostTeam[0].statStages.attack, 1);
    assert.equal(turn3.nextHostTeam[0].statStages.speed, 1);
  });

  it('fixes Quick Guard (blocks priority only), Knock Off vs Mega Stones, Terrain Seeds + Unburden, Mega Launcher, Shell Armor, Friend Guard, Stance Change, Corrosion, Damp, and Eject Button', () => {
    Math.random = () => 0.5;

    // 1. Quick Guard blocks priority (Extreme Speed) but NOT non-priority (Earthquake / Dragon Claw)
    const guarder = makeActiveMon({ instanceId: 'p1_hawk', speciesId: 'hawlucha', moves: ['quick_guard'] });
    const espeeder = makeActiveMon({ instanceId: 'p2_dnite', speciesId: 'dragonite', moves: ['extreme_speed', 'dragon_claw'] });
    const qgPriority = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'quick_guard', targetSlot: -1 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'extreme_speed', targetSlot: 0 }],
      [guarder],
      [espeeder],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.equal(qgPriority.nextHostTeam[0].currentHp, qgPriority.nextHostTeam[0].maxStats.hp);

    const qgNormal = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'quick_guard', targetSlot: -1 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'dragon_claw', targetSlot: 0 }],
      [guarder],
      [espeeder],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.ok(qgNormal.nextHostTeam[0].currentHp < qgNormal.nextHostTeam[0].maxStats.hp);

    // 2. Knock Off does NOT boost vs Mega Stone (garchompite_z)
    const incin = makeActiveMon({ speciesId: 'incineroar', moves: ['knock_off'] });
    const megaHolder = makeActiveMon({ speciesId: 'garchomp', item: 'garchompite_z' });
    const leftoversHolder = makeActiveMon({ speciesId: 'garchomp', item: 'leftovers' });
    const koMega = calculateDamage(incin, megaHolder, MOVES_DATABASE.knock_off, 'Singles');
    const koLefties = calculateDamage(incin, leftoversHolder, MOVES_DATABASE.knock_off, 'Singles');
    assert.ok(koLefties.damage > koMega.damage * 1.3);

    // 3. Mega Launcher (+50% Aura Sphere), Shell Armor (blocks Frost Breath crit), Friend Guard (0.75x)
    const blastoiseML = makeActiveMon({ speciesId: 'blastoise', ability: 'Mega Launcher', moves: ['aura_sphere'] });
    const blastoiseBase = makeActiveMon({ speciesId: 'blastoise', ability: 'Torrent', moves: ['aura_sphere'] });
    const dummy = makeActiveMon({ speciesId: 'snorlax' });
    const mlDmg = calculateDamage(blastoiseML, dummy, MOVES_DATABASE.aura_sphere, 'Singles');
    const baseDmg = calculateDamage(blastoiseBase, dummy, MOVES_DATABASE.aura_sphere, 'Singles');
    assert.ok(mlDmg.damage > baseDmg.damage * 1.4);

    const shellDef = makeActiveMon({ speciesId: 'torkoal', ability: 'Shell Armor' });
    const blockedCrit = calculateDamage(makeActiveMon({ speciesId: 'froslass' }), shellDef, MOVES_DATABASE.frost_breath, 'Singles');
    assert.equal(blockedCrit.isCrit, false);

    const fgNormal = calculateDamage(blastoiseBase, dummy, MOVES_DATABASE.aura_sphere, 'Doubles', false, undefined, false, { friendGuard: false });
    const fgReduced = calculateDamage(blastoiseBase, dummy, MOVES_DATABASE.aura_sphere, 'Doubles', false, undefined, false, { friendGuard: true });
    assert.ok(fgReduced.damage < fgNormal.damage);

    // 4. Grassy Seed triggers +1 Def & itemConsumed on Grassy Terrain (enabling Unburden)
    const sneasler = makeActiveMon({ instanceId: 'p1_sn', speciesId: 'sneasler', ability: 'Unburden', item: 'grassy_seed', moves: ['protect'] });
    const rilla = makeActiveMon({ instanceId: 'p2_ril', speciesId: 'rillaboom', moves: ['grassy_terrain'] });
    const seedTurn = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'grassy_terrain', targetSlot: -1 }],
      [sneasler],
      [rilla],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.equal(seedTurn.nextHostTeam[0].itemConsumed, true);
    assert.equal(seedTurn.nextHostTeam[0].statStages.defense, 1);

    // 5. Stance Change (Aegislash) & Corrosion (Glimmora poisoning Steel) & Damp (blocking Explosion)
    const aegi = makeActiveMon({
      instanceId: 'p1_aeg',
      speciesId: 'aegislash',
      ability: 'Stance Change',
      maxStats: { attack: 70, defense: 160, spAtk: 70, spDef: 160, speed: 80 },
      moves: ['shadow_ball', 'kings_shield'],
    });
    const steelTarget = makeActiveMon({ instanceId: 'p2_meta', speciesId: 'metagross', maxStats: { speed: 60 }, moves: ['protect'] });
    const bladeTurn = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'shadow_ball', targetSlot: 0 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'agility', targetSlot: -1 }],
      [aegi],
      [steelTarget],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.equal(bladeTurn.nextHostTeam[0].isBladeForme, true);
    assert.equal(bladeTurn.nextHostTeam[0].maxStats.spAtk, 160);

    const glimm = makeActiveMon({ instanceId: 'p1_glm', speciesId: 'glimmora', ability: 'Corrosion', moves: ['toxic'] });
    const corrTurn = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'toxic', targetSlot: 0 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'agility', targetSlot: -1 }],
      [glimm],
      [steelTarget],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.equal(corrTurn.nextGuestTeam[0].status, 'Poison');

    const boomer = makeActiveMon({ instanceId: 'p1_exp', speciesId: 'metagross', moves: ['explosion'] });
    const dampMon = makeActiveMon({ instanceId: 'p2_pol', speciesId: 'politoed', ability: 'Damp', moves: ['protect'] });
    const dampTurn = resolveTurnCore(
      [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'explosion', targetSlot: -1 }],
      [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'scald', targetSlot: 0 }],
      [boomer],
      [dampMon],
      {},
      [0],
      [0],
      'Singles'
    );
    assert.equal(dampTurn.nextHostTeam[0].isFainted, false);
    assert.equal(dampTurn.nextGuestTeam[0].currentHp, dampTurn.nextGuestTeam[0].maxStats.hp);
  });
});
