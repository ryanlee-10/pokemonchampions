import type {
  ActivePokemonState,
  BattleAction,
  BattleFieldConditions,
  BattleFormat,
  CustomPokemon,
  MegaForm,
  Move,
  PokemonType,
  StatBlock,
} from '../types/pokemon';
import type { CpuArchetype, CpuDifficulty } from '../app/store';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';
import { HELD_ITEMS } from '../data/items';
import { getTypeEffectiveness } from '../data/typeChart';
import { sanitizePokemonMoves } from '../utils/sanitizePokemon';
import {
  ALL_ADJACENT_MOVE_IDS,
  getMoveRestriction,
  getProtectSuccessRate,
} from './battleEngine';
import {
  chooseChampionTurnActions,
  chooseNeuralReplacement,
  chooseNeuralTurnActions,
} from './neuralAi';

interface CpuMonBlueprint {
  speciesId: string;
  item: string;
  ability: string;
  nature: string;
  evs: StatBlock;
  moves: string[];
}

interface CpuArchetypeConfig {
  id: CpuArchetype;
  name: string;
  tagline: string;
  badge: string;
  roster: CpuMonBlueprint[];
}

const ARCHETYPE_CONFIGS: CpuArchetypeConfig[] = [
  {
    id: 'balanced',
    name: 'Reg M-C Balance Core',
    tagline: 'Intimidate pivots, Grassy Terrain control & Mega Garchomp Z sweep.',
    badge: 'BALANCED',
    roster: [
      {
        speciesId: 'incineroar',
        item: 'sitrus_berry',
        ability: 'Intimidate',
        nature: 'Careful',
        evs: { hp: 32, attack: 6, defense: 12, spAtk: 0, spDef: 16, speed: 0 },
        moves: ['fake_out', 'flare_blitz', 'throat_chop', 'parting_shot'],
      },
      {
        speciesId: 'rillaboom',
        item: 'miracle_seed',
        ability: 'Grassy Surge',
        nature: 'Adamant',
        evs: { hp: 20, attack: 32, defense: 4, spAtk: 0, spDef: 4, speed: 6 },
        moves: ['fake_out', 'grassy_glide', 'wood_hammer', 'high_horsepower'],
      },
      {
        speciesId: 'garchomp',
        item: 'garchompite_z',
        ability: 'Rough Skin',
        nature: 'Timid',
        evs: { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 },
        moves: ['draco_meteor', 'earth_power', 'flamethrower', 'protect'],
      },
      {
        speciesId: 'gholdengo',
        item: 'leftovers',
        ability: 'Good as Gold',
        nature: 'Modest',
        evs: { hp: 16, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 18 },
        moves: ['make_it_rain', 'shadow_ball', 'nasty_plot', 'protect'],
      },
      {
        speciesId: 'amoonguss',
        item: 'rocky_helmet',
        ability: 'Regenerator',
        nature: 'Bold',
        evs: { hp: 32, attack: 0, defense: 20, spAtk: 0, spDef: 14, speed: 0 },
        moves: ['spore', 'rage_powder', 'sludge_bomb', 'protect'],
      },
      {
        speciesId: 'dragonite',
        item: 'clear_amulet',
        ability: 'Multiscale',
        nature: 'Adamant',
        evs: { hp: 12, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 22 },
        moves: ['extreme_speed', 'dragon_claw', 'earthquake', 'protect'],
      },
    ],
  },
  {
    id: 'rain',
    name: 'Monsoon Swift Swim',
    tagline: 'Drizzle speed blitz with Mega Swampert, Electro Shot Archaludon & Basculegion.',
    badge: 'RAIN',
    roster: [
      {
        speciesId: 'pelipper',
        item: 'focus_sash',
        ability: 'Drizzle',
        nature: 'Modest',
        evs: { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 },
        moves: ['weather_ball', 'hurricane', 'tailwind', 'protect'],
      },
      {
        speciesId: 'archaludon',
        item: 'leftovers',
        ability: 'Stamina',
        nature: 'Modest',
        evs: { hp: 22, attack: 0, defense: 4, spAtk: 32, spDef: 8, speed: 0 },
        moves: ['electro_shot', 'flash_cannon', 'draco_meteor', 'protect'],
      },
      {
        speciesId: 'swampert',
        item: 'swampertite',
        ability: 'Torrent',
        nature: 'Adamant',
        evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
        moves: ['waterfall', 'earthquake', 'ice_punch', 'protect'],
      },
      {
        speciesId: 'basculegion',
        item: 'mystic_water',
        ability: 'Swift Swim',
        nature: 'Adamant',
        evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
        moves: ['wave_crash', 'last_respects', 'aqua_jet', 'protect'],
      },
      {
        speciesId: 'sinistcha',
        item: 'sitrus_berry',
        ability: 'Hospitality',
        nature: 'Bold',
        evs: { hp: 32, attack: 0, defense: 20, spAtk: 6, spDef: 8, speed: 0 },
        moves: ['matcha_gotcha', 'rage_powder', 'life_dew', 'protect'],
      },
      {
        speciesId: 'kingambit',
        item: 'black_glasses',
        ability: 'Defiant',
        nature: 'Adamant',
        evs: { hp: 30, attack: 32, defense: 0, spAtk: 0, spDef: 4, speed: 0 },
        moves: ['kowtow_cleave', 'sucker_punch', 'iron_head', 'protect'],
      },
    ],
  },
  {
    id: 'trick_room',
    name: 'Psychic Trick Room',
    tagline: 'Psyspam redirection into Sun Eruption Torkoal & Mega Crabominable.',
    badge: 'TRICK ROOM',
    roster: [
      {
        speciesId: 'indeedee_f',
        item: 'psychic_seed',
        ability: 'Psychic Surge',
        nature: 'Relaxed',
        evs: { hp: 32, attack: 0, defense: 24, spAtk: 0, spDef: 10, speed: 0 },
        moves: ['follow_me', 'trick_room', 'psychic_move', 'helping_hand'],
      },
      {
        speciesId: 'armarouge',
        item: 'life_orb',
        ability: 'Flash Fire',
        nature: 'Quiet',
        evs: { hp: 32, attack: 0, defense: 2, spAtk: 32, spDef: 0, speed: 0 },
        moves: ['expanding_force', 'armor_cannon', 'trick_room', 'protect'],
      },
      {
        speciesId: 'torkoal',
        item: 'charcoal',
        ability: 'Drought',
        nature: 'Quiet',
        evs: { hp: 32, attack: 0, defense: 2, spAtk: 32, spDef: 0, speed: 0 },
        moves: ['eruption', 'heat_wave', 'earth_power', 'protect'],
      },
      {
        speciesId: 'crabominable',
        item: 'crabominite',
        ability: 'Iron Fist',
        nature: 'Brave',
        evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 },
        moves: ['ice_hammer', 'close_combat', 'drain_punch', 'protect'],
      },
      {
        speciesId: 'farigiraf',
        item: 'sitrus_berry',
        ability: 'Armor Tail',
        nature: 'Quiet',
        evs: { hp: 32, attack: 0, defense: 10, spAtk: 24, spDef: 0, speed: 0 },
        moves: ['trick_room', 'hyper_voice', 'psychic_move', 'protect'],
      },
      {
        speciesId: 'sylveon',
        item: 'fairy_feather',
        ability: 'Pixilate',
        nature: 'Quiet',
        evs: { hp: 32, attack: 0, defense: 2, spAtk: 32, spDef: 0, speed: 0 },
        moves: ['hyper_voice', 'moonblast', 'shadow_ball', 'protect'],
      },
    ],
  },
  {
    id: 'mega_offense',
    name: 'Z-Mega Hyper Offense',
    tagline: 'Prankster Tailwind overdrive led by Mega Lucario Z, Sneasler & Baxcalibur.',
    badge: 'HYPER OFFENSE',
    roster: [
      {
        speciesId: 'whimsicott',
        item: 'focus_sash',
        ability: 'Prankster',
        nature: 'Timid',
        evs: { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 },
        moves: ['tailwind', 'moonblast', 'taunt', 'protect'],
      },
      {
        speciesId: 'lucario',
        item: 'lucarionite_z',
        ability: 'Inner Focus',
        nature: 'Timid',
        evs: { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 },
        moves: ['aura_sphere', 'flash_cannon', 'vacuum_wave', 'protect'],
      },
      {
        speciesId: 'sneasler',
        item: 'life_orb',
        ability: 'Poison Touch',
        nature: 'Jolly',
        evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
        moves: ['fake_out', 'dire_claw', 'close_combat', 'protect'],
      },
      {
        speciesId: 'baxcalibur',
        item: 'clear_amulet',
        ability: 'Thermal Exchange',
        nature: 'Adamant',
        evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
        moves: ['glaive_rush', 'ice_shard', 'high_horsepower', 'protect'],
      },
      {
        speciesId: 'dragapult',
        item: 'dragon_fang',
        ability: 'Clear Body',
        nature: 'Jolly',
        evs: { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 },
        moves: ['dragon_darts', 'phantom_force', 'u_turn', 'protect'],
      },
      {
        speciesId: 'volcarona',
        item: 'charcoal',
        ability: 'Flame Body',
        nature: 'Timid',
        evs: { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 },
        moves: ['heat_wave', 'quiver_dance', 'rage_powder', 'protect'],
      },
    ],
  },
];

