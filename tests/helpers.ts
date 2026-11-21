import type {
  ActivePokemonState,
  Move,
  PokemonSpecies,
  PokemonType,
  StatBlock,
} from '../src/types/pokemon';
import { POKEMON_ROSTER } from '../src/data/pokemonRoster';
import { MOVES_DATABASE } from '../src/data/moves';
import { calculateAllStats } from '../src/engine/statCalc';

export interface ActiveMonOverrides {
  instanceId?: string;
  speciesId?: string;
  species?: PokemonSpecies;
  nickname?: string;
  level?: number;
  item?: string;
  itemConsumed?: boolean;
  ability?: string;
  nature?: string;
  evs?: Partial<StatBlock>;
  maxStats?: Partial<StatBlock>;
  currentHp?: number;
  types?: PokemonType[];
  statStages?: Partial<ActivePokemonState['statStages']>;
  status?: ActivePokemonState['status'];
  moves?: (string | Move)[];
  isFainted?: boolean;
  isMegaEvolved?: boolean;
  isProtecting?: boolean;
  protectType?: ActivePokemonState['protectType'];
  turnsOnField?: number;
}

export function getSpecies(speciesId: string): PokemonSpecies {
  const found = POKEMON_ROSTER.find((s) => s.id === speciesId);
  if (!found) {
    throw new Error(`Test fixture error: unknown speciesId "${speciesId}"`);
  }
  return found;
}

export function getMove(moveId: string): Move {
  const found = MOVES_DATABASE[moveId];
  if (!found) {
    throw new Error(`Test fixture error: unknown moveId "${moveId}"`);
  }
  return found;
}

export function makeActiveMon(overrides: ActiveMonOverrides = {}): ActivePokemonState {
  const species = overrides.species ?? getSpecies(overrides.speciesId ?? 'garchomp');
  const level = overrides.level ?? 50;
  const nature = overrides.nature ?? 'Hardy';
  const evs: StatBlock = {
    hp: overrides.evs?.hp ?? 0,
    attack: overrides.evs?.attack ?? 0,
    defense: overrides.evs?.defense ?? 0,
    spAtk: overrides.evs?.spAtk ?? 0,
    spDef: overrides.evs?.spDef ?? 0,
    speed: overrides.evs?.speed ?? 0,
  };

  const calculated = calculateAllStats(
    {
      id: overrides.instanceId ?? `mon_${species.id}`,
      speciesId: species.id,
      nickname: overrides.nickname ?? species.name,
      level,
      item: overrides.item ?? 'none',
      ability: overrides.ability ?? species.abilities[0],
      nature,
      evs,
      moves: [],
    },
    species
  );

  const maxStats: StatBlock = {
    hp: overrides.maxStats?.hp ?? calculated.hp,
    attack: overrides.maxStats?.attack ?? calculated.attack,
    defense: overrides.maxStats?.defense ?? calculated.defense,
    spAtk: overrides.maxStats?.spAtk ?? calculated.spAtk,
    spDef: overrides.maxStats?.spDef ?? calculated.spDef,
    speed: overrides.maxStats?.speed ?? calculated.speed,
  };

  const moveList = (overrides.moves ?? species.learnset.slice(0, 4)).map((m) => {
    const moveObj = typeof m === 'string' ? getMove(m) : m;
    return { move: moveObj, currentPp: moveObj.maxPp };
  });

  return {
    instanceId: overrides.instanceId ?? `mon_${species.id}`,
    species,
    nickname: overrides.nickname ?? species.name,
    level,
    item: overrides.item ?? 'none',
    itemConsumed: overrides.itemConsumed ?? false,
    ability: overrides.ability ?? species.abilities[0],
    isMegaEvolved: overrides.isMegaEvolved ?? false,
    activeTypes: overrides.types ? [...overrides.types] : undefined,
    maxStats,
    currentHp: overrides.currentHp ?? maxStats.hp,
    originalEvs: evs,
    originalNature: nature,
    statStages: {
      attack: overrides.statStages?.attack ?? 0,
      defense: overrides.statStages?.defense ?? 0,
      spAtk: overrides.statStages?.spAtk ?? 0,
      spDef: overrides.statStages?.spDef ?? 0,
      speed: overrides.statStages?.speed ?? 0,
      accuracy: overrides.statStages?.accuracy ?? 0,
      evasion: overrides.statStages?.evasion ?? 0,
    },
    status: overrides.status,
    moves: moveList,
    isFainted: overrides.isFainted ?? false,
    isProtecting: overrides.isProtecting ?? false,
    protectType: overrides.protectType,
    turnsOnField: overrides.turnsOnField ?? 1,
  };
}
