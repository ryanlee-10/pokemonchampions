import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShowdownText,
  exportToShowdown,
  exportTeamToShowdown,
  validateRegMCTeam,
} from '../src/utils/showdownParser';
import { HELD_ITEMS, isItemLockedInRegMC } from '../src/data/items';
import { buildCpuTeam, chooseCpuTurnActions } from '../src/engine/cpuAi';
import { makeActiveMon } from './helpers';
import type { CustomPokemon } from '../src/types/pokemon';

describe('showdownParser — Regulation Set M-C Import & Export', () => {
  it('parses species, nickname, item, ability, level, nature, EVs-to-SP conversion, and moves', () => {
    const paste = `
Land Shark (Garchomp) @ Life Orb
Ability: Rough Skin
Level: 50
EVs: 252 Atk / 252 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Swords Dance
- Protect
`;
    const result = parseShowdownText(paste);

    assert.equal(result.skipped.length, 0);
    assert.equal(result.warnings.length, 0);
    assert.equal(result.pokemon.length, 1);

    const mon = result.pokemon[0];
    assert.equal(mon.speciesId, 'garchomp');
    assert.equal(mon.nickname, 'Land Shark');
    assert.equal(mon.item, 'life_orb');
    assert.equal(mon.ability, 'Rough Skin');
    assert.equal(mon.level, 50);
    assert.equal(mon.nature, 'Jolly');
    // 252 EVs -> 32 SP each
    assert.deepEqual(mon.evs, {
      hp: 0,
      attack: 32,
      defense: 0,
      spAtk: 0,
      spDef: 0,
      speed: 32,
    });
    assert.deepEqual(mon.moves, ['earthquake', 'dragon_claw', 'swords_dance', 'protect']);
  });

  it('handles gender markers, species aliases, direct SP spreads, and enforces the 66 SP cap', () => {
    const paste = `
Indeedee-F (F) @ Sitrus Berry
Ability: Psychic Surge
Level: 50
EVs: 32 HP / 32 Def / 2 SpD
Bold Nature
- Follow Me
- Helping Hand
- Psychic
- Protect

Rotom-Wash @ Leftovers
Ability: Levitate
EVs: 252 HP / 252 SpA / 252 Spe
Modest Nature
- Thunderbolt
- Hydro Pump
- Will-O-Wisp
- Protect
`;
    const result = parseShowdownText(paste);
    assert.equal(result.skipped.length, 0);
    assert.equal(result.pokemon.length, 2);

    const indeedee = result.pokemon[0];
    assert.equal(indeedee.speciesId, 'indeedee_f');
    assert.equal(indeedee.item, 'sitrus_berry');
    assert.equal(indeedee.ability, 'Psychic Surge');
    assert.equal(indeedee.nature, 'Bold');
    assert.deepEqual(indeedee.evs, {
      hp: 32,
      attack: 0,
      defense: 32,
      spAtk: 0,
      spDef: 2,
      speed: 0,
    });

    const rotom = result.pokemon[1];
    assert.equal(rotom.speciesId, 'rotom_wash');
    const totalSp =
      rotom.evs.hp +
      rotom.evs.attack +
      rotom.evs.defense +
      rotom.evs.spAtk +
      rotom.evs.spDef +
      rotom.evs.speed;
    assert.equal(totalSp, 66, 'Excess EV/SP spreads must be trimmed to the 66 SP maximum');
  });

  it('emits v1.2.0 Regulation M-C species-specific move ban warnings for Archaludon and Politoed', () => {
    const paste = `
Archaludon @ Leftovers
Ability: Stamina
Modest Nature
- Mirror Coat
- Metal Burst
- Flash Cannon
- Protect

Politoed @ Damp Rock
Ability: Drizzle
Calm Nature
- Pound
- Surf
- Protect
- Ice Beam
`;
    const result = parseShowdownText(paste);
    assert.equal(result.pokemon.length, 2);

    const [archaludon, politoed] = result.pokemon;

    assert.ok(
      result.warnings.some((w) => w.includes('Archaludon') && w.includes('Mirror Coat') && w.includes('banned')),
      'Should warn that Mirror Coat is banned on Archaludon in Reg M-C'
    );
    assert.ok(
      result.warnings.some((w) => w.includes('Archaludon') && w.includes('Metal Burst') && w.includes('banned')),
      'Should warn that Metal Burst is banned on Archaludon in Reg M-C'
    );
    assert.ok(
      result.warnings.some((w) => w.includes('Politoed') && w.includes('Pound') && w.includes('banned')),
      'Should warn that Pound is banned on Politoed in Reg M-C'
    );

    assert.equal(archaludon.moves.length, 4, 'Sanitizer should refill missing move slots up to 4 legal moves');
    assert.ok(!archaludon.moves.includes('mirror_coat'));
    assert.ok(!archaludon.moves.includes('metal_burst'));
    assert.equal(politoed.moves.length, 4);
    assert.ok(!politoed.moves.includes('pound'));
  });

  it('warns on disallowed Reg M-C items, unrecognized items/abilities, empty paste, and skips unknown species', () => {
    const emptyRes = parseShowdownText('   ');
    assert.equal(emptyRes.pokemon.length, 0);
    assert.ok(emptyRes.warnings.some((w) => w.toLowerCase().includes('empty')));

    const paste = `
Incineroar @ Assault Vest
Ability: Wonder Guard
Adamant Nature
- Fake Out
- Flare Blitz
- Knock Off
- Parting Shot

MissingNo @ Master Ball
Ability: Pressure
- Tackle
`;
    const res = parseShowdownText(paste);

    assert.equal(res.pokemon.length, 1);
    assert.equal(res.skipped.length, 1);
    assert.ok(res.skipped[0].includes('MissingNo'));

    const incin = res.pokemon[0];
    assert.equal(incin.item, 'none', 'Disallowed Reg M-C item should be reset to none');
    assert.equal(incin.ability, 'Intimidate', 'Invalid ability should fall back to species default');
    assert.ok(res.warnings.some((w) => w.includes('Assault Vest') && w.includes('not allowed')));
    assert.ok(res.warnings.some((w) => w.includes('Wonder Guard') && w.includes('invalid')));
  });

  it('round-trips a team cleanly through exportTeamToShowdown and parseShowdownText', () => {
    const initial = parseShowdownText(`
Salamence @ Salamencite
Ability: Intimidate
Level: 50
EVs: 32 Atk / 32 Spe / 2 HP
Jolly Nature
- Double-Edge
- Dragon Claw
- Protect
- Tailwind
`);
    assert.equal(initial.pokemon.length, 1);

    const exported = exportToShowdown(initial.pokemon[0]);
    assert.ok(exported.includes('Salamence @ Salamencite'));
    assert.ok(exported.includes('Ability: Intimidate'));
    assert.ok(exported.includes('Jolly Nature'));

    const teamText = exportTeamToShowdown(initial.pokemon);
    const reparsed = parseShowdownText(teamText);
    assert.equal(reparsed.warnings.length, 0);
    assert.equal(reparsed.pokemon.length, 1);
    assert.equal(reparsed.pokemon[0].speciesId, 'salamence');
    assert.equal(reparsed.pokemon[0].item, 'salamencite');
    assert.deepEqual(reparsed.pokemon[0].evs, initial.pokemon[0].evs);
  });

  it('defines choice_band, choice_specs, and assault_vest in HELD_ITEMS as locked out in Regulation Set M-C', () => {
    for (const lockedId of ['choice_band', 'choice_specs', 'assault_vest']) {
      const item = HELD_ITEMS.find((i) => i.id === lockedId);
      assert.ok(item, `Expected ${lockedId} to exist in HELD_ITEMS`);
      assert.equal(item.lockedInRegMC, true, `Expected ${lockedId} to have lockedInRegMC: true`);
      assert.ok(item.lockReason && item.lockReason.length > 0, `Expected ${lockedId} to have a lockReason`);
      assert.equal(isItemLockedInRegMC(lockedId), true);
    }
    assert.equal(isItemLockedInRegMC('choice_scarf'), false);
    assert.equal(isItemLockedInRegMC('life_orb'), false);
  });

  it('rejects Choice Band, Choice Specs, and Assault Vest during Showdown import with warnings and resets to none', () => {
    const paste = `
Dragonite @ Choice Band
Ability: Multiscale
Adamant Nature
- Extreme Speed
- Dragon Claw
- Earthquake
- Protect

Gholdengo @ Choice Specs
Ability: Good as Gold
Modest Nature
- Make It Rain
- Shadow Ball
- Dazzling Gleam
- Protect

Incineroar @ Assault Vest
Ability: Intimidate
Careful Nature
- Fake Out
- Flare Blitz
- Knock Off
- U-turn
`;
    const res = parseShowdownText(paste);
    assert.equal(res.skipped.length, 0);
    assert.equal(res.pokemon.length, 3);

    for (const mon of res.pokemon) {
      assert.equal(mon.item, 'none', `${mon.speciesId} locked item should be reset to none`);
    }

    assert.ok(
      res.warnings.some((w) => w.includes('Choice Band') && w.includes('not allowed')),
      'Should emit warning for Choice Band'
    );
    assert.ok(
      res.warnings.some((w) => w.includes('Choice Specs') && w.includes('not allowed')),
      'Should emit warning for Choice Specs'
    );
    assert.ok(
      res.warnings.some((w) => w.includes('Assault Vest') && w.includes('not allowed')),
      'Should emit warning for Assault Vest'
    );
  });

  it('flags Choice Band, Choice Specs, and Assault Vest as Locked Item errors in validateRegMCTeam', () => {
    const makeMon = (id: string, speciesId: string, item: string): CustomPokemon => ({
      id,
      speciesId,
      nickname: speciesId,
      level: 50,
      item,
      ability: 'Intimidate',
      nature: 'Adamant',
      evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 },
      moves: ['protect', 'earthquake', 'dragon_claw', 'extreme_speed'],
    });

    for (const [itemId, itemName] of [
      ['choice_band', 'Choice Band'],
      ['choice_specs', 'Choice Specs'],
      ['assault_vest', 'Assault Vest'],
    ] as const) {
      const team: CustomPokemon[] = [
        makeMon('m1', 'dragonite', itemId),
        makeMon('m2', 'incineroar', 'sitrus_berry'),
        makeMon('m3', 'rillaboom', 'miracle_seed'),
        makeMon('m4', 'gholdengo', 'leftovers'),
      ];
      const validation = validateRegMCTeam(team, 'Doubles');
      assert.equal(validation.valid, false, `Team holding ${itemName} must fail Reg M-C validation`);
      assert.ok(
        validation.errors.some((e) => e.includes('Locked Item') && e.includes(itemName)),
        `Expected Locked Item error mentioning ${itemName}, got: ${validation.errors.join('; ')}`
      );
    }
  });

  it('excludes locked Reg M-C items from CPU squads and respects move restrictions, Protect decay, and Doubles friendly fire', () => {
    for (const archetype of ['balanced', 'rain', 'trick_room', 'mega_offense'] as const) {
      const cpuSquad = buildCpuTeam(archetype);
      assert.equal(cpuSquad.length, 6);
      for (const mon of cpuSquad) {
        assert.equal(
          isItemLockedInRegMC(mon.item),
          false,
          `CPU ${archetype} ${mon.speciesId} must not hold locked item ${mon.item}`
        );
      }
    }

    // Choice lock & Assault Vest restriction awareness
    const choiceLocked = {
      ...makeActiveMon({
        instanceId: 'cpu_chomp',
        speciesId: 'garchomp',
        item: 'choice_scarf',
        moves: ['earthquake', 'dragon_claw', 'protect', 'swords_dance'],
      }),
      lockedMoveId: 'dragon_claw',
    };
    const foe = makeActiveMon({
      instanceId: 'p1_incin',
      speciesId: 'incineroar',
      moves: ['flare_blitz', 'protect'],
    });
    const choiceActions = chooseCpuTurnActions({
      cpuTeam: [choiceLocked],
      cpuActiveIndices: [0],
      playerTeam: [foe],
      playerActiveIndices: [0],
      fieldConditions: { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0 },
      format: 'Singles',
      difficulty: 'smart',
    });
    assert.equal(choiceActions[0].moveId, 'dragon_claw', 'CPU must respect Choice lockedMoveId');

    // Consecutive Protect decay awareness
    const lowHpMon = {
      ...makeActiveMon({
        instanceId: 'cpu_low',
        speciesId: 'garchomp',
        currentHp: 30,
        moves: ['protect', 'earthquake'],
      }),
      consecutiveProtectCount: 1,
    };
    const protectDecayActions = chooseCpuTurnActions({
      cpuTeam: [lowHpMon],
      cpuActiveIndices: [0],
      playerTeam: [foe],
      playerActiveIndices: [0],
      fieldConditions: { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0 },
      format: 'Singles',
      difficulty: 'smart',
    });
    assert.equal(
      protectDecayActions[0].moveId,
      'earthquake',
      'CPU should avoid spamming consecutive Protect when consecutiveProtectCount >= 1'
    );

    // Doubles AllAdjacent friendly fire: penalize Earthquake next to grounded weak ally (Incineroar)
    const eqUser = makeActiveMon({
      instanceId: 'cpu_eq',
      speciesId: 'garchomp',
      moves: ['earthquake', 'stomping_tantrum'],
    });
    const groundedAlly = makeActiveMon({
      instanceId: 'cpu_ally_incin',
      speciesId: 'incineroar',
      moves: ['protect'],
    });
    const foe2 = makeActiveMon({
      instanceId: 'p1_meta',
      speciesId: 'metagross',
      moves: ['iron_head'],
    });
    const ffActions = chooseCpuTurnActions({
      cpuTeam: [eqUser, groundedAlly],
      cpuActiveIndices: [0, 1],
      playerTeam: [foe, foe2],
      playerActiveIndices: [0, 1],
      fieldConditions: { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0 },
      format: 'Doubles',
      difficulty: 'smart',
    });
    assert.equal(
      ffActions[0].moveId,
      'stomping_tantrum',
      'CPU should avoid Earthquake friendly-fire against grounded Fire-type ally'
    );

    // Next to Levitate/Flying ally, Earthquake has no friendly fire and should be preferred over single-target
    const levitateAlly = makeActiveMon({
      instanceId: 'cpu_ally_rotom',
      speciesId: 'rotom_wash',
      ability: 'Levitate',
      moves: ['protect'],
    });
    const safeEqActions = chooseCpuTurnActions({
      cpuTeam: [eqUser, levitateAlly],
      cpuActiveIndices: [0, 1],
      playerTeam: [foe, foe2],
      playerActiveIndices: [0, 1],
      fieldConditions: { weather: 'Clear', weatherTurns: 0, terrain: 'None', terrainTurns: 0 },
      format: 'Doubles',
      difficulty: 'smart',
    });
    assert.equal(
      safeEqActions[0].moveId,
      'earthquake',
      'CPU should freely use Earthquake next to a Levitate ally'
    );
  });
});
