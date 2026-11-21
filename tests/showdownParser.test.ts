import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShowdownText,
  exportToShowdown,
  exportTeamToShowdown,
} from '../src/utils/showdownParser';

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
});