export const CPU_ARCHETYPES: {
  id: CpuArchetype;
  name: string;
  tagline: string;
  badge: string;
  speciesIds: string[];
}[] = ARCHETYPE_CONFIGS.map((cfg) => ({
  id: cfg.id,
  name: cfg.name,
  tagline: cfg.tagline,
  badge: cfg.badge,
  speciesIds: cfg.roster.map((m) => m.speciesId),
}));

const VALID_ITEM_IDS = new Set(HELD_ITEMS.filter((i) => !i.lockedInRegMC).map((i) => i.id));

/**
 * Builds a legal 6-Pokémon Regulation Set M-C CPU squad for the chosen archetype.
 * Respects Species Clause, Item Clause, learnsets, and 0-32 SP / <= 66 SP total cap.
 */
export function buildCpuTeam(archetype: CpuArchetype): CustomPokemon[] {
  const config = ARCHETYPE_CONFIGS.find((c) => c.id === archetype) || ARCHETYPE_CONFIGS[0];
  const usedItems = new Set<string>();

  return config.roster.map((blueprint, index) => {
    const species = POKEMON_ROSTER.find((s) => s.id === blueprint.speciesId) || POKEMON_ROSTER[0];
    const safeItem =
      VALID_ITEM_IDS.has(blueprint.item) && !usedItems.has(blueprint.item)
        ? blueprint.item
        : 'none';
    if (safeItem !== 'none') usedItems.add(safeItem);

    const safeAbility = species.abilities.includes(blueprint.ability)
      ? blueprint.ability
      : species.abilities[0];

    const validMoves = blueprint.moves.filter(
      (mId) => Boolean(MOVES_DATABASE[mId]) && species.learnset.includes(mId)
    );

    const mon: CustomPokemon = {
      id: `cpu_${config.id}_${index}_${species.id}`,
      speciesId: species.id,
      nickname: species.name,
      level: 50,
      item: safeItem,
      ability: safeAbility,
      nature: blueprint.nature,
      evs: { ...blueprint.evs },
      moves: validMoves,
    };

    return sanitizePokemonMoves(mon);
  });
}

export interface CpuDifficultyMeta {
  id: CpuDifficulty;
  label: string;
  pillLabel: string;
  description: string;
}

export const CPU_DIFFICULTIES: CpuDifficultyMeta[] = [
  {
    id: 'casual',
    label: 'Casual',
    pillLabel: 'Casual AI',
    description: 'Relaxed move selection with light randomness.',
  },
  {
    id: 'smart',
    label: 'Tactical',
    pillLabel: 'Tactical AI',
    description: 'Hand-tuned Reg M-C heuristics & Doubles coordination.',
  },
  {
    id: 'master',
    label: 'Master',
    pillLabel: 'Master NN',
    description: 'Neural Policy + Value AI with voluntary switches · Zero move peeking.',
  },
  {
    id: 'champion',
    label: 'Champion',
    pillLabel: 'Champion AI',
    description: 'Neural Policy + 1-ply Simultaneous Search · Zero move peeking.',
  },
];

const COMPETITIVE_RANDOM_ITEMS = [
  'focus_sash',
  'life_orb',
  'leftovers',
  'sitrus_berry',
  'choice_scarf',
  'clear_amulet',
  'rocky_helmet',
  'expert_belt',
  'wide_lens',
  'scope_lens',
  'yache_berry',
  'shuca_berry',
].filter((id) => VALID_ITEM_IDS.has(id));

function pickRandomFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

/**
 * Generates a diverse, strictly legal 6-Pokémon Regulation Set M-C team
 * (Species Clause, Item Clause, non-locked items, legal learnset, <= 66 SP cap).
 */
