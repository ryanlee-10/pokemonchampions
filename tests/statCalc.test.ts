import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStat,
  calculateAllStats,
  getStatStageMultiplier,
} from '../src/engine/statCalc';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import type { CustomPokemon, PokemonSpecies } from '../src/types/pokemon';

describe('statCalc — Lv. 50 Pokémon Champions Stat Formulas', () => {
  it('calculates Lv. 50 HP at 0 SP and 32 SP (31 IV)', () => {
    // Base 100 HP:
    // 0 SP:  floor(((2*100 + 31 + 0) * 50) / 100) + 50 + 10 = 115 + 60 = 175
    // 32 SP: floor(((2*100 + 31 + 63) * 50) / 100) + 50 + 10 = 147 + 60 = 207
    assert.equal(calculateStat('hp', 100, 0, 50, 'Hardy'), 175);
    assert.equal(calculateStat('hp', 100, 32, 50, 'Hardy'), 207);

    // Garchomp base 108 HP:
    // 0 SP:  floor(((216 + 31) * 50) / 100) + 60 = 123 + 60 = 183
    // 32 SP: floor(((216 + 31 + 63) * 50) / 100) + 60 = 155 + 60 = 215
    assert.equal(calculateStat('hp', 108, 0, 50, 'Jolly'), 183);
    assert.equal(calculateStat('hp', 108, 32, 50, 'Jolly'), 215);
  });

  it('keeps HP unaffected by boosting or hindering Natures', () => {
    const hardyHp = calculateStat('hp', 95, 32, 50, 'Hardy');
    const adamantHp = calculateStat('hp', 95, 32, 50, 'Adamant');
    const timidHp = calculateStat('hp', 95, 32, 50, 'Timid');
    assert.equal(adamantHp, hardyHp);
    assert.equal(timidHp, hardyHp);
  });

  it('calculates Lv. 50 non-HP stats at 0 SP and 32 SP with neutral Nature', () => {
    // Base 100, neutral Nature:
    // 0 SP:  floor(((200 + 31) * 50) / 100) + 5 = 115 + 5 = 120
    // 32 SP: floor(((200 + 31 + 63) * 50) / 100) + 5 = 147 + 5 = 152
    assert.equal(calculateStat('attack', 100, 0, 50, 'Hardy'), 120);
    assert.equal(calculateStat('attack', 100, 32, 50, 'Hardy'), 152);
    assert.equal(calculateStat('speed', 130, 0, 50, 'Serious'), 150);
    assert.equal(calculateStat('speed', 130, 32, 50, 'Serious'), 182);
  });

  it('applies +10% and -10% Nature multipliers with floor truncation', () => {
    // Base 100 at 32 SP -> neutral 152
    // +10% (Adamant Atk): floor(152 * 1.1) = floor(167.2) = 167
    // -10% (Adamant SpA): floor(152 * 0.9) = floor(136.8) = 136
    assert.equal(calculateStat('attack', 100, 32, 50, 'Adamant'), 167);
    assert.equal(calculateStat('spAtk', 100, 32, 50, 'Adamant'), 136);

    // Base 102 Speed (Garchomp) at 32 SP -> neutral 154
    // +10% (Jolly Spe): floor(154 * 1.1) = floor(169.4) = 169
    // -10% (Brave Spe): floor(154 * 0.9) = floor(138.6) = 138
    assert.equal(calculateStat('speed', 102, 32, 50, 'Jolly'), 169);
    assert.equal(calculateStat('speed', 102, 32, 50, 'Brave'), 138);

    // 0 SP with Nature
    // Base 100 at 0 SP -> neutral 120; +10% = 132, -10% = 108
    assert.equal(calculateStat('spAtk', 100, 0, 50, 'Modest'), 132);
    assert.equal(calculateStat('attack', 100, 0, 50, 'Modest'), 108);
  });

  it('maps 32 SP identically to 252 standard EVs', () => {
    assert.equal(
      calculateStat('hp', 108, 32, 50, 'Hardy'),
      calculateStat('hp', 108, 252, 50, 'Hardy')
    );
    assert.equal(
      calculateStat('attack', 130, 32, 50, 'Adamant'),
      calculateStat('attack', 130, 252, 50, 'Adamant')
    );
  });

  it('handles edge cases: Shedinja HP=1, clamped EVs, unknown Nature, and custom IVs', () => {
    // Shedinja special case: base HP === 1 always returns 1
    assert.equal(calculateStat('hp', 1, 0, 50, 'Hardy'), 1);
    assert.equal(calculateStat('hp', 1, 32, 50, 'Hardy'), 1);
    assert.equal(calculateStat('hp', 1, 252, 100, 'Hardy'), 1);

    // Negative EVs clamp to 0; EVs > 252 clamp to 252
    assert.equal(
      calculateStat('attack', 100, -10, 50, 'Hardy'),
      calculateStat('attack', 100, 0, 50, 'Hardy')
    );
    assert.equal(
      calculateStat('attack', 100, 999, 50, 'Hardy'),
      calculateStat('attack', 100, 252, 50, 'Hardy')
    );

    // Unknown nature defaults to 1.0x
    assert.equal(
      calculateStat('attack', 100, 32, 50, 'NonExistentNature'),
      calculateStat('attack', 100, 32, 50, 'Hardy')
    );

    // 0 Speed IV (Trick Room) vs 31 Speed IV
    // Base 50 Speed, 0 SP, Brave (-Spe):
    // IV 31: floor((floor(((100 + 31) * 50) / 100) + 5) * 0.9) = floor(70 * 0.9) = 63
    // IV 0:  floor((floor(((100 + 0) * 50) / 100) + 5) * 0.9) = floor(55 * 0.9) = 49
    assert.equal(calculateStat('speed', 50, 0, 50, 'Brave', 31), 63);
    assert.equal(calculateStat('speed', 50, 0, 50, 'Brave', 0), 49);
  });

  it('calculateAllStats computes full stat block and supports custom IVs & default Lv. 50', () => {
    const garchomp = POKEMON_ROSTER.find((s) => s.id === 'garchomp') as PokemonSpecies;
    const custom: CustomPokemon = {
      id: 'test_chomp',
      speciesId: 'garchomp',
      level: 0, // should default to 50
      item: 'none',
      ability: 'Rough Skin',
      nature: 'Jolly',
      evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
      moves: ['earthquake', 'dragon_claw', 'swords_dance', 'protect'],
    };

    const stats = calculateAllStats(custom, garchomp);
    assert.equal(stats.hp, calculateStat('hp', 108, 2, 50, 'Jolly'));
    assert.equal(stats.attack, 182); // base 130, 32 SP, neutral
    assert.equal(stats.defense, 115); // base 95, 0 SP, neutral
    assert.equal(stats.spAtk, 90); // base 80, 0 SP, -10% (floor(100 * 0.9))
    assert.equal(stats.spDef, 105); // base 85, 0 SP, neutral
    assert.equal(stats.speed, 169); // base 102, 32 SP, +10%

    const minSpeedStats = calculateAllStats(
      { ...custom, nature: 'Brave', evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 } },
      garchomp,
      { speed: 0 }
    );
    assert.equal(minSpeedStats.speed, calculateStat('speed', 102, 0, 50, 'Brave', 0));
  });

  it('getStatStageMultiplier returns exact main-series ratios from -6 to +6', () => {
    assert.equal(getStatStageMultiplier(0), 1);
    assert.equal(getStatStageMultiplier(1), 1.5);
    assert.equal(getStatStageMultiplier(2), 2);
    assert.equal(getStatStageMultiplier(6), 4);
    assert.equal(getStatStageMultiplier(-1), 2 / 3);
    assert.equal(getStatStageMultiplier(-2), 0.5);
    assert.equal(getStatStageMultiplier(-6), 0.25);
  });
});
