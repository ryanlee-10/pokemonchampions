import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateDamage, calculateDamageSpread } from '../src/engine/damageCalc';
import { resolveTurnCore, checkEntranceAbilities } from '../src/engine/battleEngine';
import { makeActiveMon, getMove } from './helpers';

describe('damageCalc — Core Modifiers, Field Effects & Reg M-C Abilities', () => {
  describe('STAB & Type Effectiveness', () => {
    it('applies 1.5x STAB and 2.0x Adaptability STAB', () => {
      const neutralDef = makeActiveMon({
        speciesId: 'archaludon',
        types: ['Normal'],
        maxStats: { hp: 200, defense: 120, spDef: 120 },
      });
      const flamethrower = getMove('flamethrower');

      const nonStabAtk = makeActiveMon({
        speciesId: 'garchomp',
        types: ['Dragon', 'Ground'],
        ability: 'Rough Skin',
        maxStats: { spAtk: 150 },
      });
      const stabAtk = makeActiveMon({
        speciesId: 'charizard',
        types: ['Fire', 'Flying'],
        ability: 'Blaze',
        maxStats: { spAtk: 150 },
      });
      const adaptabilityAtk = makeActiveMon({
        speciesId: 'charizard',
        types: ['Fire', 'Flying'],
        ability: 'Adaptability',
        maxStats: { spAtk: 150 },
      });

      const nonStab = calculateDamageSpread(nonStabAtk, neutralDef, flamethrower, 'Singles');
      const stab = calculateDamageSpread(stabAtk, neutralDef, flamethrower, 'Singles');
      const adapt = calculateDamageSpread(adaptabilityAtk, neutralDef, flamethrower, 'Singles');

      assert.equal(stab.maxDamage, Math.floor(nonStab.maxDamage * 1.5));
      assert.equal(adapt.maxDamage, Math.floor(nonStab.maxDamage * 2.0));
    });

    it('applies 4x, 2x, 1x, 0.5x, 0.25x, and 0x type multipliers', () => {
      const attacker = makeActiveMon({
        speciesId: 'gholdengo',
        types: ['Normal'], // non-STAB for clean comparison
        ability: 'Good as Gold',
        maxStats: { spAtk: 150 },
      });
      const iceBeam = getMove('ice_beam');
      const neutralTarget = makeActiveMon({ types: ['Normal'], maxStats: { hp: 300, spDef: 120 } });
      const super2xTarget = makeActiveMon({ types: ['Dragon'], maxStats: { hp: 300, spDef: 120 } });
      const super4xTarget = makeActiveMon({ types: ['Dragon', 'Ground'], maxStats: { hp: 300, spDef: 120 } });
      const resistHalfTarget = makeActiveMon({ types: ['Water'], maxStats: { hp: 300, spDef: 120 } });
      const resistQuarterTarget = makeActiveMon({ types: ['Water', 'Ice'], maxStats: { hp: 300, spDef: 120 } });

      const neutral = calculateDamageSpread(attacker, neutralTarget, iceBeam, 'Singles');
      const se2 = calculateDamageSpread(attacker, super2xTarget, iceBeam, 'Singles');
      const se4 = calculateDamageSpread(attacker, super4xTarget, iceBeam, 'Singles');
      const resHalf = calculateDamageSpread(attacker, resistHalfTarget, iceBeam, 'Singles');
      const resQuarter = calculateDamageSpread(attacker, resistQuarterTarget, iceBeam, 'Singles');

      assert.equal(neutral.effectiveness, 1);
      assert.equal(se2.effectiveness, 2);
      assert.equal(se4.effectiveness, 4);
      assert.equal(resHalf.effectiveness, 0.5);
      assert.equal(resQuarter.effectiveness, 0.25);

      assert.equal(se2.maxDamage, neutral.maxDamage * 2);
      assert.equal(se4.maxDamage, neutral.maxDamage * 4);
      assert.equal(resHalf.maxDamage, Math.floor(neutral.maxDamage * 0.5));
      assert.equal(resQuarter.maxDamage, Math.floor(neutral.maxDamage * 0.25));

      // Immunities (0x)
      const ghostTarget = makeActiveMon({ types: ['Ghost'], maxStats: { hp: 200, defense: 100 } });
      const normalHit = calculateDamageSpread(attacker, ghostTarget, getMove('double_edge'), 'Singles');
      assert.equal(normalHit.effectiveness, 0);
      assert.equal(normalHit.maxDamage, 0);

      const fairyTarget = makeActiveMon({ types: ['Fairy'], maxStats: { hp: 200, spDef: 100 } });
      const dragonHit = calculateDamageSpread(attacker, fairyTarget, getMove('dragon_pulse'), 'Singles');
      assert.equal(dragonHit.effectiveness, 0);
      assert.equal(dragonHit.maxDamage, 0);
    });
  });

  describe('Weather (Sun, Rain, Snow, Sandstorm)', () => {
    it('Sun boosts Fire by 1.5x and weakens Water by 0.5x; Rain does the reverse', () => {
      const attacker = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { spAtk: 150 } });
      const defender = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { hp: 300, spDef: 120 } });
      const fireMove = getMove('flamethrower');
      const waterMove = getMove('surf');

      const fireClear = calculateDamageSpread(attacker, defender, fireMove, 'Singles', { weather: 'Clear' });
      const fireSun = calculateDamageSpread(attacker, defender, fireMove, 'Singles', { weather: 'Sun' });
      const fireRain = calculateDamageSpread(attacker, defender, fireMove, 'Singles', { weather: 'Rain' });

      assert.equal(fireSun.maxDamage, Math.floor(fireClear.maxDamage * 1.5));
      assert.equal(fireRain.maxDamage, Math.floor(fireClear.maxDamage * 0.5));

      const waterClear = calculateDamageSpread(attacker, defender, waterMove, 'Singles', { weather: 'Clear' });
      const waterRain = calculateDamageSpread(attacker, defender, waterMove, 'Singles', { weather: 'Rain' });
      const waterSun = calculateDamageSpread(attacker, defender, waterMove, 'Singles', { weather: 'Sun' });

      assert.equal(waterRain.maxDamage, Math.floor(waterClear.maxDamage * 1.5));
      assert.equal(waterSun.maxDamage, Math.floor(waterClear.maxDamage * 0.5));
    });

    it('Snow boosts Ice-type Defense by 1.5x (Physical only) and Sandstorm boosts Rock-type Sp. Def by 1.5x (Special only)', () => {
      const attacker = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { attack: 150, spAtk: 150 } });
      const iceDef = makeActiveMon({ types: ['Ice'], ability: 'Snow Cloak', maxStats: { hp: 300, defense: 120, spDef: 120 } });
      const rockDef = makeActiveMon({ types: ['Rock'], ability: 'Sturdy', maxStats: { hp: 300, defense: 120, spDef: 120 } });

      const physMove = getMove('double_edge');
      const specMove = getMove('thunderbolt');

      const snowPhysClear = calculateDamageSpread(attacker, iceDef, physMove, 'Singles', { weather: 'Clear' });
      const snowPhysActive = calculateDamageSpread(attacker, iceDef, physMove, 'Singles', { weather: 'Snow' });
      const snowSpecClear = calculateDamageSpread(attacker, iceDef, specMove, 'Singles', { weather: 'Clear' });
      const snowSpecActive = calculateDamageSpread(attacker, iceDef, specMove, 'Singles', { weather: 'Snow' });

      assert.ok(snowPhysActive.maxDamage < snowPhysClear.maxDamage, 'Snow should reduce physical damage against Ice types');
      assert.equal(snowSpecActive.maxDamage, snowSpecClear.maxDamage, 'Snow should not reduce special damage against Ice types');

      const sandSpecClear = calculateDamageSpread(attacker, rockDef, specMove, 'Singles', { weather: 'Clear' });
      const sandSpecActive = calculateDamageSpread(attacker, rockDef, specMove, 'Singles', { weather: 'Sandstorm' });
      const sandPhysClear = calculateDamageSpread(attacker, rockDef, physMove, 'Singles', { weather: 'Clear' });
      const sandPhysActive = calculateDamageSpread(attacker, rockDef, physMove, 'Singles', { weather: 'Sandstorm' });

      assert.ok(sandSpecActive.maxDamage < sandSpecClear.maxDamage, 'Sandstorm should reduce special damage against Rock types');
      assert.equal(sandPhysActive.maxDamage, sandPhysClear.maxDamage, 'Sandstorm should not reduce physical damage against Rock types');
    });
  });

  describe('Terrain (Electric, Grassy, Psychic, Misty)', () => {
    it('boosts Electric/Grass/Psychic for grounded attackers and halves Ground/Dragon against grounded defenders', () => {
      const groundedAtk = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { attack: 150, spAtk: 150 } });
      const flyingAtk = makeActiveMon({ types: ['Flying'], ability: 'Overgrow', maxStats: { attack: 150, spAtk: 150 } });
      const groundedDef = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { hp: 300, defense: 120, spDef: 120 } });

      // Electric Terrain
      const elecNone = calculateDamageSpread(groundedAtk, groundedDef, getMove('thunderbolt'), 'Singles', { terrain: 'None' });
      const elecGrounded = calculateDamageSpread(groundedAtk, groundedDef, getMove('thunderbolt'), 'Singles', { terrain: 'Electric' });
      const elecFlying = calculateDamageSpread(flyingAtk, groundedDef, getMove('thunderbolt'), 'Singles', { terrain: 'Electric' });
      assert.ok(elecGrounded.maxDamage > elecNone.maxDamage);
      assert.equal(elecFlying.maxDamage, elecNone.maxDamage);

      // Grassy Terrain halves Ground damage against grounded defender
      const eqNone = calculateDamageSpread(groundedAtk, groundedDef, getMove('earthquake'), 'Singles', { terrain: 'None' });
      const eqGrassy = calculateDamageSpread(groundedAtk, groundedDef, getMove('earthquake'), 'Singles', { terrain: 'Grassy' });
      assert.equal(eqGrassy.maxDamage, Math.floor(eqNone.maxDamage * 0.5));

      // Psychic Terrain boosts Psychic moves for grounded attacker (and Expanding Force extra 1.5x)
      const psyNone = calculateDamageSpread(groundedAtk, groundedDef, getMove('psychic_move'), 'Singles', { terrain: 'None' });
      const psyActive = calculateDamageSpread(groundedAtk, groundedDef, getMove('psychic_move'), 'Singles', { terrain: 'Psychic' });
      assert.ok(psyActive.maxDamage > psyNone.maxDamage);

      const expNone = calculateDamageSpread(groundedAtk, groundedDef, getMove('expanding_force'), 'Singles', { terrain: 'None' });
      const expActive = calculateDamageSpread(groundedAtk, groundedDef, getMove('expanding_force'), 'Singles', { terrain: 'Psychic' });
      assert.ok(expActive.maxDamage > Math.floor(expNone.maxDamage * 1.8));

      // Misty Terrain halves Dragon move power against grounded defender
      const drgNone = calculateDamageSpread(groundedAtk, groundedDef, getMove('dragon_pulse'), 'Singles', { terrain: 'None' });
      const drgMisty = calculateDamageSpread(groundedAtk, groundedDef, getMove('dragon_pulse'), 'Singles', { terrain: 'Misty' });
      assert.ok(drgMisty.maxDamage < drgNone.maxDamage);
      assert.ok(Math.abs(drgMisty.maxDamage - Math.floor(drgNone.maxDamage * 0.5)) <= 2);
    });
  });

  describe('Screens (Reflect, Light Screen, Aurora Veil & Infiltrator)', () => {
    it('reduces damage by 0.5x in Singles, 0.66x in Doubles, and is bypassed by Infiltrator', () => {
      const attacker = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { attack: 150, spAtk: 150 } });
      const infiltrator = makeActiveMon({ types: ['Normal'], ability: 'Infiltrator', maxStats: { attack: 150, spAtk: 150 } });
      const defender = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { hp: 300, defense: 120, spDef: 120 } });

      const physMove = getMove('iron_head');
      const specMove = getMove('flamethrower');

      const basePhys = calculateDamageSpread(attacker, defender, physMove, 'Singles');
      const reflectSingles = calculateDamageSpread(attacker, defender, physMove, 'Singles', { reflect: true });
      const reflectDoubles = calculateDamageSpread(attacker, defender, physMove, 'Doubles', { reflect: true });
      const reflectVsSpec = calculateDamageSpread(attacker, defender, specMove, 'Singles', { reflect: true });
      const baseSpec = calculateDamageSpread(attacker, defender, specMove, 'Singles');
      const lsSingles = calculateDamageSpread(attacker, defender, specMove, 'Singles', { lightScreen: true });
      const veilPhys = calculateDamageSpread(attacker, defender, physMove, 'Singles', { auroraVeil: true });
      const veilSpec = calculateDamageSpread(attacker, defender, specMove, 'Singles', { auroraVeil: true });
      const infiltratorVeil = calculateDamageSpread(infiltrator, defender, physMove, 'Singles', { auroraVeil: true });

      assert.equal(reflectSingles.maxDamage, Math.floor(basePhys.maxDamage * 0.5));
      assert.equal(reflectDoubles.maxDamage, Math.floor(basePhys.maxDamage * 0.66));
      assert.equal(reflectVsSpec.maxDamage, baseSpec.maxDamage);
      assert.equal(lsSingles.maxDamage, Math.floor(baseSpec.maxDamage * 0.5));
      assert.equal(veilPhys.maxDamage, Math.floor(basePhys.maxDamage * 0.5));
      assert.equal(veilSpec.maxDamage, Math.floor(baseSpec.maxDamage * 0.5));
      assert.equal(infiltratorVeil.maxDamage, basePhys.maxDamage);
    });
  });

  describe('Regulation Set M-C Abilities', () => {
    it('Aura Guard halves contact move damage but leaves non-contact moves unchanged', () => {
      const attacker = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { attack: 150, spAtk: 150 } });
      const normalDef = makeActiveMon({ types: ['Normal'], ability: 'Inner Focus', maxStats: { hp: 300, defense: 120, spDef: 120 } });
      const auraGuardDef = makeActiveMon({ types: ['Normal'], ability: 'Aura Guard', maxStats: { hp: 300, defense: 120, spDef: 120 } });

      // Contact physical move (Iron Head)
      const contactNoAura = calculateDamageSpread(attacker, normalDef, getMove('iron_head'), 'Singles');
      const contactAura = calculateDamageSpread(attacker, auraGuardDef, getMove('iron_head'), 'Singles');
      assert.equal(contactAura.maxDamage, Math.floor(contactNoAura.maxDamage * 0.5));

      // Non-contact physical move (Earthquake)
      const nonContactNoAura = calculateDamageSpread(attacker, normalDef, getMove('earthquake'), 'Singles');
      const nonContactAura = calculateDamageSpread(attacker, auraGuardDef, getMove('earthquake'), 'Singles');
      assert.equal(nonContactAura.maxDamage, nonContactNoAura.maxDamage);

      // Non-contact special move (Flamethrower)
      const specNoAura = calculateDamageSpread(attacker, normalDef, getMove('flamethrower'), 'Singles');
      const specAura = calculateDamageSpread(attacker, auraGuardDef, getMove('flamethrower'), 'Singles');
      assert.equal(specAura.maxDamage, specNoAura.maxDamage);
    });

    it('Aerilate converts Normal moves to Flying with a 1.2x power boost', () => {
      const aerilateMence = makeActiveMon({
        speciesId: 'salamence',
        types: ['Dragon', 'Flying'],
        ability: 'Aerilate',
        maxStats: { attack: 180 },
      });
      const normalMence = makeActiveMon({
        speciesId: 'salamence',
        types: ['Dragon', 'Flying'],
        ability: 'Intimidate',
        maxStats: { attack: 180 },
      });
      const doubleEdge = getMove('double_edge');

      // Hits Ghost types (would be 0x immune as Normal)
      const ghostTarget = makeActiveMon({ types: ['Ghost'], maxStats: { hp: 300, defense: 120 } });
      const ghostNoAerilate = calculateDamageSpread(normalMence, ghostTarget, doubleEdge, 'Singles');
      const ghostAerilate = calculateDamageSpread(aerilateMence, ghostTarget, doubleEdge, 'Singles');
      assert.equal(ghostNoAerilate.effectiveness, 0);
      assert.equal(ghostNoAerilate.maxDamage, 0);
      assert.equal(ghostAerilate.effectiveness, 1);
      assert.ok(ghostAerilate.maxDamage > 0);

      // Hits Grass super-effectively (2x) and receives Flying STAB + 1.2x power boost
      const grassTarget = makeActiveMon({ types: ['Grass'], maxStats: { hp: 300, defense: 120 } });
      const grassAerilate = calculateDamageSpread(aerilateMence, grassTarget, doubleEdge, 'Singles');
      const grassNormal = calculateDamageSpread(normalMence, grassTarget, doubleEdge, 'Singles');
      assert.equal(grassAerilate.effectiveness, 2);
      // 1.2x power * 1.5x STAB * 2x super-effective ≈ 3.6x normal damage
      assert.ok(grassAerilate.maxDamage > grassNormal.maxDamage * 3);
    });

    it('Fairy Aura boosts Fairy moves by 1.33x from attacker, defender, or field', () => {
      const baseAtk = makeActiveMon({ types: ['Fairy'], ability: 'Symbiosis', maxStats: { spAtk: 150 } });
      const auraAtk = makeActiveMon({ types: ['Fairy'], ability: 'Fairy Aura', maxStats: { spAtk: 150 } });
      const baseDef = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { hp: 300, spDef: 120 } });
      const auraDef = makeActiveMon({ types: ['Normal'], ability: 'Fairy Aura', maxStats: { hp: 300, spDef: 120 } });

      const moonblast = getMove('moonblast');
      const noAura = calculateDamageSpread(baseAtk, baseDef, moonblast, 'Singles');
      const fromAttacker = calculateDamageSpread(auraAtk, baseDef, moonblast, 'Singles');
      const fromDefender = calculateDamageSpread(baseAtk, auraDef, moonblast, 'Singles');
      const fromField = calculateDamageSpread(baseAtk, baseDef, moonblast, 'Singles', { fairyAura: true });

      assert.ok(fromAttacker.maxDamage > noAura.maxDamage);
      assert.equal(fromDefender.maxDamage, fromAttacker.maxDamage);
      assert.equal(fromField.maxDamage, fromAttacker.maxDamage);

      // Non-Fairy move is unaffected
      const flamethrower = getMove('flamethrower');
      const fireNoAura = calculateDamageSpread(baseAtk, baseDef, flamethrower, 'Singles');
      const fireAura = calculateDamageSpread(auraAtk, baseDef, flamethrower, 'Singles');
      assert.equal(fireAura.maxDamage, fireNoAura.maxDamage);
    });

    it('Unaware ignores opponent offensive and defensive stat stage boosts', () => {
      const boostedAtk = makeActiveMon({
        types: ['Normal'],
        ability: 'Overgrow',
        maxStats: { attack: 140 },
        statStages: { attack: 2 },
      });
      const unboostedAtk = makeActiveMon({
        types: ['Normal'],
        ability: 'Overgrow',
        maxStats: { attack: 140 },
      });
      const unawareDef = makeActiveMon({
        types: ['Normal'],
        ability: 'Unaware',
        maxStats: { hp: 300, defense: 120 },
      });

      const ironHead = getMove('iron_head');
      const boostedIntoUnaware = calculateDamageSpread(boostedAtk, unawareDef, ironHead, 'Singles');
      const unboostedIntoUnaware = calculateDamageSpread(unboostedAtk, unawareDef, ironHead, 'Singles');
      assert.equal(boostedIntoUnaware.maxDamage, unboostedIntoUnaware.maxDamage);

      // Unaware attacker ignores defender's +2 Defense boost
      const unawareAtk = makeActiveMon({ types: ['Normal'], ability: 'Unaware', maxStats: { attack: 140 } });
      const boostedDef = makeActiveMon({
        types: ['Normal'],
        ability: 'Overgrow',
        maxStats: { hp: 300, defense: 120 },
        statStages: { defense: 2 },
      });
      const unboostedDef = makeActiveMon({
        types: ['Normal'],
        ability: 'Overgrow',
        maxStats: { hp: 300, defense: 120 },
      });

      const unawareVsBoosted = calculateDamageSpread(unawareAtk, boostedDef, ironHead, 'Singles');
      const unawareVsUnboosted = calculateDamageSpread(unawareAtk, unboostedDef, ironHead, 'Singles');
      assert.equal(unawareVsBoosted.maxDamage, unawareVsUnboosted.maxDamage);
    });

    it('Contrary inverts stat drops into boosts (Intimidate & self-dropping moves), raising damage output', () => {
      const intimidator = makeActiveMon({ speciesId: 'incineroar', ability: 'Intimidate' });
      const contraryMon = makeActiveMon({
        speciesId: 'staraptor',
        ability: 'Contrary',
        maxStats: { hp: 200, attack: 150, defense: 100, spDef: 100, speed: 150 },
        moves: ['close_combat'],
      });
      const normalTarget = makeActiveMon({
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Stamina',
        maxStats: { hp: 300, defense: 120, spDef: 120, speed: 50 },
        moves: ['protect'],
      });

      const beforeIntimidate = calculateDamageSpread(contraryMon, normalTarget, getMove('iron_head'), 'Singles');
      checkEntranceAbilities(intimidator, {}, () => {}, [contraryMon], []);
      assert.equal(contraryMon.statStages.attack, 1, 'Contrary should turn Intimidate into +1 Attack');

      const afterIntimidate = calculateDamageSpread(contraryMon, normalTarget, getMove('iron_head'), 'Singles');
      assert.ok(afterIntimidate.maxDamage > beforeIntimidate.maxDamage, '+1 Attack from Contrary should increase damage');

      // Close Combat normally drops Def & SpD by -1; Contrary turns them into +1/+1
      const res = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'close_combat', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'swords_dance', targetSlot: -1 }],
        [contraryMon],
        [normalTarget],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(res.nextHostTeam[0].statStages.defense, 1);
      assert.equal(res.nextHostTeam[0].statStages.spDef, 1);
    });

    it('Piercing Drill bypasses Protect with contact moves at 0.25x damage, but not non-contact moves', () => {
      const drillAttacker = makeActiveMon({
        instanceId: 'drill_exca',
        speciesId: 'excadrill',
        ability: 'Piercing Drill',
        maxStats: { hp: 200, attack: 180, defense: 100, spDef: 100, speed: 120 },
        moves: ['iron_head', 'earthquake'],
      });
      const protector = makeActiveMon({
        instanceId: 'def_normal',
        speciesId: 'archaludon',
        types: ['Normal'],
        ability: 'Inner Focus',
        maxStats: { hp: 300, defense: 120, spDef: 120, speed: 100 },
        moves: ['protect'],
      });

      const unblockedSpread = calculateDamageSpread(drillAttacker, protector, getMove('iron_head'), 'Singles');

      // Contact move (Iron Head) pierces Protect for 25% damage
      const contactRes = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'iron_head', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [drillAttacker],
        [protector],
        {},
        [0],
        [0],
        'Singles'
      );

      const damageDealt = protector.maxStats.hp - contactRes.nextGuestTeam[0].currentHp;
      assert.ok(damageDealt > 0, 'Piercing Drill contact move should deal damage through Protect');
      assert.ok(
        damageDealt <= Math.ceil(unblockedSpread.maxDamage * 0.25 * 1.5), // allow crit ceiling
        `Piercing Drill damage (${damageDealt}) should be reduced (~0.25x)`
      );
      assert.ok(
        contactRes.turnLogs.some((l) => l.text.includes('Piercing Drill')),
        'Log should announce Piercing Drill'
      );

      // Non-contact move (Earthquake) is still blocked by Protect
      const nonContactRes = resolveTurnCore(
        [{ playerId: 'p1', actorIndex: 0, type: 'MOVE', moveId: 'earthquake', targetSlot: 0 }],
        [{ playerId: 'p2', actorIndex: 0, type: 'MOVE', moveId: 'protect', targetSlot: -1 }],
        [drillAttacker],
        [protector],
        {},
        [0],
        [0],
        'Singles'
      );
      assert.equal(
        nonContactRes.nextGuestTeam[0].currentHp,
        protector.maxStats.hp,
        'Non-contact move should remain blocked by Protect'
      );
    });
  });

  describe('calculateDamage — Direct Roll, Status & Critical Hit', () => {
    it('returns 0 for status moves, rolls in 85..100, and applies 1.5x critical hit multiplier', () => {
      const attacker = makeActiveMon({ types: ['Fire'], ability: 'Blaze', maxStats: { spAtk: 150 } });
      const defender = makeActiveMon({ types: ['Normal'], ability: 'Overgrow', maxStats: { hp: 300, spDef: 120 } });

      const statusRes = calculateDamage(attacker, defender, getMove('protect'), 'Singles');
      assert.equal(statusRes.damage, 0);

      const spread = calculateDamageSpread(attacker, defender, getMove('flamethrower'), 'Singles');
      const critRes = calculateDamage(attacker, defender, getMove('flamethrower'), 'Singles', true);
      assert.equal(critRes.isCrit, true);
      assert.ok(critRes.randomRoll >= 85 && critRes.randomRoll <= 100);
      assert.ok(critRes.damage > spread.minDamage);
    });
  });
});