export function buildRandomRegMCTeam(rng: () => number = Math.random): CustomPokemon[] {
  const pool = [...POKEMON_ROSTER];
  // Fisher-Yates shuffle partial for 6 species
  const pickedCount = Math.min(6, pool.length);
  for (let i = 0; i < pickedCount; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const chosenSpecies = pool.slice(0, pickedCount);
  const usedItems = new Set<string>();
  let megaAssigned = false;

  return chosenSpecies.map((species, index) => {
    const preferPhysical = species.baseStats.attack >= species.baseStats.spAtk;
    const isFast = species.baseStats.speed >= 80;
    const isSlow = species.baseStats.speed <= 55;

    let item = 'none';
    if (!megaAssigned && species.megaForm && rng() < 0.55) {
      const megaForms = Array.isArray(species.megaForm) ? species.megaForm : [species.megaForm];
      const stone = pickRandomFrom(megaForms, rng).megaStoneId;
      if (VALID_ITEM_IDS.has(stone) && !usedItems.has(stone)) {
        item = stone;
        megaAssigned = true;
      }
    }
    if (item === 'none') {
      const availableItems = COMPETITIVE_RANDOM_ITEMS.filter((id) => !usedItems.has(id));
      if (availableItems.length > 0) {
        item = pickRandomFrom(availableItems, rng);
      }
    }
    if (item !== 'none') usedItems.add(item);

    const ability = pickRandomFrom(species.abilities, rng);

    let nature: string;
    let evs: StatBlock;
    if (preferPhysical) {
      nature = isFast ? 'Jolly' : isSlow ? 'Brave' : 'Adamant';
      evs = isFast
        ? { hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 }
        : { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 };
    } else {
      nature = isFast ? 'Timid' : isSlow ? 'Quiet' : 'Modest';
      evs = isFast
        ? { hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 }
        : { hp: 32, attack: 0, defense: 2, spAtk: 32, spDef: 0, speed: 0 };
    }

    const validLearnset = species.learnset.filter((mId) => Boolean(MOVES_DATABASE[mId]));
    const stabAttacks = validLearnset.filter((mId) => {
      const m = MOVES_DATABASE[mId];
      if (!m || m.category === 'Status' || m.power < 40) return false;
      const matchesBias = preferPhysical ? m.category === 'Physical' : m.category === 'Special';
      return matchesBias && species.types.includes(m.type);
    });
    const biasAttacks = validLearnset.filter((mId) => {
      const m = MOVES_DATABASE[mId];
      if (!m || m.category === 'Status' || m.power < 40) return false;
      return preferPhysical ? m.category === 'Physical' : m.category === 'Special';
    });
    const utilityMoves = validLearnset.filter((mId) => {
      const m = MOVES_DATABASE[mId];
      return Boolean(
        m &&
          (m.id === 'protect' ||
            m.id === 'fake_out' ||
            m.id === 'tailwind' ||
            m.id === 'trick_room' ||
            m.id === 'follow_me' ||
            m.id === 'rage_powder' ||
            m.id === 'parting_shot' ||
            m.id === 'swords_dance' ||
            m.id === 'nasty_plot')
      );
    });

    const chosenMoves: string[] = [];
    const addMove = (mId: string | undefined) => {
      if (mId && !chosenMoves.includes(mId)) chosenMoves.push(mId);
    };

    if (stabAttacks.length > 0) addMove(pickRandomFrom(stabAttacks, rng));
    if (stabAttacks.length > 1 && rng() < 0.7) addMove(pickRandomFrom(stabAttacks, rng));
    if (utilityMoves.length > 0 && rng() < 0.8) addMove(pickRandomFrom(utilityMoves, rng));
    for (let attempt = 0; attempt < 16 && chosenMoves.length < 4; attempt++) {
      if (biasAttacks.length > 0 && chosenMoves.length < 3) {
        addMove(pickRandomFrom(biasAttacks, rng));
      } else if (validLearnset.length > 0) {
        addMove(pickRandomFrom(validLearnset, rng));
      }
    }

    const mon: CustomPokemon = {
      id: `rand_${index}_${species.id}`,
      speciesId: species.id,
      nickname: species.name,
      level: 50,
      item,
      ability,
      nature,
      evs,
      moves: chosenMoves,
    };

    return sanitizePokemonMoves(mon);
  });
}

// ============================================================
// SMART META AI HELPERS
// ============================================================

const PROTECT_MOVES = new Set(['protect', 'detect', 'spiky_shield', 'kings_shield']);
const SETUP_MOVES = new Set([
  'swords_dance',
  'nasty_plot',
  'quiver_dance',
  'dragon_dance',
  'calm_mind',
  'bulk_up',
  'shell_smash',
  'iron_defense',
  'coil',
  'belly_drum',
  'curse',
]);
const HEAL_MOVES = new Set(['recover', 'roost', 'slack_off', 'life_dew', 'wish', 'strength_sap']);
const SOUND_MOVES = new Set([
  'bug_buzz',
  'hyper_voice',
  'boomburst',
  'sparkling_aria',
  'perish_song',
  'snarl',
  'roar',
  'overdrive',
]);
const POWDER_MOVES = new Set(['spore', 'sleep_powder', 'rage_powder']);
const HIGH_VALUE_SUPPORT_SPECIES = new Set([
  'amoonguss',
  'whimsicott',
  'indeedee_f',
  'indeedee_m',
  'farigiraf',
  'grimmsnarl',
  'sinistcha',
  'pelipper',
  'torkoal',
  'clefable',
  'maushold',
  'sableye',
]);

function isAlive(mon: ActivePokemonState | undefined): mon is ActivePokemonState {
  return Boolean(mon && !mon.isFainted && mon.currentHp > 0);
}

function getMonTypes(mon: ActivePokemonState): PokemonType[] {
  return mon.activeTypes && mon.activeTypes.length > 0 ? mon.activeTypes : mon.species.types;
}

function getStageMultiplier(stage: number): number {
  const clamped = Math.max(-6, Math.min(6, stage || 0));
  return clamped >= 0 ? (2 + clamped) / 2 : 2 / (2 - clamped);
}

function getMatchingMegaForm(mon: ActivePokemonState): MegaForm | null {
  if (mon.isMegaEvolved || !mon.species.megaForm) return null;
  const forms = Array.isArray(mon.species.megaForm) ? mon.species.megaForm : [mon.species.megaForm];
  return forms.find((mf) => mf.megaStoneId === mon.item) || null;
}

function isMonGrounded(mon: ActivePokemonState): boolean {
  const types = getMonTypes(mon);
  if (types.includes('Flying')) return false;
  if (mon.ability === 'Levitate') return false;
  if (mon.item === 'air_balloon' && !mon.itemConsumed) return false;
  return true;
}

function getEffectiveMoveType(
  move: Move,
  attacker: ActivePokemonState,
  field: BattleFieldConditions
): PokemonType {
  if (move.id === 'weather_ball') {
    if (field.weather === 'Rain') return 'Water';
    if (field.weather === 'Sun') return 'Fire';
    if (field.weather === 'Snow') return 'Ice';
    if (field.weather === 'Sandstorm') return 'Rock';
  }
  if (move.type === 'Normal') {
    if (attacker.ability === 'Pixilate') return 'Fairy';
    if (attacker.ability === 'Aerilate') return 'Flying';
  }
  if (attacker.ability === 'Liquid Voice' && SOUND_MOVES.has(move.id)) {
    return 'Water';
  }
  return move.type;
}

function getEffectiveTypeMultiplier(
  move: Move,
  moveType: PokemonType,
  attacker: ActivePokemonState,
  defender: ActivePokemonState
): number {
  const defTypes = getMonTypes(defender);
  let eff = getTypeEffectiveness(moveType, defTypes);
  if (eff === 0) return 0;

  // Ability & item immunities (unless Mold Breaker)
  if (attacker.ability !== 'Mold Breaker') {
    if (moveType === 'Ground' && (!isMonGrounded(defender) || defender.ability === 'Earth Eater')) return 0;
    if (
      moveType === 'Water' &&
      (defender.ability === 'Water Absorb' ||
        defender.ability === 'Storm Drain' ||
        defender.ability === 'Dry Skin')
    ) {
      return 0;
    }
    if (
      moveType === 'Electric' &&
      (defender.ability === 'Volt Absorb' ||
        defender.ability === 'Lightning Rod' ||
        defender.ability === 'Motor Drive')
    ) {
      return 0;
    }
    if (
      moveType === 'Fire' &&
      (defender.ability === 'Flash Fire' || defender.ability === 'Well-Baked Body')
    ) {
      return 0;
    }
    if (moveType === 'Grass' && defender.ability === 'Sap Sipper') return 0;
    if (moveType === 'Fire' && (defender.ability === 'Thick Fat' || defender.ability === 'Heatproof')) {
      eff *= 0.5;
    }
    if (moveType === 'Ice' && defender.ability === 'Thick Fat') {
      eff *= 0.5;
    }
  }

  // Scrappy bypasses Ghost immunity for Normal/Fighting
  if (attacker.ability === 'Scrappy' && (moveType === 'Normal' || moveType === 'Fighting') && defTypes.includes('Ghost')) {
    const nonGhostTypes = defTypes.filter((t) => t !== 'Ghost');
    eff = nonGhostTypes.length > 0 ? getTypeEffectiveness(moveType, nonGhostTypes) : 1;
  }

  // Wonder Guard / Soundproof / etc. not needed if absent, keep accurate to engine
  if (move.category === 'Status' && defender.ability === 'Good as Gold') {
    return 0;
  }

  return eff;
}

function getMovePriority(
  move: Move,
  attacker: ActivePokemonState,
  field: BattleFieldConditions
): number {
  let priority = move.priority || 0;
  if (move.id === 'grassy_glide' && field.terrain === 'Grassy' && isMonGrounded(attacker)) {
    priority = 1;
  }
  if (attacker.ability === 'Prankster' && move.category === 'Status') {
    priority += 1;
  }
  if (attacker.ability === 'Gale Wings' && move.type === 'Flying' && attacker.currentHp >= attacker.maxStats.hp) {
    priority += 1;
  }
  return priority;
}

function isPriorityBlocked(
  priority: number,
  defender: ActivePokemonState,
  allLivingFoes: ActivePokemonState[],
  field: BattleFieldConditions
): boolean {
  if (priority <= 0) return false;
  if (field.terrain === 'Psychic' && isMonGrounded(defender)) return true;
  if (allLivingFoes.some((f) => f.ability === 'Armor Tail' || f.ability === 'Queenly Majesty')) {
    return true;
  }
  return false;
}

function getEffectiveSpeedEstimate(
  mon: ActivePokemonState,
  isCpuSide: boolean,
  field: BattleFieldConditions
): number {
  let speed = mon.maxStats.speed * getStageMultiplier(mon.statStages.speed);
  if (mon.status === 'Paralysis') speed *= 0.5;
  if (mon.item === 'choice_scarf' && !mon.itemConsumed) speed *= 1.5;
  if (field.weather === 'Rain' && mon.ability === 'Swift Swim') speed *= 2;
  if (field.weather === 'Sun' && mon.ability === 'Chlorophyll') speed *= 2;
  if (field.weather === 'Sandstorm' && mon.ability === 'Sand Rush') speed *= 2;
  const hasTailwind = isCpuSide
    ? Boolean(field.tailwindTeam2 && field.tailwindTeam2 > 0)
    : Boolean(field.tailwindTeam1 && field.tailwindTeam1 > 0);
  if (hasTailwind) speed *= 2;
  return speed;
}

function isAllyBeneficialAbsorb(moveType: PokemonType, ally: ActivePokemonState): boolean {
  if (
    moveType === 'Water' &&
    (ally.ability === 'Water Absorb' || ally.ability === 'Storm Drain' || ally.ability === 'Dry Skin')
  ) {
    return true;
  }
  if (
    moveType === 'Electric' &&
    (ally.ability === 'Volt Absorb' || ally.ability === 'Lightning Rod' || ally.ability === 'Motor Drive')
  ) {
    return true;
  }
  if (moveType === 'Fire' && (ally.ability === 'Flash Fire' || ally.ability === 'Well-Baked Body')) {
    return true;
  }
  if (moveType === 'Ground' && ally.ability === 'Earth Eater') {
    return true;
  }
  if (moveType === 'Grass' && ally.ability === 'Sap Sipper') {
    return true;
  }
  return false;
}

function getUsableMoves(mon: ActivePokemonState): { move: Move; currentPp: number }[] {
  let pool = mon.moves.filter((m) => !getMoveRestriction(mon, m.move.id).blocked);

  // Throat Chop blocks Sound moves
  if (mon.throatChopTurns && mon.throatChopTurns > 0) {
    const nonSound = pool.filter((m) => !SOUND_MOVES.has(m.move.id));
    if (nonSound.length > 0) pool = nonSound;
  }

  return pool.length > 0 ? pool : mon.moves.slice(0, 1);
}

function estimateSingleTargetDamageFraction(
  move: Move,
  attacker: ActivePokemonState,
  defender: ActivePokemonState,
  field: BattleFieldConditions,
  isSpreadWithMultiFoes: boolean,
  cpuFaintedCount: number,
  willMega: MegaForm | null,
  defenderIsHost = true
): { maxHpFraction: number; currentHpFraction: number; eff: number } {
  const effectiveAttacker: ActivePokemonState = willMega
    ? {
        ...attacker,
        ability: willMega.megaAbility,
        activeTypes: willMega.megaTypes || attacker.species.types,
        maxStats: {
          ...attacker.maxStats,
          attack: Math.round(attacker.maxStats.attack * (willMega.megaBaseStats.attack / Math.max(1, attacker.species.baseStats.attack))),
          spAtk: Math.round(attacker.maxStats.spAtk * (willMega.megaBaseStats.spAtk / Math.max(1, attacker.species.baseStats.spAtk))),
          speed: Math.round(attacker.maxStats.speed * (willMega.megaBaseStats.speed / Math.max(1, attacker.species.baseStats.speed))),
        },
      }
    : attacker;

  const moveType = getEffectiveMoveType(move, effectiveAttacker, field);
  const eff = getEffectiveTypeMultiplier(move, moveType, effectiveAttacker, defender);
  if (eff === 0) {
    return { maxHpFraction: 0, currentHpFraction: 0, eff: 0 };
  }

  let power = move.power || 0;
  if (move.id === 'eruption') {
    power = Math.max(15, Math.round(150 * (attacker.currentHp / Math.max(1, attacker.maxStats.hp))));
  } else if (move.id === 'weather_ball' && field.weather && field.weather !== 'Clear') {
    power = 100;
  } else if (move.id === 'last_respects') {
    power = 50 + cpuFaintedCount * 50;
  } else if (move.id === 'dragon_darts' || move.id === 'dual_wingbeat' || move.id === 'twin_beam') {
    power *= 2;
  } else if (move.id === 'triple_axel') {
    power = 100;
  } else if (move.id === 'population_bomb') {
    power = 160;
  } else if (move.id === 'water_shuriken') {
    power = 52;
  } else if (move.id === 'expanding_force' && field.terrain === 'Psychic' && isMonGrounded(effectiveAttacker)) {
    power = Math.round(power * 1.5);
  } else if (move.id === 'electro_shot' && field.weather !== 'Rain') {
    // 2-turn charge outside Rain reduces immediate value
    power = Math.round(power * 0.55);
  } else if (move.requiresCharge && !(move.id === 'solar_beam' && field.weather === 'Sun')) {
    power = Math.round(power * 0.55);
  }

  if (power <= 0) {
    return { maxHpFraction: 0, currentHpFraction: 0, eff };
  }

  // Ability move power bonuses
  if (effectiveAttacker.ability === 'Technician' && move.power > 0 && move.power <= 60) {
    power *= 1.5;
  }
  if ((effectiveAttacker.ability === 'Pixilate' || effectiveAttacker.ability === 'Aerilate') && move.type === 'Normal') {
    power *= 1.2;
  }
  if (effectiveAttacker.ability === 'Iron Fist' && /punch|hammer/i.test(move.id)) {
    power *= 1.2;
  }
  if (effectiveAttacker.ability === 'Sharpness' && /slash|blade|sword|cut|cleave|axe/i.test(move.id)) {
    power *= 1.5;
  }
  if (effectiveAttacker.ability === 'Tough Claws' && move.category === 'Physical') {
    power *= 1.3;
  }

  const isPhysical = move.category === 'Physical';
  let atkStat: number;
  let defStat: number;
  if (move.id === 'body_press') {
    atkStat = effectiveAttacker.maxStats.defense * getStageMultiplier(attacker.statStages.defense);
    defStat = defender.maxStats.defense * getStageMultiplier(defender.statStages.defense);
  } else if (move.id === 'foul_play') {
    atkStat = defender.maxStats.attack * getStageMultiplier(defender.statStages.attack);
    defStat = defender.maxStats.defense * getStageMultiplier(defender.statStages.defense);
  } else if (move.id === 'psyshock') {
    atkStat = effectiveAttacker.maxStats.spAtk * getStageMultiplier(attacker.statStages.spAtk);
    defStat = defender.maxStats.defense * getStageMultiplier(defender.statStages.defense);
  } else if (isPhysical) {
    atkStat = effectiveAttacker.maxStats.attack * getStageMultiplier(attacker.statStages.attack);
    defStat = defender.maxStats.defense * getStageMultiplier(defender.statStages.defense);
  } else {
    atkStat = effectiveAttacker.maxStats.spAtk * getStageMultiplier(attacker.statStages.spAtk);
    defStat = defender.maxStats.spDef * getStageMultiplier(defender.statStages.spDef);
  }

  // Level 50 base damage formula
  let dmg = ((22 * power * (atkStat / Math.max(1, defStat))) / 50 + 2) * eff;

  // STAB
  const atkTypes = getMonTypes(effectiveAttacker);
  if (atkTypes.includes(moveType)) {
    dmg *= effectiveAttacker.ability === 'Adaptability' ? 2.0 : 1.5;
  }

  // Burn penalty for physical attacks
  if (isPhysical && attacker.status === 'Burn') {
    dmg *= 0.5;
  }

  // Weather modifiers
  if (field.weather === 'Rain') {
    if (moveType === 'Water') dmg *= 1.5;
    if (moveType === 'Fire') dmg *= 0.5;
  } else if (field.weather === 'Sun') {
    if (moveType === 'Fire') dmg *= 1.5;
    if (moveType === 'Water') dmg *= 0.5;
  } else if (field.weather === 'Sandstorm' && !isPhysical && getMonTypes(defender).includes('Rock')) {
    dmg *= 0.67;
  } else if (field.weather === 'Snow' && isPhysical && getMonTypes(defender).includes('Ice')) {
    dmg *= 0.67;
  }

  // Terrain modifiers
  if (field.terrain === 'Grassy' && moveType === 'Grass' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Psychic' && moveType === 'Psychic' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Electric' && moveType === 'Electric' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Misty' && moveType === 'Dragon' && isMonGrounded(defender)) dmg *= 0.5;

  // Screens on defending side
  const hasReflect = defenderIsHost
    ? Boolean((field.reflectTeam1 && field.reflectTeam1 > 0) || (field.auroraVeilTeam1 && field.auroraVeilTeam1 > 0))
    : Boolean((field.reflectTeam2 && field.reflectTeam2 > 0) || (field.auroraVeilTeam2 && field.auroraVeilTeam2 > 0));
  const hasLightScreen = defenderIsHost
    ? Boolean((field.lightScreenTeam1 && field.lightScreenTeam1 > 0) || (field.auroraVeilTeam1 && field.auroraVeilTeam1 > 0))
    : Boolean((field.lightScreenTeam2 && field.lightScreenTeam2 > 0) || (field.auroraVeilTeam2 && field.auroraVeilTeam2 > 0));
  if (isPhysical && hasReflect && effectiveAttacker.ability !== 'Infiltrator') dmg *= 0.67;
  if (!isPhysical && hasLightScreen && effectiveAttacker.ability !== 'Infiltrator') dmg *= 0.67;

  // Item damage & defensive stat boosts
  if (!attacker.itemConsumed) {
    if (attacker.item === 'life_orb') dmg *= 1.3;
    if (attacker.item === 'expert_belt' && eff > 1) dmg *= 1.2;
    if (attacker.item === 'choice_band' && isPhysical) dmg *= 1.5;
    if (attacker.item === 'choice_specs' && !isPhysical) dmg *= 1.5;
  }
  if (!defender.itemConsumed && defender.item === 'assault_vest' && !isPhysical && move.id !== 'psyshock') {
    dmg /= 1.5;
  }

  // Doubles spread penalty
  if (isSpreadWithMultiFoes) dmg *= 0.75;

  // Glaive Rush vulnerability
  if (defender.isGlaiveRushVulnerable) dmg *= 2;

  // Multiscale / Disguise estimate
  if (defender.ability === 'Multiscale' && defender.currentHp >= defender.maxStats.hp) dmg *= 0.5;
  if (defender.ability === 'Disguise' && !defender.isDisguiseBusted) dmg *= 0.15;

  // Accuracy weighting (factor in Rain Hurricane / Snow Blizzard)
  let acc = move.accuracy || 100;
  if (move.id === 'hurricane' && field.weather === 'Rain') acc = 100;
  if (move.id === 'blizzard' && field.weather === 'Snow') acc = 100;
  if (effectiveAttacker.ability === 'No Guard') acc = 100;
  const accFactor = Math.min(1, Math.max(0.4, acc / 100));
  dmg *= accFactor;

  return {
    maxHpFraction: dmg / Math.max(1, defender.maxStats.hp),
    currentHpFraction: dmg / Math.max(1, defender.currentHp),
    eff,
  };
}

function estimateIncomingThreat(
  mon: ActivePokemonState,
  livingFoes: ActivePokemonState[]
): number {
  const myTypes = getMonTypes(mon);
  let maxThreat = 0;

  for (const foe of livingFoes) {
    if (foe.status === 'Sleep' || foe.status === 'Freeze') continue;
    const foeTypes = getMonTypes(foe);
    const foeOffense = Math.max(
      foe.maxStats.attack * getStageMultiplier(foe.statStages.attack),
      foe.maxStats.spAtk * getStageMultiplier(foe.statStages.spAtk)
    );
    const myBulk = Math.min(
      mon.maxStats.defense * getStageMultiplier(mon.statStages.defense),
      mon.maxStats.spDef * getStageMultiplier(mon.statStages.spDef)
    );

    let bestEff = 1;
    // Check foe's known STAB types + actual moves
    for (const ft of foeTypes) {
      const e = getTypeEffectiveness(ft, myTypes);
      if (e > bestEff) bestEff = e;
    }
    for (const fm of foe.moves) {
      if (fm.move.category !== 'Status' && fm.move.power > 0) {
        const e = getTypeEffectiveness(fm.move.type, myTypes);
        if (e > bestEff) bestEff = e;
      }
    }

    const threat = bestEff * (foeOffense / Math.max(1, myBulk));
    if (threat > maxThreat) maxThreat = threat;
  }

  return maxThreat;
}

/**
 * Generates CPU turn actions for all living active CPU Pokémon.
 * - 'casual': valid move selection with light randomness and basic dead-move avoidance.
 * - 'smart': full tactical Reg M-C Meta AI with type effectiveness, STAB, stat matchups,
 *   Turn-1 Fake Out, threat-aware Protect, safe setup, smart 1-per-team Mega Evolution,
 *   and Doubles focus-fire / anti-overkill target selection.
 */
export function chooseCpuTurnActions(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  difficulty: CpuDifficulty;
  isCpuHost?: boolean;
  deterministic?: boolean;
}): BattleAction[] {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    fieldConditions,
    format,
    difficulty,
    isCpuHost = false,
    deterministic = false,
  } = params;

  if (difficulty === 'master') {
    return chooseNeuralTurnActions({
      cpuTeam,
      cpuActiveIndices,
      playerTeam,
      playerActiveIndices,
      fieldConditions,
      format,
      isCpuHost,
      deterministic,
    });
  }

  if (difficulty === 'champion') {
    return chooseChampionTurnActions({
      cpuTeam,
      cpuActiveIndices,
      playerTeam,
      playerActiveIndices,
      fieldConditions,
      format,
      isCpuHost,
    });
  }

  const aliveCpuActive = cpuActiveIndices.filter((idx) => isAlive(cpuTeam[idx]));
  const alivePlayerActive = playerActiveIndices.filter((idx) => isAlive(playerTeam[idx]));

  if (aliveCpuActive.length === 0) return [];

  const livingFoes = alivePlayerActive.map((idx) => playerTeam[idx]);
  const teamAlreadyMegaEvolved = cpuTeam.some((p) => p.isMegaEvolved);
  let megaQueuedThisTurn = false;

  // --- CASUAL DIFFICULTY ---
  if (difficulty === 'casual') {
    return aliveCpuActive.map((cpuTeamIdx, alivePos) => {
      const mon = cpuTeam[cpuTeamIdx];
      const usable = getUsableMoves(mon);

      // Light filtering so Casual AI doesn't repeatedly fail Fake Out or double-Protect
      const protectRate = getProtectSuccessRate(mon.consecutiveProtectCount);
      const sensible = usable.filter((m) => {
        if (getMoveRestriction(mon, m.move.id).blocked) return false;
        if ((m.move.id === 'fake_out' || m.move.id === 'first_impression') && (mon.turnsOnField || 1) > 1) {
          return false;
        }
        if (
          (PROTECT_MOVES.has(m.move.id) || m.move.id === 'wide_guard' || m.move.id === 'quick_guard') &&
          (protectRate < 1 || mon.lastUsedMoveId === m.move.id)
        ) {
          return false;
        }
        return true;
      });
      const pool = sensible.length > 0 ? sensible : usable;

      // Slight preference toward attacking moves (75%) when available
      const attacks = pool.filter((m) => m.move.category !== 'Status');
      const pickPool = attacks.length > 0 && Math.random() < 0.75 ? attacks : pool;
      const chosen = pickPool[Math.floor(Math.random() * pickPool.length)] || mon.moves[0];

      const randomFoeTeamIdx =
        alivePlayerActive.length > 0
          ? alivePlayerActive[Math.floor(Math.random() * alivePlayerActive.length)]
          : playerActiveIndices[0];
      const targetSlot = Math.max(0, playerActiveIndices.indexOf(randomFoeTeamIdx));

      let megaEvolve = false;
      if (!teamAlreadyMegaEvolved && !megaQueuedThisTurn && getMatchingMegaForm(mon) && Math.random() < 0.5) {
        megaEvolve = true;
        megaQueuedThisTurn = true;
      }

      return {
        playerId: isCpuHost ? 'host' : 'cpu',
        actorIndex: alivePos,
        type: 'MOVE',
        moveId: chosen.move.id,
        targetSlot,
        megaEvolve,
      };
    });
  }

  // --- SMART META AI DIFFICULTY ---
  const cpuFaintedCount = cpuTeam.filter((p) => p.isFainted || p.currentHp <= 0).length;
  const hasHealthyBench = cpuTeam.some(
    (p, idx) => !cpuActiveIndices.includes(idx) && isAlive(p) && p.currentHp / Math.max(1, p.maxStats.hp) > 0.35
  );

  let protectUsedThisTurn = false;
  const protectingCpuTeamIndices = new Set<number>();
  const fieldControlQueued = new Set<string>();
  const redirectQueued = { active: false };
  const predictedKoPlayerTeamIndices = new Set<number>();

  // Average speeds to inform Trick Room / Tailwind decisions
  const avgCpuSpeed =
    aliveCpuActive.reduce((sum, idx) => sum + getEffectiveSpeedEstimate(cpuTeam[idx], !isCpuHost, fieldConditions), 0) /
    Math.max(1, aliveCpuActive.length);
  const avgPlayerSpeed =
    livingFoes.reduce((sum, f) => sum + getEffectiveSpeedEstimate(f, isCpuHost, fieldConditions), 0) /
    Math.max(1, livingFoes.length);

  return aliveCpuActive.map((cpuTeamIdx, alivePos) => {
    const mon = cpuTeam[cpuTeamIdx];
    const allyTeamIdx = aliveCpuActive.find((idx) => idx !== cpuTeamIdx);
    const allyMon = allyTeamIdx !== undefined ? cpuTeam[allyTeamIdx] : undefined;
    const usable = getUsableMoves(mon);
    const matchingMega = !teamAlreadyMegaEvolved && !megaQueuedThisTurn ? getMatchingMegaForm(mon) : null;
    const myHpRatio = mon.currentHp / Math.max(1, mon.maxStats.hp);
    const threatLevel = estimateIncomingThreat(mon, livingFoes);

    // Check if an opposing lead might Fake Out us on turn 1
    const foeHasTurn1FakeOut = livingFoes.some(
      (f) => (f.turnsOnField || 1) === 1 && f.moves.some((m) => m.move.id === 'fake_out' && m.currentPp > 0)
    );

    let bestScore = -Infinity;
    let bestMoveId = usable[0]?.move.id || mon.moves[0]?.move.id || 'protect';
    let bestTargetSlot =
      alivePlayerActive.length > 0 ? Math.max(0, playerActiveIndices.indexOf(alivePlayerActive[0])) : 0;
    let bestPredictedKoTarget: number | null = null;

    const protectSuccessRate = getProtectSuccessRate(mon.consecutiveProtectCount);

    for (const entry of usable) {
      const move = entry.move;
      if (getMoveRestriction(mon, move.id).blocked) {
        continue;
      }
      const priority = getMovePriority(move, mon, fieldConditions);

      // --- 1. STATUS / UTILITY MOVES ---
      if (move.category === 'Status') {
        let score = 15;
        let chosenTargetSlot =
          alivePlayerActive.length > 0 ? Math.max(0, playerActiveIndices.indexOf(alivePlayerActive[0])) : 0;

        if (PROTECT_MOVES.has(move.id)) {
          if (protectSuccessRate < 1 || (mon.lastUsedMoveId && PROTECT_MOVES.has(mon.lastUsedMoveId))) {
            const effectiveRate = protectSuccessRate < 1 ? protectSuccessRate : 1 / 3;
            score = Math.round(30 * effectiveRate - 220 * (1 - effectiveRate));
          } else {
            score = 12;
            if (myHpRatio < 0.4 && threatLevel >= 1.2) score += 78;
            else if (myHpRatio < 0.55 && threatLevel >= 1.8) score += 72;
            else if (threatLevel >= 2.6) score += 68;
            if (format === 'Doubles' && foeHasTurn1FakeOut && (mon.turnsOnField || 1) === 1 && myHpRatio > 0.7) {
              score += 36;
            }
            if (format === 'Doubles' && allyMon) score += 12;
            if (protectUsedThisTurn) score -= 65;
            if (format === 'Singles' && myHpRatio > 0.45 && mon.item !== 'leftovers') score -= 25;
          }
        } else if (move.id === 'wide_guard') {
          if (format !== 'Doubles') {
            score = -200;
          } else {
            const foeHasSpread = livingFoes.some((f) =>
              f.moves.some(
                (m) =>
                  m.move.target === 'SpreadEnemies' ||
                  m.move.target === 'AllAdjacent' ||
                  ALL_ADJACENT_MOVE_IDS.has(m.move.id)
              )
            );
            score = foeHasSpread ? 78 : 5;
            if (protectSuccessRate < 1) {
              score = Math.round(score * protectSuccessRate - 180 * (1 - protectSuccessRate));
            }
          }
        } else if (move.id === 'quick_guard') {
          const foeHasPriority = livingFoes.some((f) =>
            f.moves.some((m) => m.currentPp > 0 && getMovePriority(m.move, f, fieldConditions) > 0)
          );
          score = foeHasPriority ? 72 : -20;
          if (protectSuccessRate < 1) {
            score = Math.round(score * protectSuccessRate - 180 * (1 - protectSuccessRate));
          }
        } else if (move.id === 'tailwind') {
          const myTw = isCpuHost ? fieldConditions.tailwindTeam1 : fieldConditions.tailwindTeam2;
          const alreadyUp = Boolean(myTw && myTw > 0);
          const inTrickRoom = Boolean(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);
          if (alreadyUp || fieldControlQueued.has('tailwind') || inTrickRoom) {
            score = -220;
          } else {
            score = 122;
            if (mon.ability === 'Prankster' || mon.ability === 'Gale Wings') score += 18;
            if (avgCpuSpeed < avgPlayerSpeed) score += 16;
          }
        } else if (move.id === 'trick_room') {
          const trActive = Boolean(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);
          if (fieldControlQueued.has('trick_room')) {
            score = -260;
          } else if (!trActive && avgCpuSpeed < avgPlayerSpeed * 0.95) {
            score = 148;
            if (redirectQueued.active) score += 15;
          } else if (trActive && avgCpuSpeed > avgPlayerSpeed * 1.1) {
            score = 110; // Reverse opponent's Trick Room
          } else {
            score = -250; // Never cancel own Trick Room or set it when faster
          }
        } else if (move.id === 'follow_me' || move.id === 'rage_powder') {
          if (format !== 'Doubles' || !allyMon || redirectQueued.active) {
            score = -200;
          } else {
            const allySettingUp =
              allyMon.moves.some((m) => m.move.id === 'trick_room' || SETUP_MOVES.has(m.move.id)) &&
              !(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);
            score = myHpRatio > 0.35 ? (allySettingUp ? 115 : 88) : 35;
          }
        } else if (move.id === 'helping_hand') {
          if (format !== 'Doubles' || !allyMon) {
            score = -200;
          } else {
            score = 72;
          }
        } else if (SETUP_MOVES.has(move.id)) {
          const primaryStage =
            move.id === 'nasty_plot' || move.id === 'quiver_dance' || move.id === 'calm_mind'
              ? mon.statStages.spAtk
              : move.id === 'iron_defense'
                ? mon.statStages.defense
                : mon.statStages.attack;
          if (primaryStage >= 2) {
            score = -60;
          } else if (myHpRatio < 0.5 || (threatLevel >= 2.0 && !redirectQueued.active)) {
            score = -35;
          } else {
            const foeDisabled = livingFoes.some((f) => f.status === 'Sleep' || f.status === 'Freeze');
            score = 92 + (myHpRatio > 0.78 ? 14 : 0) + (redirectQueued.active ? 22 : 0) + (foeDisabled ? 18 : 0);
            if (threatLevel >= 1.5 && !redirectQueued.active) score -= 24;
          }
        } else if (HEAL_MOVES.has(move.id)) {
          if (move.id === 'life_dew' && allyMon) {
            const allyHpRatio = allyMon.currentHp / Math.max(1, allyMon.maxStats.hp);
            score = myHpRatio < 0.6 || allyHpRatio < 0.6 ? 98 : -40;
          } else {
            score = myHpRatio < 0.5 ? 108 : myHpRatio < 0.68 ? 62 : -60;
          }
        } else if (move.id === 'reflect' || move.id === 'light_screen' || move.id === 'aurora_veil') {
          const myRef = isCpuHost ? fieldConditions.reflectTeam1 : fieldConditions.reflectTeam2;
          const myLS = isCpuHost ? fieldConditions.lightScreenTeam1 : fieldConditions.lightScreenTeam2;
          const myAV = isCpuHost ? fieldConditions.auroraVeilTeam1 : fieldConditions.auroraVeilTeam2;
          const alreadyUp =
            (move.id === 'reflect' && Boolean(myRef && myRef > 0)) ||
            (move.id === 'light_screen' && Boolean(myLS && myLS > 0)) ||
            (move.id === 'aurora_veil' &&
              (Boolean(myAV && myAV > 0) ||
                fieldConditions.weather !== 'Snow'));
          score = alreadyUp ? -200 : 108;
        } else if (move.id === 'parting_shot') {
          if (!hasHealthyBench) {
            score = -120;
          } else {
            let bestPsScore = -120;
            for (const fTeamIdx of alivePlayerActive) {
              const foe = playerTeam[fTeamIdx];
              if (foe.ability === 'Good as Gold' || foe.item === 'clear_amulet') continue;
              if (foe.ability === 'Defiant' || foe.ability === 'Competitive') continue;
              if (mon.ability === 'Prankster' && getMonTypes(foe).includes('Dark')) continue;
              const s = 76 + (myHpRatio < 0.6 ? 18 : 0);
              if (s > bestPsScore) {
                bestPsScore = s;
                chosenTargetSlot = Math.max(0, playerActiveIndices.indexOf(fTeamIdx));
              }
            }
            score = bestPsScore;
          }
        } else if (move.id === 'taunt') {
          let bestTauntScore = -80;
          for (const fTeamIdx of alivePlayerActive) {
            const foe = playerTeam[fTeamIdx];
            if ((foe.tauntTurns && foe.tauntTurns > 0) || foe.ability === 'Good as Gold') continue;
            if (mon.ability === 'Prankster' && getMonTypes(foe).includes('Dark')) continue;
            const isSupport =
              HIGH_VALUE_SUPPORT_SPECIES.has(foe.species.id) ||
              foe.moves.filter((m) => m.move.category === 'Status').length >= 2;
            const s = isSupport ? 96 : 20;
            if (s > bestTauntScore) {
              bestTauntScore = s;
              chosenTargetSlot = Math.max(0, playerActiveIndices.indexOf(fTeamIdx));
            }
          }
          score = bestTauntScore;
        } else if (move.statusEffect || move.id === 'spore' || move.id === 'sleep_powder' || move.id === 'will_o_wisp' || move.id === 'thunder_wave') {
          let bestStatusScore = -120;
          for (const fTeamIdx of alivePlayerActive) {
            const foe = playerTeam[fTeamIdx];
            if (foe.status || foe.ability === 'Good as Gold') continue;
            if (fieldConditions.terrain === 'Misty' && isMonGrounded(foe)) continue;
            if (mon.ability === 'Prankster' && getMonTypes(foe).includes('Dark')) continue;
            const foeTypes = getMonTypes(foe);
            if (POWDER_MOVES.has(move.id) && foeTypes.includes('Grass')) continue;
            if (move.statusEffect === 'Burn' && foeTypes.includes('Fire')) continue;
            if (move.statusEffect === 'Paralysis' && (foeTypes.includes('Electric') || foeTypes.includes('Ground'))) continue;
            if (move.statusEffect === 'Poison' && (foeTypes.includes('Steel') || foeTypes.includes('Poison'))) continue;

            let s = 70;
            if (move.statusEffect === 'Sleep') {
              s = move.accuracy >= 95 ? 124 : 88;
            } else if (move.statusEffect === 'Burn') {
              s = foe.maxStats.attack >= foe.maxStats.spAtk ? 96 : 45;
            } else if (move.statusEffect === 'Paralysis') {
              s = !(fieldConditions.trickRoom && fieldConditions.trickRoom > 0) ? 84 : 20;
            }
            if (s > bestStatusScore) {
              bestStatusScore = s;
              chosenTargetSlot = Math.max(0, playerActiveIndices.indexOf(fTeamIdx));
            }
          }
          score = bestStatusScore;
        }

        if (!deterministic) score += Math.random() * 6;
        if (score > bestScore) {
          bestScore = score;
          bestMoveId = move.id;
          bestTargetSlot = chosenTargetSlot;
          bestPredictedKoTarget = null;
        }
        continue;
      }

      // --- 2. DAMAGING MOVES ---
      // Fake Out / First Impression turn-1 gate
      if ((move.id === 'fake_out' || move.id === 'first_impression') && (mon.turnsOnField || 1) > 1) {
        const failScore = -900;
        if (failScore > bestScore) {
          bestScore = failScore;
          bestMoveId = move.id;
        }
        continue;
      }

      const isAllAdjacent = move.target === 'AllAdjacent' || ALL_ADJACENT_MOVE_IDS.has(move.id);
      const isSpread =
        move.target === 'SpreadEnemies' ||
        isAllAdjacent ||
        (move.id === 'expanding_force' && fieldConditions.terrain === 'Psychic' && isMonGrounded(mon));

      if (isSpread && format === 'Doubles' && livingFoes.length > 0) {
        let totalScore = 0;
        let hitAny = false;
        let anyKo = false;

        for (const fTeamIdx of alivePlayerActive) {
          const foe = playerTeam[fTeamIdx];
          if (isPriorityBlocked(priority, foe, livingFoes, fieldConditions)) continue;
          const est = estimateSingleTargetDamageFraction(
            move,
            mon,
            foe,
            fieldConditions,
            livingFoes.length > 1,
            cpuFaintedCount,
            matchingMega,
            !isCpuHost
          );
          if (est.eff > 0) {
            hitAny = true;
            let foeScore = Math.min(130, est.maxHpFraction * 115);
            if (est.currentHpFraction >= 1.0) {
              foeScore += 75;
              anyKo = true;
            } else {
              foeScore += 18 * (1 - foe.currentHp / Math.max(1, foe.maxStats.hp));
            }
            totalScore += foeScore;
          }
        }

        if (!hitAny) {
          totalScore = -450;
        } else {
          // Friendly-fire penalty for AllAdjacent moves (Earthquake, Surf, Discharge, etc.) vs active ally
          if (isAllAdjacent && allyMon) {
            const moveType = getEffectiveMoveType(move, mon, fieldConditions);
            const allyIsProtecting = Boolean(
              allyMon.isProtecting || (allyTeamIdx !== undefined && protectingCpuTeamIndices.has(allyTeamIdx))
            );
            const allyImmuneByTelepathy = allyMon.ability === 'Telepathy' && mon.ability !== 'Mold Breaker';
            const allyEff = allyImmuneByTelepathy
              ? 0
              : getEffectiveTypeMultiplier(move, moveType, mon, allyMon);

            if (allyEff === 0) {
              if (!allyIsProtecting && mon.ability !== 'Mold Breaker' && isAllyBeneficialAbsorb(moveType, allyMon)) {
                totalScore += 15;
              }
            } else if (!allyIsProtecting) {
              const allyEst = estimateSingleTargetDamageFraction(
                move,
                mon,
                allyMon,
                fieldConditions,
                true,
                cpuFaintedCount,
                matchingMega,
                isCpuHost
              );
              let friendlyFirePenalty = Math.min(180, allyEst.maxHpFraction * 135) + 25 * allyEff;
              if (allyEst.currentHpFraction >= 1.0) {
                friendlyFirePenalty += 120;
              } else if (allyEst.maxHpFraction >= 0.4) {
                friendlyFirePenalty += 45;
              }
              totalScore -= friendlyFirePenalty;
            }
          }
          if (anyKo && priority > 0) totalScore += 24;
        }

        if (!deterministic) totalScore += Math.random() * 6;
        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestMoveId = move.id;
          bestTargetSlot = Math.max(0, playerActiveIndices.indexOf(alivePlayerActive[0]));
          bestPredictedKoTarget = null;
        }
        continue;
      }

      // Single-target damaging move: evaluate against each living player active mon
      for (const fTeamIdx of alivePlayerActive) {
        const foe = playerTeam[fTeamIdx];
        const tSlot = Math.max(0, playerActiveIndices.indexOf(fTeamIdx));

        // Priority block check (Psychic Terrain, Armor Tail, Queenly Majesty)
        if (isPriorityBlocked(priority, foe, livingFoes, fieldConditions)) {
          const blockedScore = -450;
          if (blockedScore > bestScore) {
            bestScore = blockedScore;
            bestMoveId = move.id;
            bestTargetSlot = tSlot;
            bestPredictedKoTarget = null;
          }
          continue;
        }

        const est = estimateSingleTargetDamageFraction(
          move,
          mon,
          foe,
          fieldConditions,
          false,
          cpuFaintedCount,
          matchingMega,
          !isCpuHost
        );

        let score: number;
        let predictsKo = false;

        if (est.eff === 0) {
          score = -500;
        } else if (move.id === 'fake_out') {
          // Turn 1 Fake Out tactical priority!
          if (foe.ability === 'Inner Focus') {
            score = 10;
          } else {
            const isPriorityDisruptTarget =
              HIGH_VALUE_SUPPORT_SPECIES.has(foe.species.id) ||
              foe.moves.some((m) => m.move.id === 'trick_room' || m.move.id === 'tailwind');
            score = (format === 'Doubles' ? 132 : 96) + (isPriorityDisruptTarget ? 22 : 0) + est.maxHpFraction * 20;
          }
        } else {
          score = Math.min(135, est.maxHpFraction * 120);

          // Super-effective & STAB clarity bonus
          if (est.eff >= 2) score += 14;
          if (est.eff >= 4) score += 12;

          // Predicted KO bonus + priority finish bonus
          if (est.currentHpFraction >= 1.0) {
            predictsKo = true;
            score += 85;
            if (priority > 0) score += 28;
          } else {
            // Focus low-HP threats in Doubles
            const missingHpRatio = 1 - foe.currentHp / Math.max(1, foe.maxStats.hp);
            score += 26 * missingHpRatio;
            if (priority > 0 && myHpRatio < 0.35) score += 20;
          }

          // Anti-overkill coordination in Doubles: if partner already predicted to KO this foe, prefer the other target
          if (
            format === 'Doubles' &&
            alivePlayerActive.length > 1 &&
            predictedKoPlayerTeamIndices.has(fTeamIdx)
          ) {
            score -= 55;
          }

          // Secondary effect bonuses (Flinch, Stat drops, Pivot U-turn, Drain)
          if (move.drainPercent && myHpRatio < 0.75) score += 14;
          if (move.flinchChance && move.flinchChance >= 20) score += 8;
          if (move.recoilPercent && myHpRatio < 0.25 && !predictsKo) score -= 18;
          if (move.requiresRecharge && !predictsKo) score -= 28;
          if (move.id === 'draco_meteor' && mon.statStages.spAtk <= -2 && !predictsKo) score -= 35;
          if (move.id === 'sucker_punch' && HIGH_VALUE_SUPPORT_SPECIES.has(foe.species.id) && !predictsKo) {
            score -= 18;
          }
        }

        if (!deterministic) score += Math.random() * 6;
        if (score > bestScore) {
          bestScore = score;
          bestMoveId = move.id;
          bestTargetSlot = tSlot;
          bestPredictedKoTarget = predictsKo && est.currentHpFraction >= 1.15 ? fTeamIdx : null;
        }
      }
    }

    // Record Doubles coordination flags for the second active slot
    if (PROTECT_MOVES.has(bestMoveId)) {
      protectUsedThisTurn = true;
      protectingCpuTeamIndices.add(cpuTeamIdx);
    }
    if (bestMoveId === 'tailwind' || bestMoveId === 'trick_room') fieldControlQueued.add(bestMoveId);
    if (bestMoveId === 'follow_me' || bestMoveId === 'rage_powder') redirectQueued.active = true;
    if (bestPredictedKoTarget !== null) predictedKoPlayerTeamIndices.add(bestPredictedKoTarget);

    // Smart Mega Evolution: strictly 1 per team per battle
    let megaEvolve = false;
    if (matchingMega && !teamAlreadyMegaEvolved && !megaQueuedThisTurn) {
      // Trigger Mega Evolution immediately on active attack/setup/utility turns
      if (!PROTECT_MOVES.has(bestMoveId) || mon.species.id === 'garchomp' || mon.species.id === 'lucario' || mon.species.id === 'swampert') {
        megaEvolve = true;
        megaQueuedThisTurn = true;
      }
    }

    return {
      playerId: isCpuHost ? 'host' : 'cpu',
      actorIndex: alivePos,
      type: 'MOVE',
      moveId: bestMoveId,
      targetSlot: bestTargetSlot,
      megaEvolve,
    };
  });
}

/**
 * Selects the best living bench Pokémon index for the CPU to send out after a faint.
 * Returns -1 if no living bench Pokémon remain.
 */
export function chooseCpuReplacement(params: {
  cpuTeam: ActivePokemonState[];
  cpuActiveIndices: number[];
  playerTeam: ActivePokemonState[];
  playerActiveIndices: number[];
  difficulty: CpuDifficulty;
  fieldConditions?: BattleFieldConditions;
  format?: BattleFormat;
  isCpuHost?: boolean;
}): number {
  const {
    cpuTeam,
    cpuActiveIndices,
    playerTeam,
    playerActiveIndices,
    difficulty,
    fieldConditions,
    format,
    isCpuHost,
  } = params;

  if (difficulty === 'master' || difficulty === 'champion') {
    return chooseNeuralReplacement({
      cpuTeam,
      cpuActiveIndices,
      playerTeam,
      playerActiveIndices,
      fieldConditions,
      format,
      isCpuHost,
    });
  }

  const benchIndices: number[] = [];
  for (let i = 0; i < cpuTeam.length; i++) {
    if (!cpuActiveIndices.includes(i) && isAlive(cpuTeam[i])) {
      benchIndices.push(i);
    }
  }

  if (benchIndices.length === 0) return -1;
  if (benchIndices.length === 1 || difficulty === 'casual') {
    return benchIndices[Math.floor(Math.random() * benchIndices.length)];
  }

  const livingFoes = playerActiveIndices.map((idx) => playerTeam[idx]).filter(isAlive);
  const livingAllies = cpuActiveIndices.map((idx) => cpuTeam[idx]).filter(isAlive);

  let bestIdx = benchIndices[0];
  let bestScore = -Infinity;

  for (const idx of benchIndices) {
    const candidate = cpuTeam[idx];
    const candTypes = getMonTypes(candidate);
    const hpRatio = candidate.currentHp / Math.max(1, candidate.maxStats.hp);
    let score = hpRatio * 24;

    // 1. Offensive matchup vs living foes
    let bestOffEff = 0.5;
    for (const foe of livingFoes) {
      for (const mEntry of candidate.moves) {
        if (mEntry.currentPp <= 0 || mEntry.move.category === 'Status' || mEntry.move.power <= 0) continue;
        const eff = getTypeEffectiveness(mEntry.move.type, getMonTypes(foe));
        const stabBoost = candTypes.includes(mEntry.move.type) ? 1.25 : 1.0;
        const weighted = eff * stabBoost;
        if (weighted > bestOffEff) bestOffEff = weighted;
      }
    }
    score += bestOffEff * 26;

    // 2. Defensive resilience vs living foes' STAB types
    let worstIncomingEff = 0.5;
    for (const foe of livingFoes) {
      for (const fType of getMonTypes(foe)) {
        const eff = getTypeEffectiveness(fType, candTypes);
        if (eff > worstIncomingEff) worstIncomingEff = eff;
      }
    }
    score -= worstIncomingEff * 22;
    if (worstIncomingEff <= 0.5) score += 16;

    // 3. Entrance ability synergy
    if (candidate.ability === 'Intimidate' && livingFoes.some((f) => f.maxStats.attack >= f.maxStats.spAtk)) {
      score += 24;
    }
    if (
      candidate.ability === 'Drizzle' ||
      candidate.ability === 'Drought' ||
      candidate.ability === 'Grassy Surge' ||
      candidate.ability === 'Psychic Surge'
    ) {
      score += 18;
    }
    if (
      candidate.ability === 'Hospitality' &&
      livingAllies.some((a) => a.currentHp / Math.max(1, a.maxStats.hp) < 0.85)
    ) {
      score += 28;
    }

    // 4. Turn-1 Fake Out tempo
    if (candidate.moves.some((m) => m.move.id === 'fake_out' && m.currentPp > 0)) {
      score += 14;
    }

    // 5. Ready-to-Mega bonus if team hasn't Mega Evolved yet
    if (!cpuTeam.some((p) => p.isMegaEvolved) && getMatchingMegaForm(candidate)) {
      score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
