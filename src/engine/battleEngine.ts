import type { ActivePokemonState, BattleAction, BattleFieldConditions, BattleFormat } from '../types/pokemon';
import { MOVES_DATABASE } from '../data/moves';
import { getTypeEffectiveness } from '../data/typeChart';
import { calculateAllStats, getStatStageMultiplier } from './statCalc';
import { calculateDamage, isGrounded, INTIMIDATE_IMMUNE, type CalcFieldConditions } from './damageCalc';
import { hasSecondaryEffect, makesContact } from '../data/moveFlags';

export const CHOICE_ITEMS = new Set(['choice_band', 'choice_specs', 'choice_scarf']);

export const PROTECT_MOVE_IDS = new Set([
  'protect',
  'detect',
  'spiky_shield',
  'kings_shield',
  'wide_guard',
  'quick_guard'
]);

export const ALL_ADJACENT_MOVE_IDS = new Set([
  'earthquake',
  'surf',
  'discharge',
  'lava_plume',
  'sludge_wave',
  'bulldoze',
  'brutal_swing',
  'explosion'
]);

export const DOUBLES_ALLY_TARGET_MOVES = new Set([
  'pollen_puff',
  'milk_drink',
  'heal_pulse',
  'helping_hand',
  'coaching',
  'after_you'
]);

export const THAWING_MOVE_IDS = new Set([
  'flare_blitz',
  'flame_wheel',
  'sacred_fire',
  'scald',
  'steam_eruption',
  'burn_up',
  'pyro_ball',
  'scorching_sands',
  'matcha_gotcha'
]);

export interface MoveRestriction {
  blocked: boolean;
  reason?: 'choice' | 'assault_vest' | 'taunt' | 'encore' | 'disabled' | 'no_pp';
  label?: string;
}

export function getMoveRestriction(mon: ActivePokemonState, moveId: string): MoveRestriction {
  const moveSlot = mon.moves.find((m) => m.move.id === moveId);
  if (moveSlot && moveSlot.currentPp <= 0) {
    return { blocked: true, reason: 'no_pp', label: '0 PP' };
  }

  const move = moveSlot?.move ?? MOVES_DATABASE[moveId];

  if (!mon.itemConsumed && CHOICE_ITEMS.has(mon.item) && mon.lockedMoveId && mon.lockedMoveId !== moveId) {
    return { blocked: true, reason: 'choice', label: 'CHOICE LOCKED' };
  }

  if (!mon.itemConsumed && mon.item === 'assault_vest' && move?.category === 'Status') {
    return { blocked: true, reason: 'assault_vest', label: 'ASSAULT VEST' };
  }

  if ((mon.tauntTurns ?? 0) > 0 && move?.category === 'Status') {
    return { blocked: true, reason: 'taunt', label: 'TAUNTED' };
  }

  if ((mon.encoreTurns ?? 0) > 0 && mon.encoreMoveId && mon.encoreMoveId !== moveId) {
    return { blocked: true, reason: 'encore', label: 'ENCORED' };
  }

  if (mon.disabledMoveId === moveId && (mon.disabledMoveTurns === undefined || mon.disabledMoveTurns > 0)) {
    return { blocked: true, reason: 'disabled', label: 'DISABLED' };
  }

  return { blocked: false };
}

export function getProtectSuccessRate(consecutiveProtectCount?: number): number {
  return 1 / Math.pow(3, Math.max(0, consecutiveProtectCount ?? 0));
}

export function canTargetDoublesAlly(moveId: string): boolean {
  return DOUBLES_ALLY_TARGET_MOVES.has(moveId);
}

export const SOUND_MOVES = new Set([
  'bug_buzz',
  'hyper_voice',
  'boomburst',
  'sparkling_aria',
  'perish_song',
  'snarl',
  'roar',
  'screech',
  'metal_sound',
  'alluring_voice',
  'disarming_voice',
  'psychic_noise',
  'overdrive'
]);

export const MULTI_HIT_CONFIGS: Record<string, { maxHits: number; perHitAccuracy?: boolean; escalatingPower?: number[] }> = {
  population_bomb: { maxHits: 10, perHitAccuracy: true },
  dragon_darts: { maxHits: 2 },
  dual_wingbeat: { maxHits: 2, perHitAccuracy: true },
  dual_chop: { maxHits: 2, perHitAccuracy: true },
  twin_beam: { maxHits: 2 },
  triple_axel: { maxHits: 3, perHitAccuracy: true, escalatingPower: [20, 40, 60] },
  water_shuriken: { maxHits: 5 },
  scale_shot: { maxHits: 5 },
  icicle_spear: { maxHits: 5 },
  bullet_seed: { maxHits: 5 },
  rock_blast: { maxHits: 5 },
  pin_missile: { maxHits: 5 }
};

export const STAT_DISPLAY_NAMES: Record<string, string> = {
  attack: 'Attack',
  defense: 'Defense',
  spAtk: 'Sp. Atk',
  spDef: 'Sp. Def',
  speed: 'Speed',
  accuracy: 'Accuracy',
  evasion: 'Evasiveness'
};

export type LogMeta = {
  kind?: 'damage' | 'heal' | 'status' | 'stat' | 'faint' | 'ability' | 'field' | 'switch' | 'move' | 'mega';
  id?: string;
  ids?: string[];
  targetIds?: string[];
  amount?: number;
  stat?: string;
  dir?: 'up' | 'down';
  field?: any;
  eff?: number;
  isCrit?: boolean;
  moveId?: string;
  moveType?: string;
  category?: 'Physical' | 'Special' | 'Status';
  targetSlot?: number;
  targetId?: string;
};

export type Logger = (msg: string, meta?: LogMeta) => void;

/** Visual-only state of a Pokémon captured at the moment a log line was emitted. */
export type MonSnapshot = Pick<
  ActivePokemonState,
  'currentHp' | 'maxStats' | 'isFainted' | 'status' | 'statStages' | 'activeSpriteUrl' | 'isMegaEvolved' | 'activeTypes' | 'ability' | 'item' | 'nickname' | 'isProtecting' | 'protectType' | 'substituteHp'
>;

/** Snapshot of both sides at a point during turn resolution (used for step-by-step replay). */
export type TurnSnapshot = {
  host: MonSnapshot[];
  guest: MonSnapshot[];
  hostActive: number[];
  guestActive: number[];
};

export type TurnLogEntry = { text: string; meta?: LogMeta; snap?: TurnSnapshot };

const snapshotMon = (p: ActivePokemonState): MonSnapshot => ({
  currentHp: p.currentHp,
  maxStats: p.maxStats,
  isFainted: p.isFainted,
  status: p.status,
  statStages: { ...p.statStages },
  activeSpriteUrl: p.activeSpriteUrl,
  isMegaEvolved: p.isMegaEvolved,
  activeTypes: p.activeTypes ? [...p.activeTypes] : undefined,
  ability: p.ability,
  item: p.item,
  nickname: p.nickname,
  isProtecting: p.isProtecting,
  protectType: p.protectType,
  substituteHp: p.substituteHp
});

export const resetVolatileStatus = (pkmn: ActivePokemonState) => {
  pkmn.statStages = { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 };
  pkmn.turnsOnField = 0;
  pkmn.proteanUsed = false;
  pkmn.activeTypes = undefined;
  pkmn.isProtecting = false;
  pkmn.protectType = undefined;
  pkmn.isFlinched = false;
  pkmn.isHelpingHandActive = false;
  pkmn.isFollowMeActive = false;
  pkmn.isDestinyBond = false;
  pkmn.substituteHp = undefined;
  pkmn.isSeeded = false;
  pkmn.seededBySide = undefined;
  pkmn.tauntTurns = undefined;
  pkmn.throatChopTurns = undefined;
  pkmn.perishCount = undefined;
  pkmn.encoreMoveId = undefined;
  pkmn.encoreTurns = undefined;
  pkmn.disabledMoveId = undefined;
  pkmn.disabledMoveTurns = undefined;
  pkmn.lockedMoveId = undefined;
  pkmn.consecutiveProtectCount = 0;
  pkmn.yawnTurns = undefined;
  pkmn.healBlockTurns = undefined;
};

export const applyEntranceHazards = (
  enteringMon: ActivePokemonState,
  currentFields: BattleFieldConditions,
  isMyMon: boolean,
  logger: Logger
): BattleFieldConditions => {
  const updated = { ...currentFields };
  if (!enteringMon || enteringMon.isFainted || enteringMon.currentHp <= 0) return updated;

  const hasStealthRock = isMyMon ? updated.stealthRockTeam1 : updated.stealthRockTeam2;
  const toxicSpikesLayers = isMyMon ? updated.toxicSpikesTeam1 : updated.toxicSpikesTeam2;

  // 1. Stealth Rock (blocked by Magic Guard)
  if (hasStealthRock && enteringMon.ability !== 'Magic Guard') {
    const monTypes = enteringMon.activeTypes || enteringMon.species.types;
    const rockEffectiveness = getTypeEffectiveness('Rock', monTypes);
    const damageFraction = (1 / 8) * rockEffectiveness;
    const rockDamage = Math.max(1, Math.floor(enteringMon.maxStats.hp * damageFraction));
    enteringMon.currentHp = Math.max(0, enteringMon.currentHp - rockDamage);
    logger(`🪨 Pointed stones dug into ${enteringMon.nickname}! (-${rockDamage} HP)`, {
      kind: 'damage',
      id: enteringMon.instanceId,
      amount: rockDamage
    });
    if (enteringMon.currentHp <= 0) {
      enteringMon.isFainted = true;
      logger(`${enteringMon.nickname} fainted!`, { kind: 'faint', id: enteringMon.instanceId });
      return updated;
    }
  }

  // 2. Toxic Spikes
  if (toxicSpikesLayers && toxicSpikesLayers > 0 && isGrounded(enteringMon)) {
    const monTypes = enteringMon.activeTypes || enteringMon.species.types;
    if (monTypes.includes('Poison')) {
      if (isMyMon) updated.toxicSpikesTeam1 = 0;
      else updated.toxicSpikesTeam2 = 0;
      logger(`☠️ ${enteringMon.nickname} absorbed the Toxic Spikes from the ground!`, { kind: 'field' });
    } else if (!monTypes.includes('Steel') && !enteringMon.status && enteringMon.ability !== 'Immunity') {
      enteringMon.status = 'Poison';
      logger(`☠️ ${enteringMon.nickname} was poisoned by the Toxic Spikes!`, { kind: 'status', id: enteringMon.instanceId });
    }
  }

  return updated;
};

/** Activates Terrain Seeds (Grassy/Electric/Psychic/Misty Seed) for active Pokémon on matching terrain (also triggers Unburden). */
export const checkTerrainSeeds = (
  mons: ActivePokemonState[],
  terrain: BattleFieldConditions['terrain'],
  logger: Logger
) => {
  if (!terrain || terrain === 'None') return;
  const seedMap: Record<string, { terrain: BattleFieldConditions['terrain']; stat: 'defense' | 'spDef'; label: string }> = {
    grassy_seed: { terrain: 'Grassy', stat: 'defense', label: 'Defense' },
    electric_seed: { terrain: 'Electric', stat: 'defense', label: 'Defense' },
    psychic_seed: { terrain: 'Psychic', stat: 'spDef', label: 'Sp. Def' },
    misty_seed: { terrain: 'Misty', stat: 'spDef', label: 'Sp. Def' },
  };
  for (const mon of mons) {
    if (!mon || mon.isFainted || mon.currentHp <= 0 || mon.itemConsumed) continue;
    const cfg = seedMap[mon.item];
    if (!cfg || cfg.terrain !== terrain) continue;
    mon.itemConsumed = true;
    const delta = mon.ability === 'Contrary' ? -1 : 1;
    mon.statStages[cfg.stat] = Math.max(-6, Math.min(6, (mon.statStages[cfg.stat] || 0) + delta));
    logger(`🌱 ${mon.nickname}'s ${mon.item.replace(/_/g, ' ')} boosted its ${cfg.label}!`, {
      kind: 'stat',
      id: mon.instanceId,
      dir: delta > 0 ? 'up' : 'down',
      stat: cfg.stat
    });
  }
};

export const checkEntranceAbilities = (
  enteringMon: ActivePokemonState,
  currentFields: BattleFieldConditions,
  logger: Logger,
  foes?: ActivePokemonState[],
  allies?: ActivePokemonState[]
): BattleFieldConditions => {
  const updated = { ...currentFields };
  const ab = enteringMon.ability;
  const announce = () =>
    logger(`${enteringMon.nickname}'s ${ab}`, { kind: 'ability', id: enteringMon.instanceId, field: { ...updated } });
  const effect = (text: string) => logger(text, { kind: 'field', field: { ...updated } });
  const terrainTurns = enteringMon.item === 'terrain_extender' ? 8 : 5;
  if (ab === 'Grassy Surge') {
    if (updated.terrain !== 'Grassy') {
      updated.terrain = 'Grassy';
      updated.terrainTurns = terrainTurns;
      announce();
      effect('The battlefield turned grassy!');
    }
  } else if (ab === 'Psychic Surge') {
    if (updated.terrain !== 'Psychic') {
      updated.terrain = 'Psychic';
      updated.terrainTurns = terrainTurns;
      announce();
      effect('The battlefield got weird!');
    }
  } else if (ab === 'Electric Surge' || ab === 'Hadron Engine') {
    if (updated.terrain !== 'Electric') {
      updated.terrain = 'Electric';
      updated.terrainTurns = terrainTurns;
      announce();
      effect('An electric current ran across the battlefield!');
    }
  } else if (ab === 'Misty Surge') {
    if (updated.terrain !== 'Misty') {
      updated.terrain = 'Misty';
      updated.terrainTurns = terrainTurns;
      announce();
      effect('Mist swirled about the battlefield!');
    }
  } else if (ab === 'Drought') {
    if (updated.weather !== 'Sun') {
      updated.weather = 'Sun';
      updated.weatherTurns = enteringMon.item === 'heat_rock' ? 8 : 5;
      announce();
      effect('The sunlight turned harsh!');
    }
  } else if (ab === 'Drizzle') {
    if (updated.weather !== 'Rain') {
      updated.weather = 'Rain';
      updated.weatherTurns = enteringMon.item === 'damp_rock' ? 8 : 5;
      announce();
      effect('It started to rain!');
    }
  } else if (ab === 'Sand Stream') {
    if (updated.weather !== 'Sandstorm') {
      updated.weather = 'Sandstorm';
      updated.weatherTurns = enteringMon.item === 'smooth_rock' ? 8 : 5;
      announce();
      effect('A sandstorm kicked up!');
    }
  } else if (ab === 'Snow Warning') {
    if (updated.weather !== 'Snow') {
      updated.weather = 'Snow';
      updated.weatherTurns = enteringMon.item === 'icy_rock' ? 8 : 5;
      announce();
      effect('It started to snow!');
    }
  } else if (ab === 'Hospitality') {
    announce();
    (allies || [])
      .filter((a) => a && !a.isFainted && a.currentHp > 0 && a.instanceId !== enteringMon.instanceId)
      .forEach((ally) => {
        const heal = Math.floor(ally.maxStats.hp / 4);
        ally.currentHp = Math.min(ally.maxStats.hp, ally.currentHp + heal);
        logger(`🍵 ${enteringMon.nickname} served matcha hospitality to ${ally.nickname}! (+${heal} HP)`, {
          kind: 'heal',
          id: ally.instanceId,
          amount: heal
        });
      });
  } else if (ab === 'Trace') {
    const validFoes = (foes || []).filter((f) => f && !f.isFainted && f.ability && f.ability !== 'Trace' && f.ability !== 'Disguise');
    if (validFoes.length > 0) {
      const targetFoe = validFoes[Math.floor(Math.random() * validFoes.length)];
      enteringMon.ability = targetFoe.ability;
      logger(`✨ ${enteringMon.nickname} traced ${targetFoe.nickname}'s ${targetFoe.ability}!`, {
        kind: 'ability',
        id: enteringMon.instanceId
      });
    }
  } else if (ab === 'Frisk') {
    (foes || []).filter((f) => f && !f.isFainted && f.item && f.item !== 'none').forEach((foe) => {
      logger(`🔍 ${enteringMon.nickname} frisked ${foe.nickname} and found its ${foe.item.replace(/_/g, ' ')}!`, {
        kind: 'ability',
        id: enteringMon.instanceId
      });
    });
  } else if (ab === 'Unnerve') {
    announce();
    logger(`😱 The opposing team is too nervous to eat Berries!`);
  } else if (ab === 'Intimidate') {
    announce();
    (foes || [])
      .filter((f) => f && !f.isFainted && f.currentHp > 0)
      .forEach((foe) => {
        if (INTIMIDATE_IMMUNE.includes(foe.ability)) {
          logger(`${foe.nickname}'s ${foe.ability} prevents Attack loss!`, { kind: 'ability', id: foe.instanceId });
          return;
        }
        if (foe.item === 'clear_amulet') {
          logger(`${foe.nickname}'s Clear Amulet prevents its stats from being lowered!`, { kind: 'ability', id: foe.instanceId });
          return;
        }
        const cur = foe.statStages.attack || 0;
        if (foe.ability === 'Contrary') {
          if (cur >= 6) {
            logger(`${foe.nickname}'s Attack won't go any higher!`, { kind: 'stat', id: foe.instanceId });
            return;
          }
          foe.statStages.attack = cur + 1;
          logger(`${foe.nickname}'s Contrary raised its Attack!`, { kind: 'stat', id: foe.instanceId, dir: 'up', stat: 'attack' });
          return;
        }
        if (cur <= -6) {
          logger(`${foe.nickname}'s Attack won't go any lower!`, { kind: 'stat', id: foe.instanceId });
          return;
        }
        foe.statStages.attack = cur - 1;
        logger(`${foe.nickname}'s Attack dropped by 1 stage!`, { kind: 'stat', id: foe.instanceId, dir: 'down', stat: 'attack' });
        if (foe.ability === 'Defiant') {
          foe.statStages.attack = Math.min(6, foe.statStages.attack + 2);
          logger(`${foe.nickname}'s Defiant sharply raised its Attack!`, { kind: 'stat', id: foe.instanceId, dir: 'up', stat: 'attack' });
        } else if (foe.ability === 'Competitive') {
          foe.statStages.spAtk = Math.min(6, (foe.statStages.spAtk || 0) + 2);
          logger(`${foe.nickname}'s Competitive sharply raised its Sp. Atk!`, { kind: 'stat', id: foe.instanceId, dir: 'up', stat: 'spAtk' });
        }
      });
  }
  const activePool = [enteringMon, ...(allies || []), ...(foes || [])].filter(
    (p, idx, arr) => p && !p.isFainted && p.currentHp > 0 && arr.findIndex((x) => x?.instanceId === p.instanceId) === idx
  );
  checkTerrainSeeds(activePool, updated.terrain, logger);
  return updated;
};

/**
 * Official Pokémon effective Speed calculation (Gen 8/9 & Pokémon Champions).
 * Accounts for Mega Evolution speed look-ahead, stat stages, Paralysis, Quick Feet,
 * Choice Scarf, weather Speed abilities (suppressed by Cloud Nine), Surge Surfer,
 * Unburden, and Tailwind.
 */
export const computeEffectiveSpeed = (
  pkmn: ActivePokemonState | undefined,
  field: BattleFieldConditions,
  isTeam1: boolean,
  cloudNineActive: boolean = false,
  action?: BattleAction,
  teamRef?: ActivePokemonState[]
): number => {
  if (!pkmn) return 0;

  let baseSpeed = pkmn.maxStats.speed;

  // Look ahead for Mega Evolution speed update (strictly 1 Mega Evolution per team)
  if (
    action?.megaEvolve &&
    !pkmn.isMegaEvolved &&
    !(teamRef && teamRef.some((p) => p.isMegaEvolved)) &&
    pkmn.species.megaForm
  ) {
    const megaForms = Array.isArray(pkmn.species.megaForm) ? pkmn.species.megaForm : [pkmn.species.megaForm];
    const matchingMega = megaForms.find((mf) => mf.megaStoneId === pkmn.item);
    if (matchingMega) {
      const megaSpecies = { ...pkmn.species, baseStats: matchingMega.megaBaseStats };
      const dummyCustom = {
        id: pkmn.instanceId,
        speciesId: pkmn.species.id,
        nickname: pkmn.nickname,
        level: pkmn.level,
        item: pkmn.item,
        ability: matchingMega.megaAbility,
        nature: pkmn.originalNature || 'Hardy',
        evs: pkmn.originalEvs || { hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 },
        moves: []
      };
      baseSpeed = calculateAllStats(dummyCustom, megaSpecies).speed;
    }
  }

  let spd = Math.floor(baseSpeed * getStatStageMultiplier(pkmn.statStages?.speed || 0));

  // Quick Feet: 1.5x Speed when afflicted with any non-volatile status, ignoring Paralysis drop
  if (pkmn.ability === 'Quick Feet' && pkmn.status) {
    spd = Math.floor(spd * 1.5);
  } else if (pkmn.status === 'Paralysis') {
    spd = Math.floor(spd * 0.5);
  }

  if (pkmn.item === 'choice_scarf' && !pkmn.itemConsumed) {
    spd = Math.floor(spd * 1.5);
  }

  if (!cloudNineActive) {
    if (field.weather === 'Rain' && pkmn.ability === 'Swift Swim') {
      spd = Math.floor(spd * 2);
    } else if (field.weather === 'Sun' && pkmn.ability === 'Chlorophyll') {
      spd = Math.floor(spd * 2);
    } else if (field.weather === 'Sandstorm' && pkmn.ability === 'Sand Rush') {
      spd = Math.floor(spd * 2);
    } else if (field.weather === 'Snow' && pkmn.ability === 'Slush Rush') {
      spd = Math.floor(spd * 2);
    }
  }

  if (field.terrain === 'Electric' && pkmn.ability === 'Surge Surfer') {
    spd = Math.floor(spd * 2);
  }

  if (pkmn.ability === 'Unburden' && pkmn.itemConsumed) {
    spd = Math.floor(spd * 2);
  }

  const isTailwind = isTeam1
    ? Boolean(field.tailwindTeam1 && field.tailwindTeam1 > 0)
    : Boolean(field.tailwindTeam2 && field.tailwindTeam2 > 0);
  if (isTailwind) {
    spd = Math.floor(spd * 2);
  }

  return Math.max(1, spd);
};

/**
 * Resolves simultaneous entrance abilities (e.g. Turn-0 leads or simultaneous replacements)
 * in official Pokémon Speed order: highest effective Speed first (reversed under Trick Room),
 * with a fair 50/50 random coin flip breaking Speed ties.
 */
export const resolveLeadEntranceAbilities = (
  hostLeads: ActivePokemonState[],
  guestLeads: ActivePokemonState[],
  currentFields: BattleFieldConditions,
  logger: Logger
): BattleFieldConditions => {
  const activePool = [...hostLeads, ...guestLeads].filter((m) => m && !m.isFainted && m.currentHp > 0);
  const cloudNineActive = activePool.some((m) => m.ability === 'Cloud Nine');

  const entries: { mon: ActivePokemonState; side: 'host' | 'guest'; speed: number; tie: number }[] = [
    ...hostLeads
      .filter((m) => m && !m.isFainted && m.currentHp > 0)
      .map((mon) => ({
        mon,
        side: 'host' as const,
        speed: computeEffectiveSpeed(mon, currentFields, true, cloudNineActive),
        tie: Math.random(),
      })),
    ...guestLeads
      .filter((m) => m && !m.isFainted && m.currentHp > 0)
      .map((mon) => ({
        mon,
        side: 'guest' as const,
        speed: computeEffectiveSpeed(mon, currentFields, false, cloudNineActive),
        tie: Math.random(),
      })),
  ];

  const isTrickRoom = Boolean(currentFields.trickRoom && currentFields.trickRoom > 0);
  entries.sort((a, b) => {
    const diff = isTrickRoom ? a.speed - b.speed : b.speed - a.speed;
    if (diff !== 0) return diff;
    return a.tie - b.tie;
  });

  let updatedField = { ...currentFields };
  for (const entry of entries) {
    const allies = entry.side === 'host' ? hostLeads : guestLeads;
    const foes = entry.side === 'host' ? guestLeads : hostLeads;
    updatedField = checkEntranceAbilities(entry.mon, updatedField, logger, foes, allies);
  }
  return updatedField;
};

const rollSleepTurns = (): number => 1 + Math.floor(Math.random() * 3);

const shouldThawOnHit = (moveType: string, moveId: string): boolean =>
  moveType === 'Fire' ||
  moveId === 'scald' ||
  moveId === 'steam_eruption' ||
  moveId === 'scorching_sands' ||
  moveId === 'matcha_gotcha';

const calculateBattleDamage = (
  attacker: ActivePokemonState,
  defender: ActivePokemonState,
  move: ActivePokemonState['moves'][number]['move'],
  format: BattleFormat,
  forceCrit: boolean,
  attackerTeam: ActivePokemonState[],
  isDefenderAuroraVeilActive: boolean,
  field: CalcFieldConditions
) => {
  let atkForCalc = attacker;
  let defForCalc = defender;
  if (!attacker.itemConsumed) {
    if (attacker.item === 'choice_band') {
      atkForCalc = {
        ...attacker,
        maxStats: { ...attacker.maxStats, attack: Math.floor(attacker.maxStats.attack * 1.5) }
      };
    } else if (attacker.item === 'choice_specs') {
      atkForCalc = {
        ...attacker,
        maxStats: { ...attacker.maxStats, spAtk: Math.floor(attacker.maxStats.spAtk * 1.5) }
      };
    }
  }
  if (!defender.itemConsumed && defender.item === 'assault_vest') {
    defForCalc = {
      ...defender,
      maxStats: { ...defender.maxStats, spDef: Math.floor(defender.maxStats.spDef * 1.5) }
    };
  }
  return calculateDamage(atkForCalc, defForCalc, move, format, forceCrit, attackerTeam, isDefenderAuroraVeilActive, field);
};

export const resolveTurnCore = (

    myActs: BattleAction[],
    oppActs: BattleAction[],
    currentHostTeam: ActivePokemonState[],
    currentGuestTeam: ActivePokemonState[],
    currentField: BattleFieldConditions,
    hostActiveSlots: number[],
    guestActiveSlots: number[],
    format: BattleFormat
  ) => {
    const turnLogs: TurnLogEntry[] = [];
    // Active-slot arrays used for snapshots (swapped to the post-replacement arrays at end of turn)
    let snapHostActive: number[] = hostActiveSlots;
    let snapGuestActive: number[] = guestActiveSlots;
    const pushLog = (txt: string, meta?: LogMeta) => {
      turnLogs.push({
        text: txt,
        meta,
        snap: {
          host: nextMyTeam.map(snapshotMon),
          guest: nextOppTeam.map(snapshotMon),
          hostActive: [...snapHostActive],
          guestActive: [...snapGuestActive]
        }
      });
    };

    // Deep clone team states and field
    const nextMyTeam: ActivePokemonState[] = currentHostTeam.map((p) => ({
      ...p,
      activeTypes: p.activeTypes ? [...p.activeTypes] : undefined,
      statStages: { ...p.statStages },
      moves: p.moves.map((m) => ({ ...m }))
    }));
    const nextOppTeam: ActivePokemonState[] = currentGuestTeam.map((p) => ({
      ...p,
      activeTypes: p.activeTypes ? [...p.activeTypes] : undefined,
      statStages: { ...p.statStages },
      moves: p.moves.map((m) => ({ ...m }))
    }));
    let activeField: BattleFieldConditions = { ...currentField };

    const alivePlayerActiveIndices = hostActiveSlots.filter((idx) => {
      const p = nextMyTeam[idx];
      return p && !p.isFainted && p.currentHp > 0;
    });
    const aliveOppActiveIndices = guestActiveSlots.filter((idx) => {
      const p = nextOppTeam[idx];
      return p && !p.isFainted && p.currentHp > 0;
    });

    const isCloudNineOnField = () =>
      [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])].some(
        (p) => p && !p.isFainted && p.currentHp > 0 && p.ability === 'Cloud Nine'
      );

    const getEffectiveSpeed = (pkmn: ActivePokemonState | undefined, isPlayer: boolean, action?: BattleAction): number =>
      computeEffectiveSpeed(pkmn, activeField, isPlayer, isCloudNineOnField(), action, isPlayer ? nextMyTeam : nextOppTeam);

    const getActionPriority = (act: BattleAction, actorPkmn: ActivePokemonState | undefined): number => {
      if (act.type === 'SWITCH') return 6;
      const move = act.moveId ? MOVES_DATABASE[act.moveId] : null;
      let priority = move ? move.priority || 0 : 0;
      if (move && move.id === 'grassy_glide' && activeField.terrain === 'Grassy' && actorPkmn && isGrounded(actorPkmn)) {
        priority = 1;
      }
      if (actorPkmn && actorPkmn.ability === 'Prankster' && move && move.category === 'Status') {
        priority += 1;
      }
      if (actorPkmn && actorPkmn.ability === 'Gale Wings' && move && move.type === 'Flying' && actorPkmn.currentHp >= actorPkmn.maxStats.hp) {
        priority += 1;
      }
      return priority;
    };

    // Build all queued actions with stable indices (for Sucker Punch / dynamic mid-turn ordering)
    const allActions: {
      action: BattleAction;
      isMyAction: boolean;
      actorTeamIndex: number;
      randomTiebreaker: number;
    }[] = [];

    myActs.forEach((act) => {
      const actualSlotIdx = alivePlayerActiveIndices[act.actorIndex] ?? hostActiveSlots[act.actorIndex] ?? hostActiveSlots[0];
      allActions.push({
        action: act,
        isMyAction: true,
        actorTeamIndex: actualSlotIdx,
        randomTiebreaker: Math.random()
      });
    });

    oppActs.forEach((act) => {
      const actualSlotIdx = aliveOppActiveIndices[act.actorIndex] ?? guestActiveSlots[act.actorIndex] ?? guestActiveSlots[0];
      allActions.push({
        action: act,
        isMyAction: false,
        actorTeamIndex: actualSlotIdx,
        randomTiebreaker: Math.random()
      });
    });

    // Track conditions activated during this turn so they don't decrement on the setup turn
    const conditionsSetThisTurn = new Set<string>();
    const executedActionIndices = new Set<number>();
    const pendingActionIndices = allActions.map((_, idx) => idx);
    let afterYouNextActionIdx: number | null = null;

    const getSleepBlockReason = (
      target: ActivePokemonState,
      targetTeam: ActivePokemonState[],
      targetActiveSlots: number[]
    ): string | null => {
      if (target.status) return `${target.nickname} already has a status condition!`;
      if (activeField.terrain === 'Electric' && isGrounded(target)) {
        return `⚡ Electric Terrain prevented ${target.nickname} from falling asleep!`;
      }
      if (activeField.terrain === 'Misty' && isGrounded(target)) {
        return `🌫️ Misty Terrain protected ${target.nickname} from status conditions!`;
      }
      if (
        target.ability === 'Insomnia' ||
        target.ability === 'Vital Spirit' ||
        target.ability === 'Sweet Veil' ||
        target.ability === 'Comatose'
      ) {
        return `🛡️ ${target.nickname}'s ${target.ability} prevents sleep!`;
      }
      const allyHasSweetVeil = targetActiveSlots.some((idx) => {
        const ally = targetTeam[idx];
        return Boolean(ally && !ally.isFainted && ally.currentHp > 0 && ally.ability === 'Sweet Veil');
      });
      if (allyHasSweetVeil) {
        return `🍬 Sweet Veil prevented ${target.nickname} from falling asleep!`;
      }
      return null;
    };

    // Execute actions dynamically in Gen 8/9 & Pokémon Champions Speed order:
    // Re-evaluate priority, effective Speed (Tailwind, Trick Room, Weather/Terrain abilities,
    // Unburden, Quick Feet, Choice Scarf, Paralysis, stat drops), Stall, and tiebreakers before EVERY action!
    const executeQueuedAction = ({ action, isMyAction, actorTeamIndex }: (typeof allActions)[number], actionIndex: number) => {
      const attackerTeam = isMyAction ? nextMyTeam : nextOppTeam;
      const defenderTeam = isMyAction ? nextOppTeam : nextMyTeam;
      const attackerActiveIndices = isMyAction ? hostActiveSlots : guestActiveSlots;
      const defenderActiveIndices = isMyAction ? guestActiveSlots : hostActiveSlots;

      const attacker = attackerTeam[actorTeamIndex];

      if (
        !attacker ||
        attacker.isFainted ||
        attacker.currentHp <= 0 ||
        !attackerActiveIndices.includes(actorTeamIndex)
      ) {
        return;
      }
      executedActionIndices.add(actionIndex);

      // Handle SWITCH
      if (action.type === 'SWITCH' && action.switchToTeamIndex !== undefined) {
        const newPkmn = attackerTeam[action.switchToTeamIndex];
        if (
          newPkmn &&
          !newPkmn.isFainted &&
          newPkmn.currentHp > 0 &&
          !attackerActiveIndices.includes(action.switchToTeamIndex)
        ) {
          // Switch-out abilities: Regenerator & Natural Cure
          if (attacker.ability === 'Regenerator') {
            const regenAmount = Math.floor(attacker.maxStats.hp / 3);
            attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + regenAmount);
            pushLog(`✨ ${attacker.nickname}'s Regenerator restored HP!`, {
              kind: 'heal',
              id: attacker.instanceId,
              amount: regenAmount
            });
          }
          if (attacker.ability === 'Natural Cure' && attacker.status) {
            pushLog(`🌿 ${attacker.nickname}'s Natural Cure healed its status condition!`, {
              kind: 'status',
              id: attacker.instanceId
            });
            attacker.status = undefined;
            attacker.sleepTurns = undefined;
          }

          const slotPos = attackerActiveIndices.indexOf(actorTeamIndex);
          if (slotPos !== -1) {
            attackerActiveIndices[slotPos] = action.switchToTeamIndex;
          }
          resetVolatileStatus(attacker);
          newPkmn.turnsOnField = 0; // Freshly entered field! Becomes 1 at end of turn for next attack turn!
          newPkmn.proteanUsed = false;
          pushLog(`🔄 ${attacker.nickname} withdrew! Go! ${newPkmn.nickname}!`, {
            kind: 'switch',
            id: newPkmn.instanceId
          });

          // Hazards apply on entry!
          activeField = applyEntranceHazards(newPkmn, activeField, isMyAction, pushLog);

          if (!newPkmn.isFainted) {
            const foes = defenderActiveIndices
              .map((i) => defenderTeam[i])
              .filter((f) => f && !f.isFainted && f.currentHp > 0);
            const allies = attackerActiveIndices
              .map((i) => attackerTeam[i])
              .filter((a) => a && !a.isFainted && a.currentHp > 0);
            activeField = checkEntranceAbilities(newPkmn, activeField, pushLog, foes, allies);
          }
        }
        return;
      }

      // Execute Mega Evolution before move if requested (strictly 1 Mega per team per battle)
      if (action.megaEvolve && !attacker.isMegaEvolved && !attackerTeam.some((p) => p.isMegaEvolved) && attacker.species.megaForm) {
        const megaForms = Array.isArray(attacker.species.megaForm) ? attacker.species.megaForm : [attacker.species.megaForm];
        const matchingMega = megaForms.find((mf) => mf.megaStoneId === attacker.item);
        if (matchingMega) {
          attacker.isMegaEvolved = true;
          attacker.nickname = matchingMega.megaName;
          attacker.ability = matchingMega.megaAbility;
          attacker.species = {
            ...attacker.species,
            types: matchingMega.megaTypes || attacker.species.types
          };
          attacker.activeTypes = matchingMega.megaTypes || attacker.species.types;
          if (matchingMega.megaSpriteUrl) {
            attacker.activeSpriteUrl = matchingMega.megaSpriteUrl;
          }

          const megaSpecies = { ...attacker.species, baseStats: matchingMega.megaBaseStats };
          const dummyCustom = {
            id: attacker.instanceId,
            speciesId: attacker.species.id,
            nickname: attacker.nickname,
            level: attacker.level,
            item: attacker.item,
            ability: matchingMega.megaAbility,
            nature: attacker.originalNature || 'Hardy',
            evs: attacker.originalEvs || { hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 },
            moves: []
          };
          attacker.maxStats = calculateAllStats(dummyCustom, megaSpecies);
          pushLog(`✨ ${attacker.nickname} Mega Evolved! Ability became ${matchingMega.megaAbility}!`, {
            kind: 'mega',
            id: attacker.instanceId
          });

          const megaFoes = defenderActiveIndices
            .map((i) => defenderTeam[i])
            .filter((f) => f && !f.isFainted && f.currentHp > 0);
          const megaAllies = attackerActiveIndices
            .map((i) => attackerTeam[i])
            .filter((a) => a && !a.isFainted && a.currentHp > 0);
          activeField = checkEntranceAbilities(attacker, activeField, pushLog, megaFoes, megaAllies);
        }
      }

      // Handle Flinching
      if (attacker.isFlinched) {
        attacker.isFlinched = false;
        attacker.consecutiveProtectCount = 0;
        pushLog(`😵 ${attacker.nickname} flinched and couldn't move!`);
        return;
      }

      // Handle Recharge turn requirement
      if (attacker.mustRecharge) {
        attacker.mustRecharge = false;
        attacker.consecutiveProtectCount = 0;
        pushLog(`${attacker.nickname} must recharge and cannot move!`);
        return;
      }

      if (action.type === 'MOVE' && action.moveId) {
        let move = MOVES_DATABASE[action.moveId];
        if (!move) return;

        // Sleep countdown before acting (1–3 turns; wakes automatically when sleepTurns <= 0)
        if (attacker.status === 'Sleep') {
          attacker.sleepTurns = (attacker.sleepTurns ?? rollSleepTurns()) - 1;
          if (attacker.sleepTurns <= 0) {
            attacker.status = undefined;
            attacker.sleepTurns = undefined;
            pushLog(`☀️ ${attacker.nickname} woke up!`, { kind: 'status', id: attacker.instanceId });
          } else {
            attacker.consecutiveProtectCount = 0;
            pushLog(`💤 ${attacker.nickname} is fast asleep!`, { kind: 'status', id: attacker.instanceId });
            return;
          }
        }

        // Reset Destiny Bond when Pokémon takes an action
        attacker.isDestinyBond = false;
        attacker.lastMoveFailed = false;

        // Encore forces user to repeat its encored move
        if (attacker.encoreTurns && attacker.encoreTurns > 0 && attacker.encoreMoveId) {
          const encoredMove = MOVES_DATABASE[attacker.encoreMoveId];
          if (encoredMove && move.id !== attacker.encoreMoveId) {
            pushLog(`👏 ${attacker.nickname} is locked into ${encoredMove.name} by Encore!`);
            move = encoredMove;
          }
        }

        // Freeze check: thawing moves immediately defrost; otherwise 20% natural thaw chance
        if (attacker.status === 'Freeze') {
          if (THAWING_MOVE_IDS.has(move.id)) {
            attacker.status = undefined;
            pushLog(`🔥 ${attacker.nickname} thawed out with ${move.name}!`, { kind: 'status', id: attacker.instanceId });
          } else if (Math.random() < 0.2) {
            attacker.status = undefined;
            pushLog(`☀️ ${attacker.nickname} thawed out!`, { kind: 'status', id: attacker.instanceId });
          } else {
            attacker.consecutiveProtectCount = 0;
            pushLog(`❄️ ${attacker.nickname} is frozen solid!`, { kind: 'status', id: attacker.instanceId });
            return;
          }
        }

        // Choice Item Lock (Choice Band / Choice Specs / Choice Scarf)
        if (!attacker.itemConsumed && CHOICE_ITEMS.has(attacker.item) && attacker.lockedMoveId && attacker.lockedMoveId !== move.id) {
          const lockedMove = MOVES_DATABASE[attacker.lockedMoveId];
          pushLog(`🔒 ${attacker.nickname} is locked into ${lockedMove?.name || attacker.lockedMoveId}!`);
          attacker.lastMoveFailed = true;
          attacker.consecutiveProtectCount = 0;
          return;
        }

        // Assault Vest blocks Status category moves
        if (!attacker.itemConsumed && attacker.item === 'assault_vest' && move.category === 'Status') {
          pushLog(`🛡️ ${attacker.nickname}'s Assault Vest prevents it from using ${move.name}!`);
          attacker.lastMoveFailed = true;
          attacker.consecutiveProtectCount = 0;
          return;
        }

        // Check disabled move (Cursed Body / Disable)
        if (attacker.disabledMoveId === move.id) {
          pushLog(`🚫 ${attacker.nickname}'s ${move.name} is disabled and cannot be used!`);
          attacker.lastMoveFailed = true;
          attacker.consecutiveProtectCount = 0;
          return;
        }

        // Taunt blocks status moves
        if (attacker.tauntTurns && attacker.tauntTurns > 0 && move.category === 'Status') {
          pushLog(`🤬 ${attacker.nickname} is taunted and cannot use ${move.name}!`);
          attacker.lastMoveFailed = true;
          attacker.consecutiveProtectCount = 0;
          return;
        }

        // Throat Chop blocks sound moves
        if (attacker.throatChopTurns && attacker.throatChopTurns > 0 && SOUND_MOVES.has(move.id)) {
          pushLog(`🔇 ${attacker.nickname} cannot use sound moves due to Throat Chop!`);
          attacker.lastMoveFailed = true;
          attacker.consecutiveProtectCount = 0;
          return;
        }

        // Lock Choice item onto first move used
        if (!attacker.itemConsumed && CHOICE_ITEMS.has(attacker.item) && !attacker.lockedMoveId) {
          attacker.lockedMoveId = move.id;
        }

        // Using any non-protect move resets the consecutive Protect counter
        if (!PROTECT_MOVE_IDS.has(move.id)) {
          attacker.consecutiveProtectCount = 0;
        }

        attacker.lastUsedMoveId = move.id;

        // Decrement move PP properly! (Pressure consumes 2 PP if opponent has Pressure)
        const moveEntry = attacker.moves.find((m) => m.move.id === move.id);
        if (moveEntry && moveEntry.currentPp > 0) {
          const hasPressureOpponent = defenderTeam.some(
            (d, idx) => defenderActiveIndices.includes(idx) && d && !d.isFainted && d.ability === 'Pressure'
          );
          const ppCost = hasPressureOpponent ? 2 : 1;
          moveEntry.currentPp = Math.max(0, moveEntry.currentPp - ppCost);
        }

        // Protean Ability: Transforms user's type to match the move before executing!
        if (attacker.ability === 'Protean' && !attacker.proteanUsed && move.type) {
          attacker.activeTypes = [move.type];
          attacker.proteanUsed = true;
          pushLog(`🦎 ${attacker.nickname}'s Protean changed its type to ${move.type}!`, {
            kind: 'ability',
            id: attacker.instanceId
          });
        }

        // Reset Glaive Rush vulnerability on attacker's turn
        attacker.isGlaiveRushVulnerable = false;

        // First Impression & Fake Out: Fail if not used on the first turn out on the field
        if ((move.id === 'first_impression' || move.id === 'fake_out') && (attacker.turnsOnField || 1) > 1) {
          pushLog(`${attacker.nickname} used ${move.name}... but it failed!`);
          attacker.lastMoveFailed = true;
          return;
        }

        // Handle Charging turn requirement (1-turn instant in matching weather: Solar Beam/Blade in Sun, Electro Shot in Rain)
        if (move.requiresCharge && !attacker.isChargingMove) {
          const isInstantWeather =
            ((move.id === 'solar_beam' || move.id === 'solar_blade') && (activeField.weather === 'Sun' || attacker.ability === 'Drought')) ||
            (move.id === 'electro_shot' && (activeField.weather === 'Rain' || attacker.ability === 'Drizzle'));

          if (!isInstantWeather) {
            attacker.isChargingMove = true;
            pushLog(`⚡ ${attacker.nickname} is absorbing energy for ${move.name}!`);
            if (move.id === 'meteor_beam' && attacker.statStages) {
              const delta = attacker.ability === 'Contrary' ? -1 : 1;
              attacker.statStages.spAtk = Math.max(-6, Math.min(6, (attacker.statStages.spAtk || 0) + delta));
              pushLog(`✨ ${attacker.nickname}'s Sp. Atk ${delta > 0 ? 'rose' : 'fell'}!`, {
                kind: 'stat',
                id: attacker.instanceId,
                dir: delta > 0 ? 'up' : 'down',
                stat: 'spAtk'
              });
            }
            return;
          } else {
            const weatherName = move.id === 'electro_shot' ? 'heavy rain' : 'harsh sunlight';
            pushLog(`✨ ${attacker.nickname} absorbed energy for ${move.name} instantly in the ${weatherName}!`);
          }
        }
        if (attacker.isChargingMove) {
          attacker.isChargingMove = false;
        }

        // Set Recharge for next turn if move requires it (e.g. Hyper Beam)
        if (move.requiresRecharge) {
          attacker.mustRecharge = true;
        }

        // Compute visual moveType (reflecting Pixilate / Aerilate / Liquid Voice / Weather Ball) and exact targetIds
        let visualMoveType: string = move.type;
        if (attacker.ability === 'Pixilate' && visualMoveType === 'Normal') visualMoveType = 'Fairy';
        else if (attacker.ability === 'Aerilate' && visualMoveType === 'Normal') visualMoveType = 'Flying';
        else if (attacker.ability === 'Liquid Voice' && SOUND_MOVES.has(move.id)) visualMoveType = 'Water';
        else if (move.id === 'weather_ball' && activeField.weather && activeField.weather !== 'Clear') {
          if (activeField.weather === 'Sun') visualMoveType = 'Fire';
          else if (activeField.weather === 'Rain') visualMoveType = 'Water';
          else if (activeField.weather === 'Sandstorm') visualMoveType = 'Rock';
          else if (activeField.weather === 'Snow') visualMoveType = 'Ice';
        }

        const getActiveAlly = (): ActivePokemonState | undefined => {
          if (format !== 'Doubles') return undefined;
          const allyIdx = attackerActiveIndices.find((idx) => idx !== actorTeamIndex);
          if (allyIdx === undefined) return undefined;
          const ally = attackerTeam[allyIdx];
          return ally && !ally.isFainted && ally.currentHp > 0 ? ally : undefined;
        };

        const isAllAdjacentMove = move.target === 'AllAdjacent' || ALL_ADJACENT_MOVE_IDS.has(move.id);

        const resolvedTargetIds: string[] = (() => {
          if (format === 'Doubles' && action.targetAlly && canTargetDoublesAlly(move.id)) {
            const ally = getActiveAlly();
            return ally ? [ally.instanceId] : [];
          }
          if (move.target === 'Self') return [attacker.instanceId];
          if (move.target === 'Ally') {
            const ally = getActiveAlly();
            return ally ? [ally.instanceId] : [attacker.instanceId];
          }
          if (move.target === 'SpreadEnemies' || isAllAdjacentMove) {
            const ids = defenderActiveIndices
              .map((idx) => defenderTeam[idx])
              .filter((p) => p && !p.isFainted && p.currentHp > 0)
              .map((p) => p.instanceId);
            if (format === 'Doubles' && isAllAdjacentMove) {
              const ally = getActiveAlly();
              if (ally) ids.push(ally.instanceId);
            }
            return ids;
          }
          const tSlot = action.targetSlot || 0;
          const redirector = format === 'Doubles'
            ? defenderActiveIndices.find((idx) => {
                const p = defenderTeam[idx];
                if (!p || p.isFainted || p.currentHp <= 0 || !p.isFollowMeActive) return false;
                if (p.lastUsedMoveId === 'rage_powder') {
                  const atkTypes = attacker.activeTypes || attacker.species.types;
                  if (atkTypes.includes('Grass') || attacker.item === 'safety_goggles') return false;
                }
                return true;
              })
            : undefined;
          const tIdx = redirector ?? (defenderActiveIndices[tSlot] ?? defenderActiveIndices[0]);
          const tMon = defenderTeam[tIdx];
          if (tMon && !tMon.isFainted && tMon.currentHp > 0) return [tMon.instanceId];
          const fallback = defenderActiveIndices.map((idx) => defenderTeam[idx]).find((p) => p && !p.isFainted && p.currentHp > 0);
          return fallback ? [fallback.instanceId] : [];
        })();

        const moveLogMeta: LogMeta = {
          kind: 'move',
          id: attacker.instanceId,
          moveId: move.id,
          moveType: visualMoveType,
          category: move.category,
          targetSlot: action.targetSlot,
          targetIds: resolvedTargetIds,
          targetId: resolvedTargetIds[0]
        };

        // Glaive Rush: User takes 2x double damage until its next move
        if (move.id === 'glaive_rush') {
          attacker.isGlaiveRushVulnerable = true;
          pushLog(`⚠️ ${attacker.nickname} used Glaive Rush and is vulnerable to double damage!`, moveLogMeta);
        } else {
          pushLog(`${attacker.nickname} used ${move.name}!`, moveLogMeta);
        }

        // Pollen Puff ally targeting in Doubles: heals ally 50% max HP (respecting Heal Block)
        if (move.id === 'pollen_puff' && format === 'Doubles' && action.targetAlly) {
          const ally = getActiveAlly();
          if (!ally) {
            pushLog(`There was no ally for ${attacker.nickname}'s Pollen Puff!`);
            attacker.lastMoveFailed = true;
            return;
          }
          if ((ally.healBlockTurns ?? 0) > 0) {
            pushLog(`🚫 ${ally.nickname} is prevented from healing by Heal Block!`);
            attacker.lastMoveFailed = true;
            return;
          }
          if (ally.currentHp >= ally.maxStats.hp) {
            pushLog(`${ally.nickname}'s HP is already full!`);
            return;
          }
          const healAmount = Math.max(1, Math.floor(ally.maxStats.hp / 2));
          ally.currentHp = Math.min(ally.maxStats.hp, ally.currentHp + healAmount);
          pushLog(`🌼 ${attacker.nickname}'s Pollen Puff restored ${ally.nickname}'s HP! (+${healAmount} HP)`, {
            kind: 'heal',
            id: ally.instanceId,
            amount: healAmount
          });
          return;
        }

        // Double Shock: User loses Electric typing until switched out
        if (move.id === 'double_shock') {
          const currentTypes = attacker.activeTypes || attacker.species.types;
          if (currentTypes.includes('Electric')) {
            attacker.activeTypes = currentTypes.filter((t) => t !== 'Electric');
            pushLog(`⚡ ${attacker.nickname} used up all its electricity and lost its Electric typing!`);
          }
        }

        const checkMoveHit = (m: typeof move, _atk: ActivePokemonState, def: ActivePokemonState): boolean => {
          if (_atk.ability === 'No Guard' || def.ability === 'No Guard') return true;
          if (def.isGlaiveRushVulnerable) return true; // All moves hit during Glaive Rush vulnerability
          if (activeField.weather === 'Rain' && (m.id === 'thunder' || m.id === 'hurricane')) return true;
          if (activeField.weather === 'Snow' && m.id === 'blizzard') return true;
          if (activeField.weather === 'Sun' && (m.id === 'thunder' || m.id === 'hurricane')) {
            return Math.random() * 100 <= 50; // Accuracy drops to 50% in Sun
          }
          if (m.accuracy === null || m.accuracy === undefined || m.accuracy === 0) return true;
          let finalAccuracy = m.accuracy;
          if (_atk.item === 'wide_lens') finalAccuracy *= 1.1;
          if (activeField.weather === 'Snow' && def.ability === 'Snow Cloak' && _atk.ability !== 'Mold Breaker') {
            finalAccuracy *= 0.8;
          }
          return Math.random() * 100 <= finalAccuracy;
        };

        let moveEffectivePriority = move.priority || 0;
        if (move.id === 'grassy_glide' && activeField.terrain === 'Grassy' && isGrounded(attacker)) {
          moveEffectivePriority = 1;
        }
        if (attacker.ability === 'Prankster' && move.category === 'Status') {
          moveEffectivePriority += 1;
        }
        if (attacker.ability === 'Gale Wings' && move.type === 'Flying' && attacker.currentHp >= attacker.maxStats.hp) {
          moveEffectivePriority += 1;
        }

        const checkWhiteHerb = (pkmn: ActivePokemonState) => {
          if (pkmn.item === 'white_herb' && !pkmn.itemConsumed && pkmn.statStages) {
            const hasDrop = Object.values(pkmn.statStages).some((v) => v < 0);
            if (hasDrop) {
              (Object.keys(pkmn.statStages) as (keyof typeof pkmn.statStages)[]).forEach((k) => {
                if (pkmn.statStages[k] < 0) pkmn.statStages[k] = 0;
              });
              pkmn.itemConsumed = true;
              pushLog(`🌿 ${pkmn.nickname} restored its lowered stats using its White Herb!`);
            }
          }
        };

        const applyStatStages = (target: ActivePokemonState, stat: string, rawStages: number) => {
          if (!target || target.isFainted || !target.statStages) return;
          const statKey = stat as keyof typeof target.statStages;
          if (!(statKey in target.statStages)) return;
          const stages = target.ability === 'Contrary' ? -rawStages : rawStages;

          // Clear Body / White Smoke / Full Metal Body prevents stat reduction from opponent
          if (stages < 0 && target !== attacker) {
            if (target.ability === 'Clear Body' || target.ability === 'White Smoke' || target.ability === 'Full Metal Body') {
              pushLog(`🛡️ ${target.nickname}'s ${target.ability} prevents stat reduction!`, {
                kind: 'ability',
                id: target.instanceId
              });
              return;
            }
            if (target.ability === 'Mirror Armor') {
              pushLog(`🪞 ${target.nickname}'s Mirror Armor reflected the stat drop!`);
              applyStatStages(attacker, stat, stages);
              return;
            }
            const targetTypes = target.activeTypes || target.species.types;
            const targetSideTeam = nextMyTeam.some((p) => p.instanceId === target.instanceId) ? nextMyTeam : nextOppTeam;
            const targetSideActive = targetSideTeam === nextMyTeam ? hostActiveSlots : guestActiveSlots;
            const hasFlowerVeil = targetTypes.includes('Grass') && targetSideActive.some((idx) => {
              const ally = targetSideTeam[idx];
              return ally && !ally.isFainted && ally.currentHp > 0 && ally.ability === 'Flower Veil';
            });
            if (hasFlowerVeil) {
              pushLog(`🌸 Flower Veil prevented ${target.nickname}'s stats from being lowered!`);
              return;
            }
          }

          const currentStage = target.statStages[statKey] || 0;
          if (stages > 0 && currentStage >= 6) {
            pushLog(`${target.nickname}'s ${STAT_DISPLAY_NAMES[statKey] || statKey} won't go any higher!`);
            return;
          }
          if (stages < 0 && currentStage <= -6) {
            pushLog(`${target.nickname}'s ${STAT_DISPLAY_NAMES[statKey] || statKey} won't go any lower!`);
            return;
          }

          const newStage = Math.max(-6, Math.min(6, currentStage + stages));
          target.statStages[statKey] = newStage;
          const direction = stages > 0 ? 'rose' : 'fell';
          const amountText = Math.abs(stages) >= 3 ? ' drastically!' : Math.abs(stages) === 2 ? ' sharply!' : '!';
          const statNameFormatted = STAT_DISPLAY_NAMES[statKey] || statKey;
          pushLog(`${target.nickname}'s ${statNameFormatted} ${direction}${amountText}`, {
            kind: 'stat',
            id: target.instanceId,
            dir: stages > 0 ? 'up' : 'down',
            amount: Math.abs(stages),
            stat: statKey
          });

          if (stages < 0) {
            if (target !== attacker) {
              if (target.ability === 'Defiant' && target.statStages.attack < 6) {
                target.statStages.attack = Math.min(6, target.statStages.attack + 2);
                pushLog(`⚔️ ${target.nickname}'s Defiant boosted its Attack sharply!`, {
                  kind: 'stat',
                  id: target.instanceId,
                  dir: 'up',
                  amount: 2,
                  stat: 'attack'
                });
              } else if (target.ability === 'Competitive' && target.statStages.spAtk < 6) {
                target.statStages.spAtk = Math.min(6, target.statStages.spAtk + 2);
                pushLog(`🔮 ${target.nickname}'s Competitive boosted its Sp. Atk sharply!`, {
                  kind: 'stat',
                  id: target.instanceId,
                  dir: 'up',
                  amount: 2,
                  stat: 'spAtk'
                });
              }
            }
            checkWhiteHerb(target);
          }
        };

        // --- NON-DAMAGING / STATUS MOVES EXECUTION ---
        if (move.category === 'Status' || move.power === 0) {
          // 1. Protect & Shield variants (consecutive Protect 1/3^n decay)
          if (PROTECT_MOVE_IDS.has(move.id)) {
            const successRate = getProtectSuccessRate(attacker.consecutiveProtectCount);
            if (Math.random() >= successRate) {
              attacker.consecutiveProtectCount = 0;
              attacker.lastMoveFailed = true;
              pushLog(`${attacker.nickname} used ${move.name}... but it failed!`);
              return;
            }
            attacker.consecutiveProtectCount = (attacker.consecutiveProtectCount ?? 0) + 1;
          }
          if (move.id === 'protect' || move.id === 'detect' || move.id === 'spiky_shield' || move.id === 'kings_shield') {
            if (move.id === 'kings_shield' && attacker.ability === 'Stance Change' && attacker.isBladeForme) {
              const prevAtk = attacker.maxStats.attack;
              const prevSpA = attacker.maxStats.spAtk;
              attacker.maxStats = {
                ...attacker.maxStats,
                attack: attacker.maxStats.defense,
                defense: prevAtk,
                spAtk: attacker.maxStats.spDef,
                spDef: prevSpA,
              };
              attacker.isBladeForme = false;
              pushLog(`🛡️ ${attacker.nickname} changed to Shield Forme!`, { kind: 'ability', id: attacker.instanceId });
            }
            attacker.isProtecting = true;
            attacker.protectType = (move.id === 'detect' ? 'protect' : move.id) as 'protect' | 'spiky_shield' | 'kings_shield';
            const shieldEmoji = move.id === 'spiky_shield' ? '🌵' : move.id === 'kings_shield' ? '⚔️' : '🛡️';
            pushLog(`${shieldEmoji} ${attacker.nickname} protected itself with ${move.name}!`);
            return;
          }
          if (move.id === 'quick_guard') {
            attackerActiveIndices.forEach((idx) => {
              const ally = attackerTeam[idx];
              if (ally && !ally.isFainted) {
                ally.isProtecting = true;
                ally.protectType = 'quick_guard';
              }
            });
            pushLog(`🛡️ Quick Guard protected ${attacker.nickname}'s side against priority moves!`);
            return;
          }
          if (move.id === 'wide_guard') {
            attackerActiveIndices.forEach((idx) => {
              const ally = attackerTeam[idx];
              if (ally && !ally.isFainted) {
                ally.isProtecting = true;
                ally.protectType = 'wide_guard';
              }
            });
            pushLog(`🛡️ Wide Guard protected ${attacker.nickname}'s side against spread moves!`);
            return;
          }

          // 2. Weather Moves
          if (move.id === 'sunny_day') {
            const turns = attacker.item === 'heat_rock' ? 8 : 5;
            activeField = { ...activeField, weather: 'Sun', weatherTurns: turns };
            conditionsSetThisTurn.add('weather');
            pushLog(`☀️ The sunlight turned harsh! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'rain_dance') {
            const turns = attacker.item === 'damp_rock' ? 8 : 5;
            activeField = { ...activeField, weather: 'Rain', weatherTurns: turns };
            conditionsSetThisTurn.add('weather');
            pushLog(`🌧️ Heavy rain began to fall! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'sandstorm') {
            const turns = attacker.item === 'smooth_rock' ? 8 : 5;
            activeField = { ...activeField, weather: 'Sandstorm', weatherTurns: turns };
            conditionsSetThisTurn.add('weather');
            pushLog(`⏳ A sandstorm kicked up! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'snowscape') {
            const turns = attacker.item === 'icy_rock' ? 8 : 5;
            activeField = { ...activeField, weather: 'Snow', weatherTurns: turns };
            conditionsSetThisTurn.add('weather');
            pushLog(`🌨️ It began to snow! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }

          // 3. Terrain Moves
          if (move.id === 'grassy_terrain' || move.id === 'electric_terrain' || move.id === 'psychic_terrain' || move.id === 'misty_terrain') {
            const turns = attacker.item === 'terrain_extender' ? 8 : 5;
            const terrainMap: Record<string, { t: 'Grassy' | 'Electric' | 'Psychic' | 'Misty'; msg: string }> = {
              grassy_terrain: { t: 'Grassy', msg: `🌿 The battlefield turned grassy! (${turns} turns)` },
              electric_terrain: { t: 'Electric', msg: `⚡ An electric current ran across the battlefield! (${turns} turns)` },
              psychic_terrain: { t: 'Psychic', msg: `🔮 The battlefield got weird! (${turns} turns)` },
              misty_terrain: { t: 'Misty', msg: `🌫️ Mist swirled around the battlefield! (${turns} turns)` },
            };
            const picked = terrainMap[move.id];
            activeField = { ...activeField, terrain: picked.t, terrainTurns: turns };
            conditionsSetThisTurn.add('terrain');
            pushLog(picked.msg, { kind: 'field', field: { ...activeField } });
            const allActive = [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])];
            checkTerrainSeeds(allActive, picked.t, pushLog);
            return;
          }

          // 4. Barriers, Tailwind & Trick Room
          if (move.id === 'tailwind') {
            if (isMyAction) {
              activeField = { ...activeField, tailwindTeam1: 4 };
              conditionsSetThisTurn.add('tailwindTeam1');
            } else {
              activeField = { ...activeField, tailwindTeam2: 4 };
              conditionsSetThisTurn.add('tailwindTeam2');
            }
            pushLog(`💨 The Tailwind blew from behind ${attacker.nickname}'s team! (4 turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'trick_room') {
            if (activeField.trickRoom && activeField.trickRoom > 0) {
              activeField = { ...activeField, trickRoom: 0 };
              pushLog(`🔄 ${attacker.nickname} reversed the dimensions back to normal!`, { kind: 'field', field: { ...activeField } });
            } else {
              activeField = { ...activeField, trickRoom: 5 };
              conditionsSetThisTurn.add('trickRoom');
              pushLog(`🔄 ${attacker.nickname} twisted the dimensions! (Trick Room active for 5 turns)`, { kind: 'field', field: { ...activeField } });
            }
            return;
          }
          if (move.id === 'reflect') {
            const turns = attacker.item === 'light_clay' ? 8 : 5;
            if (isMyAction) {
              activeField = { ...activeField, reflectTeam1: turns };
              conditionsSetThisTurn.add('reflectTeam1');
            } else {
              activeField = { ...activeField, reflectTeam2: turns };
              conditionsSetThisTurn.add('reflectTeam2');
            }
            pushLog(`🧱 Reflect raised ${attacker.nickname}'s team's Defense against physical moves! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'light_screen') {
            const turns = attacker.item === 'light_clay' ? 8 : 5;
            if (isMyAction) {
              activeField = { ...activeField, lightScreenTeam1: turns };
              conditionsSetThisTurn.add('lightScreenTeam1');
            } else {
              activeField = { ...activeField, lightScreenTeam2: turns };
              conditionsSetThisTurn.add('lightScreenTeam2');
            }
            pushLog(`✨ Light Screen raised ${attacker.nickname}'s team's Sp. Def against special moves! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }
          if (move.id === 'aurora_veil') {
            if (activeField.weather !== 'Snow') {
              pushLog(`${attacker.nickname} used Aurora Veil... but it failed! (Aurora Veil requires Snow)`);
              return;
            }
            const turns = attacker.item === 'light_clay' ? 8 : 5;
            if (isMyAction) {
              activeField = { ...activeField, auroraVeilTeam1: turns };
              conditionsSetThisTurn.add('auroraVeilTeam1');
            } else {
              activeField = { ...activeField, auroraVeilTeam2: turns };
              conditionsSetThisTurn.add('auroraVeilTeam2');
            }
            pushLog(`❄️ ${attacker.nickname} set up an Aurora Veil! (${turns} turns)`, { kind: 'field', field: { ...activeField } });
            return;
          }

          // 5. Field Stat Reset
          if (move.id === 'haze') {
            [...nextMyTeam, ...nextOppTeam].forEach((p) => {
              if (p.statStages) {
                p.statStages = { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 };
              }
            });
            pushLog(`🌫️ All stat changes were eliminated by Haze!`);
            return;
          }

          // 6. Healing & Recovery
          if (move.id === 'recover' || move.id === 'roost' || move.id === 'slack_off' || move.id === 'soft_boiled' || move.id === 'milk_drink') {
            if (move.id === 'milk_drink' && format === 'Doubles' && action.targetAlly) {
              const ally = getActiveAlly();
              if (!ally) {
                pushLog(`There was no ally for ${attacker.nickname}'s Milk Drink!`);
                attacker.lastMoveFailed = true;
                return;
              }
              if ((ally.healBlockTurns ?? 0) > 0) {
                pushLog(`🚫 ${ally.nickname} is prevented from healing by Heal Block!`);
                attacker.lastMoveFailed = true;
                return;
              }
              if (ally.currentHp >= ally.maxStats.hp) {
                pushLog(`${ally.nickname}'s HP is already full!`);
                return;
              }
              const healAmount = Math.max(1, Math.floor(ally.maxStats.hp / 2));
              ally.currentHp = Math.min(ally.maxStats.hp, ally.currentHp + healAmount);
              pushLog(`🥛 ${attacker.nickname} shared Milk Drink with ${ally.nickname}! (+${healAmount} HP)`, {
                kind: 'heal',
                id: ally.instanceId,
                amount: healAmount
              });
              return;
            }
            if ((attacker.healBlockTurns ?? 0) > 0) {
              pushLog(`🚫 ${attacker.nickname} is prevented from healing by Heal Block!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if (attacker.currentHp >= attacker.maxStats.hp) {
              pushLog(`${attacker.nickname}'s HP is already full!`);
              return;
            }
            const healAmount = Math.max(1, Math.floor(attacker.maxStats.hp / 2));
            attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + healAmount);
            pushLog(`💚 ${attacker.nickname} recovered 50% of its total HP! (+${healAmount} HP)`, {
              kind: 'heal',
              id: attacker.instanceId,
              amount: healAmount
            });
            return;
          }
          if (move.id === 'synthesis' || move.id === 'moonlight' || move.id === 'morning_sun') {
            if ((attacker.healBlockTurns ?? 0) > 0) {
              pushLog(`🚫 ${attacker.nickname} is prevented from healing by Heal Block!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if (attacker.currentHp >= attacker.maxStats.hp) {
              pushLog(`${attacker.nickname}'s HP is already full!`);
              return;
            }
            const frac = activeField.weather === 'Sun' ? 2 / 3 : (!activeField.weather || activeField.weather === 'Clear' ? 0.5 : 0.25);
            const healAmount = Math.max(1, Math.floor(attacker.maxStats.hp * frac));
            attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + healAmount);
            pushLog(`💚 ${attacker.nickname} restored ${healAmount} HP with ${move.name}!`, {
              kind: 'heal',
              id: attacker.instanceId,
              amount: healAmount
            });
            return;
          }
          if (move.id === 'rest') {
            if ((attacker.healBlockTurns ?? 0) > 0) {
              pushLog(`🚫 ${attacker.nickname} is prevented from healing by Heal Block!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if (attacker.currentHp >= attacker.maxStats.hp && !attacker.status) {
              pushLog(`${attacker.nickname} is already completely healthy!`);
              return;
            }
            const healAmount = Math.max(0, attacker.maxStats.hp - attacker.currentHp);
            attacker.currentHp = attacker.maxStats.hp;
            attacker.status = 'Sleep';
            attacker.sleepTurns = 2;
            pushLog(`💤 ${attacker.nickname} went to sleep and became healthy! (+${healAmount} HP)`, {
              kind: 'heal',
              id: attacker.instanceId,
              amount: healAmount
            });
            return;
          }
          if (move.id === 'heal_pulse') {
            const targetMon = format === 'Doubles' ? getActiveAlly() : attacker;
            if (!targetMon) {
              pushLog(`There was no ally for ${attacker.nickname}'s Heal Pulse!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if ((targetMon.healBlockTurns ?? 0) > 0) {
              pushLog(`🚫 ${targetMon.nickname} is prevented from healing by Heal Block!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if (targetMon.currentHp < targetMon.maxStats.hp) {
              const healFrac = attacker.ability === 'Mega Launcher' ? 0.75 : 0.5;
              const healAmount = Math.max(1, Math.floor(targetMon.maxStats.hp * healFrac));
              targetMon.currentHp = Math.min(targetMon.maxStats.hp, targetMon.currentHp + healAmount);
              pushLog(`💖 ${attacker.nickname} healed ${targetMon.nickname} with Heal Pulse! (+${healAmount} HP)`, {
                kind: 'heal',
                id: targetMon.instanceId,
                amount: healAmount
              });
            } else {
              pushLog(`${targetMon.nickname}'s HP is already full!`);
            }
            return;
          }
          if (move.id === 'growth') {
            const boost = activeField.weather === 'Sun' ? 2 : 1;
            applyStatStages(attacker, 'attack', boost);
            applyStatStages(attacker, 'spAtk', boost);
            return;
          }
          if (move.id === 'tidy_up') {
            activeField.stealthRockTeam1 = false;
            activeField.stealthRockTeam2 = false;
            activeField.toxicSpikesTeam1 = 0;
            activeField.toxicSpikesTeam2 = 0;
            [...nextMyTeam, ...nextOppTeam].forEach((p) => { p.substituteHp = undefined; });
            pushLog(`🧹 ${attacker.nickname} tidied up all hazards and substitutes!`, { kind: 'field', field: { ...activeField } });
            applyStatStages(attacker, 'attack', 1);
            applyStatStages(attacker, 'speed', 1);
            return;
          }
          if (move.id === 'life_dew') {
            attackerActiveIndices.forEach((idx) => {
              const ally = attackerTeam[idx];
              if (ally && !ally.isFainted && ally.currentHp < ally.maxStats.hp) {
                const healAmount = Math.max(1, Math.floor(ally.maxStats.hp / 4));
                ally.currentHp = Math.min(ally.maxStats.hp, ally.currentHp + healAmount);
                pushLog(`💧 ${ally.nickname} restored ${healAmount} HP!`, {
                  kind: 'heal',
                  id: ally.instanceId,
                  amount: healAmount
                });
              }
            });
            return;
          }
          if (move.id === 'wish') {
            const slotNum = attackerActiveIndices.indexOf(actorTeamIndex);
            const wishHeal = Math.max(1, Math.floor(attacker.maxStats.hp / 2));
            if (slotNum !== -1) {
              if (isMyAction) {
                activeField = { ...activeField, wishSlots1: { ...(activeField.wishSlots1 || {}), [slotNum]: { turns: 2, heal: wishHeal } } };
              } else {
                activeField = { ...activeField, wishSlots2: { ...(activeField.wishSlots2 || {}), [slotNum]: { turns: 2, heal: wishHeal } } };
              }
              pushLog(`🌟 ${attacker.nickname} made a wish!`);
            }
            return;
          }
          if (move.id === 'revival_blessing') {
            const faintedTeammate = attackerTeam.find((p) => p.isFainted || p.currentHp <= 0);
            if (faintedTeammate) {
              faintedTeammate.isFainted = false;
              faintedTeammate.currentHp = Math.max(1, Math.floor(faintedTeammate.maxStats.hp / 2));
              pushLog(`✨ Revival Blessing revived ${faintedTeammate.nickname} with 50% HP!`);
            } else {
              pushLog(`${attacker.nickname} used Revival Blessing... but no teammates are fainted!`);
            }
            return;
          }

          // 7. HP Manipulation Setup
          if (move.id === 'belly_drum') {
            const halfHp = Math.floor(attacker.maxStats.hp / 2);
            if (attacker.currentHp >= halfHp && attacker.statStages && attacker.statStages.attack < 6) {
              attacker.currentHp = halfHp;
              attacker.statStages.attack = 6;
              pushLog(`🥁 ${attacker.nickname} set its HP in half and maximized its Attack!`, {
                kind: 'stat',
                id: attacker.instanceId,
                dir: 'up',
                amount: 6,
                stat: 'attack'
              });
              if (attacker.currentHp <= halfHp && attacker.item === 'sitrus_berry' && !attacker.itemConsumed) {
                const berryHeal = Math.floor(attacker.maxStats.hp / 4);
                attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + berryHeal);
                attacker.itemConsumed = true;
                pushLog(`🫐 ${attacker.nickname} restored its health using its Sitrus Berry!`);
              }
            } else {
              pushLog(`${attacker.nickname} used Belly Drum... but it failed!`);
            }
            return;
          }
          if (move.id === 'substitute') {
            const cost = Math.floor(attacker.maxStats.hp / 4);
            if (attacker.substituteHp && attacker.substituteHp > 0) {
              pushLog(`${attacker.nickname} already has a substitute!`);
              attacker.lastMoveFailed = true;
            } else if (attacker.currentHp > cost) {
              attacker.currentHp -= cost;
              attacker.substituteHp = cost;
              pushLog(`🧸 ${attacker.nickname} put in a substitute! (-${cost} HP)`, {
                kind: 'damage',
                id: attacker.instanceId,
                amount: cost
              });
            } else {
              pushLog(`${attacker.nickname} used Substitute... but it failed!`);
              attacker.lastMoveFailed = true;
            }
            return;
          }

          // 8. Self & Ally Buffs (Swords Dance, Nasty Plot, Quiver Dance, Dragon Dance, Calm Mind, Bulk Up, Coaching, Helping Hand, After You, Shell Smash, Coil, Curse, Stockpile, Iron Defense)
          if (move.id === 'helping_hand') {
            const ally = getActiveAlly();
            if (ally) {
              ally.isHelpingHandActive = true;
              pushLog(`🤝 ${attacker.nickname} boosted ${ally.nickname}'s power with Helping Hand!`);
            } else {
              pushLog(`${attacker.nickname} used Helping Hand... but it failed!`);
              attacker.lastMoveFailed = true;
            }
            return;
          }
          if (move.id === 'after_you') {
            const ally = getActiveAlly();
            const allyTeamIdx = format === 'Doubles' ? attackerActiveIndices.find((idx) => idx !== actorTeamIndex) : undefined;
            const pendingAllyActionIdx = allyTeamIdx !== undefined
              ? pendingActionIndices.find((idx) => allActions[idx].isMyAction === isMyAction && allActions[idx].actorTeamIndex === allyTeamIdx)
              : undefined;
            if (ally && pendingAllyActionIdx !== undefined) {
              afterYouNextActionIdx = pendingAllyActionIdx;
              pushLog(`✨ ${attacker.nickname} cleared the way for ${ally.nickname} to act next!`);
            } else {
              pushLog(`${attacker.nickname} used After You... but it failed!`);
              attacker.lastMoveFailed = true;
            }
            return;
          }
          if (move.id === 'coaching') {
            const ally = getActiveAlly();
            const coachTarget = format === 'Doubles' ? (ally ?? (action.targetAlly ? undefined : attacker)) : attacker;
            if (!coachTarget) {
              pushLog(`${attacker.nickname} used Coaching... but there was no ally!`);
              attacker.lastMoveFailed = true;
              return;
            }
            applyStatStages(coachTarget, 'attack', 1);
            applyStatStages(coachTarget, 'defense', 1);
            return;
          }
          if (move.target === 'Self' && move.statChanges && move.statChanges.length > 0) {
            move.statChanges.forEach((sc) => {
              applyStatStages(attacker, sc.stat, sc.stages);
            });
            return;
          }

          // 9. Targeted Enemy Moves (Acquire defender & check immunities)
          const targetSlot = action.targetSlot || 0;
          let targetSlotIdx = defenderActiveIndices[targetSlot] ?? defenderActiveIndices[0];
          let defender = defenderTeam[targetSlotIdx];

          // Follow Me / Rage Powder redirection
          if (format === 'Doubles') {
            const redirectorIdx = defenderActiveIndices.find((idx) => {
              const p = defenderTeam[idx];
              if (!p || p.isFainted || p.currentHp <= 0 || !p.isFollowMeActive) return false;
              if (p.lastUsedMoveId === 'rage_powder') {
                const atkTypes = attacker.activeTypes || attacker.species.types;
                if (atkTypes.includes('Grass') || attacker.item === 'safety_goggles') return false;
              }
              return true;
            });
            if (redirectorIdx !== undefined && redirectorIdx !== targetSlotIdx) {
              targetSlotIdx = redirectorIdx;
              defender = defenderTeam[targetSlotIdx];
              pushLog(`${attacker.nickname}'s ${move.name} was redirected to ${defender.nickname}!`);
            }
          }

          if ((!defender || defender.isFainted || defender.currentHp <= 0) && format === 'Doubles') {
            const alternateSlotIdx = defenderActiveIndices.find(
              (idx) => idx !== targetSlotIdx && defenderTeam[idx] && !defenderTeam[idx].isFainted && defenderTeam[idx].currentHp > 0
            );
            if (alternateSlotIdx !== undefined) {
              targetSlotIdx = alternateSlotIdx;
              defender = defenderTeam[targetSlotIdx];
              pushLog(`${attacker.nickname}'s ${move.name} redirected to ${defender.nickname}!`);
            }
          }

          if (!defender || defender.isFainted || defender.currentHp <= 0) {
            pushLog(`There was no target for ${attacker.nickname}'s ${move.name}!`);
            return;
          }

          if (activeField.terrain === 'Psychic' && moveEffectivePriority > 0 && isGrounded(defender)) {
            pushLog(`🔮 Psychic Terrain protected ${defender.nickname} from ${attacker.nickname}'s ${move.name}!`);
            return;
          }

          // Armor Tail & Queenly Majesty block opposing priority moves targeting this side
          const activeDefenders = defenderTeam.filter((p) => p && !p.isFainted && p.currentHp > 0);
          const priorityBlocker = activeDefenders.find((p) => p.ability === 'Armor Tail' || p.ability === 'Queenly Majesty');
          if (priorityBlocker && moveEffectivePriority > 0) {
            pushLog(`👑 ${priorityBlocker.nickname}'s ${priorityBlocker.ability} blocked ${attacker.nickname}'s ${move.name}!`, {
              kind: 'ability',
              id: priorityBlocker.instanceId
            });
            return;
          }

          // Good as Gold prevents opposing Status moves
          if (defender.ability === 'Good as Gold' && move.category === 'Status') {
            pushLog(`🪙 ${defender.nickname}'s Good as Gold protected it from ${attacker.nickname}'s ${move.name}!`, {
              kind: 'ability',
              id: defender.instanceId
            });
            return;
          }

          // Dark-types are immune to Prankster-boosted Status moves
          if (attacker.ability === 'Prankster' && move.category === 'Status') {
            const defTypes = defender.activeTypes || defender.species.types;
            if (defTypes.includes('Dark')) {
              pushLog(`🌑 Dark-type Pokémon are immune to Prankster status moves!`);
              return;
            }
          }

          // Substitute blocks opposing status moves
          if (defender.substituteHp && defender.substituteHp > 0 && move.category === 'Status' && move.target !== 'Self') {
            pushLog(`🧸 ${defender.nickname}'s substitute blocked ${move.name}!`);
            return;
          }

          if (defender.isProtecting) {
            pushLog(`🛡️ ${defender.nickname} protected itself!`);
            return;
          }

          if (!checkMoveHit(move, attacker, defender)) {
            pushLog(`${attacker.nickname}'s ${move.name} missed ${defender.nickname}!`);
            return;
          }

          // Yawn: makes target drowsy (2 turns -> decrements at end of turn -> falls asleep at 0)
          if (move.id === 'yawn') {
            if (defender.status) {
              pushLog(`${defender.nickname} already has a status condition!`);
              attacker.lastMoveFailed = true;
              return;
            }
            if (defender.yawnTurns && defender.yawnTurns > 0) {
              pushLog(`${defender.nickname} is already drowsy!`);
              attacker.lastMoveFailed = true;
              return;
            }
            const sleepBlock = getSleepBlockReason(defender, defenderTeam, defenderActiveIndices);
            if (sleepBlock) {
              pushLog(sleepBlock, { kind: 'ability', id: defender.instanceId });
              return;
            }
            defender.yawnTurns = 2;
            pushLog(`🥱 ${defender.nickname} grew drowsy!`, { kind: 'status', id: defender.instanceId });
            return;
          }

          // Sleep moves: spore, sleep_powder, hypnosis
          if (move.id === 'spore' || move.id === 'sleep_powder' || move.id === 'hypnosis') {
            const defTypes = defender.activeTypes || defender.species.types;
            if ((move.id === 'spore' || move.id === 'sleep_powder') && defTypes.includes('Grass')) {
              pushLog(`🍃 Grass-type Pokémon are immune to powder moves!`);
              return;
            }
            const sleepBlock = getSleepBlockReason(defender, defenderTeam, defenderActiveIndices);
            if (sleepBlock) {
              pushLog(sleepBlock, { kind: 'ability', id: defender.instanceId });
              return;
            }
            defender.status = 'Sleep';
            defender.sleepTurns = rollSleepTurns();
            pushLog(`😴 ${defender.nickname} fell asleep!`, { kind: 'status', id: defender.instanceId });
            return;
          }

          // Burn move: will_o_wisp
          if (move.id === 'will_o_wisp') {
            const defTypes = defender.activeTypes || defender.species.types;
            if (defTypes.includes('Fire')) {
              pushLog(`🔥 Fire-type Pokémon cannot be burned!`);
              return;
            }
            if (activeField.terrain === 'Misty' && isGrounded(defender)) {
              pushLog(`🌫️ Misty Terrain protected ${defender.nickname} from status conditions!`);
              return;
            }
            if (defender.status) {
              pushLog(`${defender.nickname} already has a status condition!`);
              return;
            }
            if (defender.ability === 'Water Veil') {
              pushLog(`🛡️ ${defender.nickname}'s Water Veil prevents burns!`, { kind: 'ability', id: defender.instanceId });
              return;
            }
            defender.status = 'Burn';
            pushLog(`🔥 ${defender.nickname} was burned!`, { kind: 'status', id: defender.instanceId });
            if (defender.ability === 'Synchronize' && !attacker.status && !attacker.isFainted && !(attacker.activeTypes || attacker.species.types).includes('Fire')) {
              attacker.status = 'Burn';
              pushLog(`🔄 ${defender.nickname}'s Synchronize burned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
            }
            return;
          }

          // Paralysis move: thunder_wave
          if (move.id === 'thunder_wave') {
            const defTypes = defender.activeTypes || defender.species.types;
            if (defTypes.includes('Electric') || defTypes.includes('Ground')) {
              pushLog(`⚡ ${defender.nickname} is immune to Thunder Wave!`);
              return;
            }
            if (activeField.terrain === 'Misty' && isGrounded(defender)) {
              pushLog(`🌫️ Misty Terrain protected ${defender.nickname} from status conditions!`);
              return;
            }
            if (defender.status) {
              pushLog(`${defender.nickname} already has a status condition!`);
              return;
            }
            if (defender.ability === 'Limber') {
              pushLog(`🛡️ ${defender.nickname}'s Limber prevents paralysis!`, { kind: 'ability', id: defender.instanceId });
              return;
            }
            defender.status = 'Paralysis';
            pushLog(`⚡ ${defender.nickname} is paralyzed! It may be unable to move!`, { kind: 'status', id: defender.instanceId });
            if (defender.ability === 'Synchronize' && !attacker.status && !attacker.isFainted && !(attacker.activeTypes || attacker.species.types).includes('Electric')) {
              attacker.status = 'Paralysis';
              pushLog(`🔄 ${defender.nickname}'s Synchronize paralyzed ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
            }
            return;
          }

          // Poison move: toxic
          if (move.id === 'toxic') {
            const defTypes = defender.activeTypes || defender.species.types;
            if ((defTypes.includes('Poison') || defTypes.includes('Steel')) && attacker.ability !== 'Corrosion') {
              pushLog(`☠️ ${defender.nickname} is immune to poison!`);
              return;
            }
            if (activeField.terrain === 'Misty' && isGrounded(defender)) {
              pushLog(`🌫️ Misty Terrain protected ${defender.nickname} from status conditions!`);
              return;
            }
            if (defender.status) {
              pushLog(`${defender.nickname} already has a status condition!`);
              return;
            }
            if (defender.ability === 'Immunity') {
              pushLog(`🛡️ ${defender.nickname}'s Immunity prevents poisoning!`, { kind: 'ability', id: defender.instanceId });
              return;
            }
            defender.status = 'Poison';
            pushLog(`☠️ ${defender.nickname} was badly poisoned!`, { kind: 'status', id: defender.instanceId });
            if (defender.ability === 'Synchronize' && !attacker.status && !attacker.isFainted) {
              const atkTypes = attacker.activeTypes || attacker.species.types;
              if (!atkTypes.includes('Poison') && !atkTypes.includes('Steel')) {
                attacker.status = 'Poison';
                pushLog(`🔄 ${defender.nickname}'s Synchronize poisoned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
              }
            }
            return;
          }

          // Strength Sap
          if (move.id === 'strength_sap') {
            const atkMultiplier = getStatStageMultiplier(defender.statStages?.attack || 0);
            const effAtk = Math.max(1, Math.floor(defender.maxStats.attack * atkMultiplier));
            attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + effAtk);
            pushLog(`💚 ${attacker.nickname} restored ${effAtk} HP by sapping ${defender.nickname}'s strength!`, {
              kind: 'heal',
              id: attacker.instanceId,
              amount: effAtk
            });
            applyStatStages(defender, 'attack', -1);
            return;
          }

          // Parting Shot
          if (move.id === 'parting_shot') {
            applyStatStages(defender, 'attack', -1);
            applyStatStages(defender, 'spAtk', -1);
            const benchIdx = attackerTeam.findIndex(
              (p, i) => !attackerActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0
            );
            if (benchIdx !== -1) {
              const slotPos = attackerActiveIndices.indexOf(actorTeamIndex);
              const newPkmn = attackerTeam[benchIdx];
              if (slotPos !== -1 && newPkmn) {
                attackerActiveIndices[slotPos] = benchIdx;
                resetVolatileStatus(attacker);
                newPkmn.turnsOnField = 0;
                newPkmn.proteanUsed = false;
                pushLog(`🔄 ${attacker.nickname} parted and switched to ${newPkmn.nickname}!`, {
                  kind: 'switch',
                  id: newPkmn.instanceId
                });
                activeField = applyEntranceHazards(newPkmn, activeField, isMyAction, pushLog);
                if (!newPkmn.isFainted) {
                  const foes = defenderActiveIndices
                    .map((i) => defenderTeam[i])
                    .filter((f) => f && !f.isFainted && f.currentHp > 0);
                  const allies = attackerActiveIndices
                    .map((i) => attackerTeam[i])
                    .filter((a) => a && !a.isFainted && a.currentHp > 0);
                  activeField = checkEntranceAbilities(newPkmn, activeField, pushLog, foes, allies);
                }
              }
            }
            return;
          }

          // Whirlwind & Roar
          if (move.id === 'whirlwind' || move.id === 'roar') {
            const oppBench = defenderTeam
              .map((p, i) => ({ p, i }))
              .filter(({ p, i }) => !defenderActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
            if (oppBench.length > 0) {
              const chosen = oppBench[Math.floor(Math.random() * oppBench.length)];
              const defSlotPos = defenderActiveIndices.indexOf(targetSlotIdx);
              if (defSlotPos !== -1) {
                defenderActiveIndices[defSlotPos] = chosen.i;
                resetVolatileStatus(defender);
                chosen.p.turnsOnField = 0;
                chosen.p.proteanUsed = false;
                pushLog(`💨 ${move.name} forced ${defender.nickname} out! In came ${chosen.p.nickname}!`);
                activeField = applyEntranceHazards(chosen.p, activeField, !isMyAction, pushLog);
                if (!chosen.p.isFainted) {
                  const foes = attackerActiveIndices
                    .map((i) => attackerTeam[i])
                    .filter((f) => f && !f.isFainted && f.currentHp > 0);
                  const allies = defenderActiveIndices
                    .map((i) => defenderTeam[i])
                    .filter((a) => a && !a.isFainted && a.currentHp > 0);
                  activeField = checkEntranceAbilities(chosen.p, activeField, pushLog, foes, allies);
                }
              }
            } else {
              pushLog(`${attacker.nickname} used ${move.name}... but there was no replacement Pokémon!`);
            }
            return;
          }

          // Defog: Clears hazards on both sides, opposing screens, and active terrain
          if (move.id === 'defog') {
            activeField.stealthRockTeam1 = false;
            activeField.stealthRockTeam2 = false;
            activeField.toxicSpikesTeam1 = 0;
            activeField.toxicSpikesTeam2 = 0;
            if (isMyAction) {
              activeField.reflectTeam2 = 0;
              activeField.lightScreenTeam2 = 0;
              activeField.auroraVeilTeam2 = 0;
            } else {
              activeField.reflectTeam1 = 0;
              activeField.lightScreenTeam1 = 0;
              activeField.auroraVeilTeam1 = 0;
            }
            if (activeField.terrain && activeField.terrain !== 'None') {
              activeField.terrain = 'None';
              activeField.terrainTurns = 0;
            }
            applyStatStages(defender, 'evasion', -1);
            pushLog(`🌪️ ${attacker.nickname}'s Defog cleared away hazards, opposing screens, and terrain!`, { kind: 'field', field: { ...activeField } });
            return;
          }

          // Pain Split
          if (move.id === 'pain_split') {
            const avgHp = Math.max(1, Math.floor((attacker.currentHp + defender.currentHp) / 2));
            attacker.currentHp = Math.min(attacker.maxStats.hp, avgHp);
            defender.currentHp = Math.min(defender.maxStats.hp, avgHp);
            pushLog(`⚖️ ${attacker.nickname} and ${defender.nickname} shared their pain! (HP set to ${avgHp})`);
            return;
          }

          // Memento
          if (move.id === 'memento') {
            applyStatStages(defender, 'attack', -2);
            applyStatStages(defender, 'spAtk', -2);
            attacker.currentHp = 0;
            attacker.isFainted = true;
            pushLog(`💀 ${attacker.nickname} fainted to leave a Memento!`, { kind: 'faint', id: attacker.instanceId });
            return;
          }

          // Trick & Switcheroo
          if (move.id === 'trick' || move.id === 'switcheroo') {
            const userItem = attacker.item;
            attacker.item = defender.item;
            defender.item = userItem;
            attacker.lockedMoveId = undefined;
            defender.lockedMoveId = undefined;
            pushLog(`🔄 ${attacker.nickname} swapped items with ${defender.nickname}!`);
            return;
          }

          // Skill Swap
          if (move.id === 'skill_swap') {
            const userAb = attacker.ability;
            attacker.ability = defender.ability;
            defender.ability = userAb;
            pushLog(`🔄 ${attacker.nickname} swapped abilities with ${defender.nickname}!`);
            return;
          }

          // Leech Seed
          if (move.id === 'leech_seed') {
            const defTypes = defender.activeTypes || defender.species.types;
            if (defTypes.includes('Grass')) {
              pushLog(`🍃 Leech Seed does not affect Grass-type Pokémon!`);
              attacker.lastMoveFailed = true;
            } else if (defender.isSeeded) {
              pushLog(`${defender.nickname} is already seeded!`);
              attacker.lastMoveFailed = true;
            } else {
              defender.isSeeded = true;
              defender.seededBySide = isMyAction ? 'my' : 'opp';
              pushLog(`🌱 ${defender.nickname} was seeded!`);
            }
            return;
          }

          // Taunt, Encore, Disable, Quash
          if (move.id === 'taunt') {
            if (defender.tauntTurns && defender.tauntTurns > 0) {
              pushLog(`${defender.nickname} is already taunted!`);
              attacker.lastMoveFailed = true;
            } else {
              defender.tauntTurns = 3;
              pushLog(`🤬 ${defender.nickname} fell for the taunt! (Cannot use status moves for 3 turns)`);
            }
            return;
          }
          if (move.id === 'encore') {
            if (defender.lastUsedMoveId) {
              defender.encoreMoveId = defender.lastUsedMoveId;
              defender.encoreTurns = 3;
              const moveObj = MOVES_DATABASE[defender.lastUsedMoveId];
              pushLog(`👏 ${defender.nickname} received an encore for ${moveObj?.name || 'its move'}!`);
            } else {
              pushLog(`${attacker.nickname} used Encore... but it failed!`);
              attacker.lastMoveFailed = true;
            }
            return;
          }
          if (move.id === 'disable') {
            if (defender.lastUsedMoveId && !defender.disabledMoveId) {
              defender.disabledMoveId = defender.lastUsedMoveId;
              defender.disabledMoveTurns = 4;
              const moveObj = MOVES_DATABASE[defender.lastUsedMoveId];
              pushLog(`🚫 ${defender.nickname}'s ${moveObj?.name || 'move'} was disabled for 4 turns!`);
            } else {
              pushLog(`${attacker.nickname} used Disable... but it failed!`);
              attacker.lastMoveFailed = true;
            }
            return;
          }
          if (move.id === 'quash') {
            pushLog(`⏳ ${defender.nickname} was made to move last!`);
            return;
          }

          // Redirection, Hazards & Field Status
          if (move.id === 'follow_me' || move.id === 'rage_powder') {
            attacker.isFollowMeActive = true;
            pushLog(`🎯 ${attacker.nickname} drew all attention to itself!`);
            return;
          }
          if (move.id === 'destiny_bond') {
            attacker.isDestinyBond = true;
            pushLog(`👻 ${attacker.nickname} took its opponent with it in spirit!`);
            return;
          }
          if (move.id === 'imprison') {
            pushLog(`🔒 ${attacker.nickname} sealed any moves its opponents share with it!`);
            return;
          }
          if (move.id === 'perish_song') {
            [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])].forEach((pkmn) => {
              if (pkmn && !pkmn.isFainted && pkmn.ability !== 'Soundproof') {
                pkmn.perishCount = 3;
              }
            });
            pushLog(`🎵 All Pokémon hearing the song will faint in 3 turns!`);
            return;
          }
          if (move.id === 'stealth_rock') {
            if (isMyAction) {
              if (activeField.stealthRockTeam2) {
                pushLog(`Pointed stones are already floating around the opposing team!`);
              } else {
                activeField.stealthRockTeam2 = true;
                pushLog(`🪨 Pointed stones float in the air around the opposing team!`, { kind: 'field' });
              }
            } else {
              if (activeField.stealthRockTeam1) {
                pushLog(`Pointed stones are already floating around your team!`);
              } else {
                activeField.stealthRockTeam1 = true;
                pushLog(`🪨 Pointed stones float in the air around your team!`, { kind: 'field' });
              }
            }
            return;
          }
          if (move.id === 'toxic_spikes') {
            if (isMyAction) {
              const cur = activeField.toxicSpikesTeam2 || 0;
              if (cur >= 2) {
                pushLog(`Poison spikes can't be scattered any further!`);
              } else {
                activeField.toxicSpikesTeam2 = cur + 1;
                pushLog(`☠️ Poison spikes were scattered on the opposing field! (Layer ${cur + 1})`, { kind: 'field' });
              }
            } else {
              const cur = activeField.toxicSpikesTeam1 || 0;
              if (cur >= 2) {
                pushLog(`Poison spikes can't be scattered any further!`);
              } else {
                activeField.toxicSpikesTeam1 = cur + 1;
                pushLog(`☠️ Poison spikes were scattered around your team! (Layer ${cur + 1})`, { kind: 'field' });
              }
            }
            return;
          }

          // Fallback for any other status move with statChanges
          if (move.statChanges && move.statChanges.length > 0) {
            move.statChanges.forEach((sc) => {
              const targetMon = sc.target === 'Self' ? attacker : defender;
              applyStatStages(targetMon, sc.stat, sc.stages);
            });
            return;
          }

          return; // Finish Status Move execution
        }

        // --- DAMAGING MOVE PREPARATION ---
        // Damp blocks Explosion
        if (move.id === 'explosion') {
          const dampHolder = [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])]
            .find((p) => p && !p.isFainted && p.currentHp > 0 && p.ability === 'Damp');
          if (dampHolder) {
            pushLog(`💧 ${dampHolder.nickname}'s Damp prevented ${attacker.nickname} from using Explosion!`, {
              kind: 'ability',
              id: dampHolder.instanceId
            });
            return;
          }
        }

        // Stance Change (Aegislash): Switch into Blade Forme before attacking
        if (attacker.ability === 'Stance Change' && !attacker.isBladeForme) {
          const prevAtk = attacker.maxStats.attack;
          const prevSpA = attacker.maxStats.spAtk;
          attacker.maxStats = {
            ...attacker.maxStats,
            attack: attacker.maxStats.defense,
            defense: prevAtk,
            spAtk: attacker.maxStats.spDef,
            spDef: prevSpA,
          };
          attacker.isBladeForme = true;
          pushLog(`⚔️ ${attacker.nickname} changed to Blade Forme!`, { kind: 'ability', id: attacker.instanceId });
        }

        const isFairyAuraActive = [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])]
          .some((p) => p && !p.isFainted && p.currentHp > 0 && p.ability === 'Fairy Aura');

        const makeDefFieldFor = (targetMon: ActivePokemonState, targetIsAlly = false): CalcFieldConditions => {
          const targetSideIsTeam1 = targetIsAlly ? isMyAction : !isMyAction;
          const targetSideTeam = targetIsAlly ? attackerTeam : defenderTeam;
          const targetSideActive = targetIsAlly ? attackerActiveIndices : defenderActiveIndices;
          return {
            weather: activeField.weather,
            terrain: activeField.terrain,
            fairyAura: isFairyAuraActive,
            friendGuard: format === 'Doubles' && targetSideActive.some((idx) => {
              const ally = targetSideTeam[idx];
              return ally && !ally.isFainted && ally.currentHp > 0 && ally.instanceId !== targetMon.instanceId && ally.ability === 'Friend Guard';
            }),
            auroraVeil: targetSideIsTeam1
              ? Boolean(activeField.auroraVeilTeam1 && activeField.auroraVeilTeam1 > 0)
              : Boolean(activeField.auroraVeilTeam2 && activeField.auroraVeilTeam2 > 0),
            reflect: targetSideIsTeam1
              ? Boolean(activeField.reflectTeam1 && activeField.reflectTeam1 > 0)
              : Boolean(activeField.reflectTeam2 && activeField.reflectTeam2 > 0),
            lightScreen: targetSideIsTeam1
              ? Boolean(activeField.lightScreenTeam1 && activeField.lightScreenTeam1 > 0)
              : Boolean(activeField.lightScreenTeam2 && activeField.lightScreenTeam2 > 0),
          };
        };
        const defField: CalcFieldConditions = {
          weather: activeField.weather,
          terrain: activeField.terrain,
          fairyAura: isFairyAuraActive,
          auroraVeil: isMyAction
            ? Boolean(activeField.auroraVeilTeam2 && activeField.auroraVeilTeam2 > 0)
            : Boolean(activeField.auroraVeilTeam1 && activeField.auroraVeilTeam1 > 0),
          reflect: isMyAction
            ? Boolean(activeField.reflectTeam2 && activeField.reflectTeam2 > 0)
            : Boolean(activeField.reflectTeam1 && activeField.reflectTeam1 > 0),
          lightScreen: isMyAction
            ? Boolean(activeField.lightScreenTeam2 && activeField.lightScreenTeam2 > 0)
            : Boolean(activeField.lightScreenTeam1 && activeField.lightScreenTeam1 > 0),
        };
        const isDefAuroraActive = defField.auroraVeil || false;

        const tryEmergencyExit = (def: ActivePokemonState, prevHp: number) => {
          if (def.ability !== 'Emergency Exit' || def.isFainted || def.currentHp <= 0) return;
          const half = Math.floor(def.maxStats.hp / 2);
          if (prevHp > half && def.currentHp <= half) {
            const defIdx = defenderTeam.findIndex((p) => p.instanceId === def.instanceId);
            const defSlotPos = defenderActiveIndices.indexOf(defIdx);
            const benchIdx = defenderTeam.findIndex(
              (p, i) => !defenderActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0
            );
            if (defSlotPos !== -1 && benchIdx !== -1) {
              const incoming = defenderTeam[benchIdx];
              defenderActiveIndices[defSlotPos] = benchIdx;
              resetVolatileStatus(def);
              incoming.turnsOnField = 0;
              incoming.proteanUsed = false;
              pushLog(`🏃 ${def.nickname}'s Emergency Exit triggered! It retreated and sent out ${incoming.nickname}!`, {
                kind: 'ability',
                id: def.instanceId
              });
              activeField = applyEntranceHazards(incoming, activeField, !isMyAction, pushLog);
              if (!incoming.isFainted) {
                const foes = attackerActiveIndices.map((i) => attackerTeam[i]).filter((f) => f && !f.isFainted && f.currentHp > 0);
                const allies = defenderActiveIndices.map((i) => defenderTeam[i]).filter((a) => a && !a.isFainted && a.currentHp > 0);
                activeField = checkEntranceAbilities(incoming, activeField, pushLog, foes, allies);
              }
            }
          }
        };

        const applyMoveSecondaryEffects = (m: typeof move, atk: ActivePokemonState, def: ActivePokemonState, damageDealt: number) => {
          // Sheer Force negates secondary effects
          if (atk.ability === 'Sheer Force' && hasSecondaryEffect(m)) {
            return;
          }

          // 1. Flinch (e.g. Fake Out, Icicle Crash, Rock Slide, Iron Head, Headbutt)
          if (m.flinchChance && damageDealt > 0 && Math.random() * 100 < m.flinchChance) {
            if (def.ability === 'Inner Focus') {
              pushLog(`🛡️ ${def.nickname}'s Inner Focus prevents flinching!`, { kind: 'ability', id: def.instanceId });
            } else {
              def.isFlinched = true;
              pushLog(`💫 ${def.nickname} flinched!`);
              if (def.ability === 'Steadfast' && !def.isFainted) {
                applyStatStages(def, 'speed', 1);
              }
            }
          }

          // 2. Status Effects (Burn, Paralysis, Sleep, Poison, Freeze)
          if (m.statusEffect && !def.status && !def.isFainted) {
            const defTypesForStatus = def.activeTypes || def.species.types;
            if (m.statusEffect === 'Poison' && (defTypesForStatus.includes('Poison') || defTypesForStatus.includes('Steel')) && atk.ability !== 'Corrosion') {
              return;
            }
            const hasFlowerVeilStatus = defTypesForStatus.includes('Grass') && defenderActiveIndices.some((idx) => {
              const ally = defenderTeam[idx];
              return ally && !ally.isFainted && ally.currentHp > 0 && ally.ability === 'Flower Veil';
            });
            if (hasFlowerVeilStatus) {
              pushLog(`🌸 Flower Veil protected ${def.nickname} from status conditions!`);
              return;
            }
            if (activeField.terrain === 'Electric' && m.statusEffect === 'Sleep' && isGrounded(def)) {
              pushLog(`⚡ Electric Terrain prevented ${def.nickname} from falling asleep!`);
              return;
            }
            if (activeField.terrain === 'Misty' && isGrounded(def)) {
              pushLog(`🌫️ Misty Terrain protected ${def.nickname} from status conditions!`);
              return;
            }
            if (def.ability === 'Thermal Exchange' && m.statusEffect === 'Burn') {
              pushLog(`❄️ ${def.nickname}'s Thermal Exchange prevents burns!`, { kind: 'ability', id: def.instanceId });
              return;
            }
            if ((def.ability === 'Sweet Veil' || def.ability === 'Insomnia' || def.ability === 'Vital Spirit' || def.ability === 'Comatose') && m.statusEffect === 'Sleep') {
              pushLog(`🛡️ ${def.nickname}'s ${def.ability} prevents sleep!`, { kind: 'ability', id: def.instanceId });
              return;
            }
            if (def.ability === 'Leaf Guard' && activeField.weather === 'Sun') {
              pushLog(`🌿 ${def.nickname}'s Leaf Guard prevents status conditions in harsh sunlight!`, { kind: 'ability', id: def.instanceId });
              return;
            }

            const chance = m.statusChance ?? 100;
            if (Math.random() * 100 < chance) {
              def.status = m.statusEffect;
              if (m.statusEffect === 'Sleep') {
                def.sleepTurns = rollSleepTurns();
              }
              const statusEmoji: Record<string, string> = {
                Burn: '🔥',
                Paralysis: '⚡',
                Sleep: '😴',
                Poison: '☠️',
                Freeze: '❄️'
              };
              pushLog(`${statusEmoji[m.statusEffect] || '✨'} ${def.nickname} was afflicted with ${m.statusEffect}!`);
              if (def.ability === 'Synchronize' && !atk.status && !atk.isFainted && (m.statusEffect === 'Burn' || m.statusEffect === 'Paralysis' || m.statusEffect === 'Poison')) {
                atk.status = m.statusEffect;
                pushLog(`🔄 ${def.nickname}'s Synchronize passed ${m.statusEffect} back to ${atk.nickname}!`, { kind: 'status', id: atk.instanceId });
              }
            }
          }

          // 3. HP Drain (e.g. Bitter Blade, Giga Drain, Drain Punch, Leech Life, Matcha Gotcha)
          if (m.drainPercent && damageDealt > 0 && !atk.isFainted && atk.currentHp < atk.maxStats.hp) {
            const drained = Math.max(1, Math.floor((damageDealt * m.drainPercent) / 100));
            atk.currentHp = Math.min(atk.maxStats.hp, atk.currentHp + drained);
            pushLog(`💚 ${atk.nickname} drained ${drained} HP!`);
          }

          // 4. Stat Changes (e.g. Trop Kick, Snarl, Icy Wind, Moonblast, Shadow Ball, Close Combat, Make It Rain, Armor Cannon)
          if (m.statChanges && m.statChanges.length > 0) {
            m.statChanges.forEach((sc) => {
              const chance = sc.chance ?? 100;
              if (Math.random() * 100 <= chance) {
                const targetPkmn = sc.target === 'Self' ? atk : def;
                if (targetPkmn && !targetPkmn.isFainted) {
                  applyStatStages(targetPkmn, sc.stat, sc.stages);
                }
              }
            });
          }
        };

        if (move.target === 'SpreadEnemies' || isAllAdjacentMove) {
          // Hits all active defender slots in 2v2, PLUS active ally for AllAdjacent moves in Doubles
          const spreadTargets: { defender: ActivePokemonState; isAlly: boolean }[] = [];
          defenderActiveIndices.forEach((defSlotIdx) => {
            const d = defenderTeam[defSlotIdx];
            if (d && !d.isFainted && d.currentHp > 0) {
              spreadTargets.push({ defender: d, isAlly: false });
            }
          });
          if (format === 'Doubles' && isAllAdjacentMove) {
            attackerActiveIndices.forEach((allySlotIdx) => {
              if (allySlotIdx === actorTeamIndex) return;
              const allyMon = attackerTeam[allySlotIdx];
              if (allyMon && !allyMon.isFainted && allyMon.currentHp > 0) {
                spreadTargets.push({ defender: allyMon, isAlly: true });
              }
            });
          }

          spreadTargets.forEach(({ defender, isAlly }) => {
            if (defender && !defender.isFainted && defender.currentHp > 0) {
              // Telepathy protects ally from ally's spread attacks in Doubles
              if (isAlly && defender.ability === 'Telepathy' && attacker.ability !== 'Mold Breaker') {
                pushLog(`🧠 ${defender.nickname} avoided its ally's ${move.name} with Telepathy!`, {
                  kind: 'ability',
                  id: defender.instanceId
                });
                return;
              }

              // Psychic Terrain blocks opposing priority attacks against grounded targets
              if (!isAlly && activeField.terrain === 'Psychic' && moveEffectivePriority > 0 && isGrounded(defender)) {
                pushLog(`🔮 Psychic Terrain protected ${defender.nickname} from ${attacker.nickname}'s ${move.name}!`);
                return;
              }

              // Armor Tail & Queenly Majesty block opposing priority moves
              if (!isAlly) {
                const activeSpreadDefs = defenderTeam.filter((p) => p && !p.isFainted && p.currentHp > 0);
                const spreadPriorityBlocker = activeSpreadDefs.find((p) => p.ability === 'Armor Tail' || p.ability === 'Queenly Majesty');
                if (spreadPriorityBlocker && moveEffectivePriority > 0) {
                  pushLog(`👑 ${spreadPriorityBlocker.nickname}'s ${spreadPriorityBlocker.ability} blocked ${attacker.nickname}'s ${move.name}!`, {
                    kind: 'ability',
                    id: spreadPriorityBlocker.instanceId
                  });
                  return;
                }
              }

              let piercingMult = 1;
              if (defender.isProtecting) {
                if (defender.protectType === 'wide_guard') {
                  pushLog(`🛡️ Wide Guard protected ${defender.nickname} from ${move.name}!`);
                  return;
                }
                if (defender.protectType === 'quick_guard') {
                  if (moveEffectivePriority > 0) {
                    pushLog(`🛡️ Quick Guard protected ${defender.nickname} from ${move.name}!`);
                    return;
                  }
                } else if (attacker.ability === 'Piercing Drill' && makesContact(move)) {
                  piercingMult = 0.25;
                  pushLog(`🔩 ${attacker.nickname}'s Piercing Drill broke through ${defender.nickname}'s protection!`, {
                    kind: 'ability',
                    id: attacker.instanceId
                  });
                } else {
                  pushLog(`🛡️ ${defender.nickname} protected itself!`);
                  return;
                }
              }

              // Ground immunity: Levitate, Air Balloon, Earth Eater
              if (visualMoveType === 'Ground') {
                if (defender.ability === 'Levitate' && attacker.ability !== 'Mold Breaker') {
                  pushLog(`🎈 ${defender.nickname}'s Levitate made it immune to ${move.name}!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (defender.item === 'air_balloon' && !defender.itemConsumed) {
                  pushLog(`🎈 ${defender.nickname}'s Air Balloon made it immune to ${move.name}!`);
                  return;
                }
                if (defender.ability === 'Earth Eater' && attacker.ability !== 'Mold Breaker') {
                  const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                  defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                  pushLog(`🪨 ${defender.nickname}'s Earth Eater restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                  return;
                }
              }

              // Type Absorption Abilities (Flash Fire, Well-Baked Body, Water Absorb, Dry Skin, Storm Drain, Volt Absorb, Lightning Rod, Motor Drive, Sap Sipper)
              if (attacker.ability !== 'Mold Breaker') {
                if (visualMoveType === 'Fire' && defender.ability === 'Flash Fire') {
                  defender.hasFlashFireActive = true;
                  pushLog(`🔥 ${defender.nickname}'s Flash Fire absorbed the Fire attack and boosted its Fire power!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (visualMoveType === 'Fire' && defender.ability === 'Well-Baked Body') {
                  applyStatStages(defender, 'defense', 2);
                  pushLog(`🍞 ${defender.nickname}'s Well-Baked Body absorbed the Fire attack!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (visualMoveType === 'Water' && (defender.ability === 'Water Absorb' || defender.ability === 'Dry Skin')) {
                  const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                  defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                  pushLog(`💧 ${defender.nickname}'s ${defender.ability} restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                  return;
                }
                if (visualMoveType === 'Water' && defender.ability === 'Storm Drain') {
                  applyStatStages(defender, 'spAtk', 1);
                  pushLog(`🌊 ${defender.nickname}'s Storm Drain absorbed the Water attack!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (visualMoveType === 'Electric' && defender.ability === 'Volt Absorb') {
                  const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                  defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                  pushLog(`⚡ ${defender.nickname}'s Volt Absorb restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                  return;
                }
                if (visualMoveType === 'Electric' && defender.ability === 'Lightning Rod') {
                  applyStatStages(defender, 'spAtk', 1);
                  pushLog(`⚡ ${defender.nickname}'s Lightning Rod absorbed the Electric attack!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (visualMoveType === 'Electric' && defender.ability === 'Motor Drive') {
                  applyStatStages(defender, 'speed', 1);
                  pushLog(`⚡ ${defender.nickname}'s Motor Drive boosted its Speed!`, { kind: 'ability', id: defender.instanceId });
                  return;
                }
                if (visualMoveType === 'Grass' && defender.ability === 'Sap Sipper') {
                  defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                  pushLog(`🍃 ${defender.nickname}'s Sap Sipper boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
                  return;
                }
              }

              if (!checkMoveHit(move, attacker, defender)) {
                pushLog(`${attacker.nickname}'s attack missed ${defender.nickname}!`);
                return;
              }
              defender.timesHit = (defender.timesHit || 0) + 1;
              const targetDefField = makeDefFieldFor(defender, isAlly);
              const rawRes = calculateBattleDamage(attacker, defender, move, format, false, attackerTeam, Boolean(targetDefField.auroraVeil), targetDefField);
              const res = piercingMult < 1
                ? { ...rawRes, damage: rawRes.effectiveness > 0 ? Math.max(1, Math.floor(rawRes.damage * piercingMult)) : 0 }
                : rawRes;

              // Disguise Ability: Absorbs first damage hit
              if (defender.ability === 'Disguise' && !defender.isDisguiseBusted && res.damage > 0 && attacker.ability !== 'Mold Breaker') {
                defender.isDisguiseBusted = true;
                const disguiseDamage = Math.max(1, Math.floor(defender.maxStats.hp / 8));
                defender.currentHp = Math.max(0, defender.currentHp - disguiseDamage);
                pushLog(`🎭 ${defender.nickname}'s Disguise absorbed the hit and was busted!`, {
                  kind: 'damage',
                  id: defender.instanceId,
                  amount: disguiseDamage
                });
                if (defender.currentHp <= 0) {
                  defender.isFainted = true;
                  pushLog(`${defender.nickname} fainted!`);
                }
                return;
              }

              // Substitute absorption in spread moves
              if (defender.substituteHp && defender.substituteHp > 0 && !SOUND_MOVES.has(move.id)) {
                defender.substituteHp = Math.max(0, defender.substituteHp - res.damage);
                if (defender.substituteHp <= 0) {
                  defender.substituteHp = undefined;
                  pushLog(`🧸 The substitute took damage for ${defender.nickname} and faded!`);
                } else {
                  pushLog(`🧸 The substitute took ${res.damage} damage for ${defender.nickname}!`);
                }
                return;
              }

              const isFullHp = defender.currentHp === defender.maxStats.hp;
              const prevDefenderHp = defender.currentHp;
              defender.currentHp = Math.max(0, defender.currentHp - res.damage);

              const hasSturdy = defender.ability === 'Sturdy' && attacker.ability !== 'Mold Breaker';
              if (defender.currentHp <= 0 && isFullHp) {
                if (hasSturdy) {
                  defender.currentHp = 1;
                  pushLog(`🛡️ ${defender.nickname} endured the hit with Sturdy!`, { kind: 'ability', id: defender.instanceId });
                } else if (defender.item === 'focus_sash' && !defender.itemConsumed) {
                  defender.currentHp = 1;
                  defender.itemConsumed = true;
                  pushLog(`${defender.nickname} hung on using its Focus Sash!`);
                }
              }

              if (res.description) pushLog(res.description);
              pushLog(`${defender.nickname} took ${res.damage} damage!`, {
                kind: 'damage',
                id: defender.instanceId,
                amount: res.damage,
                eff: res.effectiveness,
                isCrit: res.isCrit
              });

              // Stamina Ability: Boosts Defense by 1 when hit
              if (defender.ability === 'Stamina' && defender.currentHp > 0 && res.damage > 0) {
                const curDef = defender.statStages.defense || 0;
                if (curDef < 6) {
                  defender.statStages.defense = curDef + 1;
                  pushLog(`🛡️ ${defender.nickname}'s Stamina boosted its Defense!`, {
                    kind: 'stat',
                    id: defender.instanceId,
                    dir: 'up',
                    stat: 'defense'
                  });
                }
              }

              // Weak Armor: -1 Def, +2 Spe on physical hit
              if (defender.ability === 'Weak Armor' && move.category === 'Physical' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.defense = Math.max(-6, (defender.statStages.defense || 0) - 1);
                defender.statStages.speed = Math.min(6, (defender.statStages.speed || 0) + 2);
                pushLog(`🛡️ ${defender.nickname}'s Weak Armor lowered Defense and sharply raised Speed!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'speed' });
              }

              // Thermal Exchange: +1 Atk on Fire hit
              if (defender.ability === 'Thermal Exchange' && move.type === 'Fire' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                pushLog(`❄️ ${defender.nickname}'s Thermal Exchange boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
              }

              // Justified: +1 Atk on Dark hit
              if (defender.ability === 'Justified' && move.type === 'Dark' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                pushLog(`⚔️ ${defender.nickname}'s Justified boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
              }

              // Berserk: +1 Sp. Atk when HP drops below 50%
              if (defender.ability === 'Berserk' && defender.currentHp > 0 && prevDefenderHp > Math.floor(defender.maxStats.hp / 2) && defender.currentHp <= Math.floor(defender.maxStats.hp / 2) && res.damage > 0) {
                defender.statStages.spAtk = Math.min(6, (defender.statStages.spAtk || 0) + 1);
                pushLog(`🐉 ${defender.nickname}'s Berserk boosted its Sp. Atk!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'spAtk' });
              }

              // Toxic Debris: Scatters Toxic Spikes when hit by opposing physical attack
              if (!isAlly && defender.ability === 'Toxic Debris' && move.category === 'Physical' && res.damage > 0) {
                if (isMyAction) {
                  const cur = activeField.toxicSpikesTeam1 || 0;
                  if (cur < 2) {
                    activeField.toxicSpikesTeam1 = cur + 1;
                    pushLog(`☠️ ${defender.nickname}'s Toxic Debris scattered poison spikes on your team's field!`, { kind: 'field' });
                  }
                } else {
                  const cur = activeField.toxicSpikesTeam2 || 0;
                  if (cur < 2) {
                    activeField.toxicSpikesTeam2 = cur + 1;
                    pushLog(`☠️ ${defender.nickname}'s Toxic Debris scattered poison spikes on opposing team's field!`, { kind: 'field' });
                  }
                }
              }
              
              if (defender.currentHp > 0 && defender.currentHp <= Math.floor(defender.maxStats.hp / 2) && defender.item === 'sitrus_berry' && !defender.itemConsumed) {
                defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + Math.floor(defender.maxStats.hp / 4));
                defender.itemConsumed = true;
                pushLog(`🫐 ${defender.nickname} restored its health using its Sitrus Berry!`);
              }

              // Thaw frozen defender if hit by a Fire-type damaging move or Scald/thawing move
              if (
                defender.status === 'Freeze' &&
                !defender.isFainted &&
                defender.currentHp > 0 &&
                res.damage > 0 &&
                shouldThawOnHit(visualMoveType, move.id)
              ) {
                defender.status = undefined;
                pushLog(`🔥 ${defender.nickname} was thawed out by ${move.name}!`, { kind: 'status', id: defender.instanceId });
              }

              // Psychic Noise: 2-turn Heal Block
              if (move.id === 'psychic_noise' && res.damage > 0 && !defender.isFainted && defender.currentHp > 0) {
                defender.healBlockTurns = 2;
                pushLog(`🔇 ${defender.nickname} was prevented from healing by Psychic Noise!`);
              }

              applyMoveSecondaryEffects(move, attacker, defender, res.damage);

              // Hazard clearing with Mortal Spin / Rapid Spin
              if ((move.id === 'mortal_spin' || move.id === 'rapid_spin') && !attacker.isFainted) {
                if (isMyAction) {
                  if (activeField.stealthRockTeam1 || activeField.toxicSpikesTeam1) {
                    activeField.stealthRockTeam1 = false;
                    activeField.toxicSpikesTeam1 = 0;
                    pushLog(`🌪️ ${attacker.nickname} blew away entry hazards from your team's field!`, { kind: 'field' });
                  }
                } else {
                  if (activeField.stealthRockTeam2 || activeField.toxicSpikesTeam2) {
                    activeField.stealthRockTeam2 = false;
                    activeField.toxicSpikesTeam2 = 0;
                    pushLog(`🌪️ ${attacker.nickname} blew away entry hazards from opposing team's field!`, { kind: 'field' });
                  }
                }
              }

              if (defender.currentHp <= 0) {
                defender.isFainted = true;
                pushLog(`${defender.nickname} fainted!`);
                if (defender.isDestinyBond && attacker && !attacker.isFainted && attacker.instanceId !== defender.instanceId) {
                  attacker.currentHp = 0;
                  attacker.isFainted = true;
                  pushLog(`👻 ${defender.nickname} took ${attacker.nickname} down with it via Destiny Bond!`, {
                    kind: 'faint',
                    id: attacker.instanceId
                  });
                }
                // Moxie
                if (attacker.ability === 'Moxie' && !attacker.isFainted) {
                  attacker.statStages.attack = Math.min(6, (attacker.statStages.attack || 0) + 1);
                  pushLog(`🐉 ${attacker.nickname}'s Moxie boosted its Attack!`, { kind: 'stat', id: attacker.instanceId, dir: 'up', stat: 'attack' });
                }
              }

              // Recoil damage calculation (Rock Head blocks recoil)
              if (move.recoilPercent && res.damage > 0 && !attacker.isFainted) {
                if (attacker.ability === 'Rock Head') {
                  pushLog(`🛡️ ${attacker.nickname}'s Rock Head protected it from recoil!`, { kind: 'ability', id: attacker.instanceId });
                } else {
                  const recoilDamage = Math.max(1, Math.floor((res.damage * move.recoilPercent) / 100));
                  attacker.currentHp = Math.max(0, attacker.currentHp - recoilDamage);
                  pushLog(`${attacker.nickname} took ${recoilDamage} recoil damage!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted from recoil!`);
                  }
                }
              }

              // Contact Retaliation abilities (Rough Skin, Flame Body, Static) and Rocky Helmet
              if (res.damage > 0 && !attacker.isFainted && makesContact(move)) {
                if (defender.item === 'rocky_helmet') {
                  const rockyDamage = Math.max(1, Math.floor(attacker.maxStats.hp / 6));
                  attacker.currentHp = Math.max(0, attacker.currentHp - rockyDamage);
                  pushLog(`💥 ${attacker.nickname} was hurt by ${defender.nickname}'s Rocky Helmet!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                }
                if (defender.ability === 'Rough Skin' && !attacker.isFainted) {
                  const roughDamage = Math.max(1, Math.floor(attacker.maxStats.hp / 8));
                  attacker.currentHp = Math.max(0, attacker.currentHp - roughDamage);
                  pushLog(`💥 ${attacker.nickname} was hurt by ${defender.nickname}'s Rough Skin!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                }
                if (defender.ability === 'Flame Body' && !attacker.isFainted && !attacker.status && Math.random() < 0.3) {
                  attacker.status = 'Burn';
                  pushLog(`🔥 ${defender.nickname}'s Flame Body burned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
                }
                if (defender.ability === 'Static' && !attacker.isFainted && !attacker.status && Math.random() < 0.3) {
                  attacker.status = 'Paralysis';
                  pushLog(`⚡ ${defender.nickname}'s Static paralyzed ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
                }
                if (attacker.ability === 'Poison Touch' && !defender.isFainted && !defender.status && Math.random() < 0.3) {
                  defender.status = 'Poison';
                  pushLog(`☠️ ${attacker.nickname}'s Poison Touch poisoned ${defender.nickname}!`, { kind: 'status', id: defender.instanceId });
                }
                if (defender.ability === 'Effect Spore' && !attacker.isFainted && !attacker.status && !(attacker.activeTypes || attacker.species.types).includes('Grass') && attacker.item !== 'safety_goggles' && Math.random() < 0.3) {
                  const r = Math.random();
                  const spStatus: 'Sleep' | 'Paralysis' | 'Poison' = r < 0.34 ? 'Sleep' : r < 0.67 ? 'Paralysis' : 'Poison';
                  attacker.status = spStatus;
                  if (spStatus === 'Sleep') attacker.sleepTurns = rollSleepTurns();
                  pushLog(`🍄 ${defender.nickname}'s Effect Spore afflicted ${attacker.nickname} with ${spStatus}!`, { kind: 'status', id: attacker.instanceId });
                }
              }

              // Normal Gem consumption (triggers Unburden!)
              if (res.damage > 0 && move.type === 'Normal' && attacker.item === 'normal_gem' && !attacker.itemConsumed) {
                attacker.itemConsumed = true;
                pushLog(`💎 ${attacker.nickname}'s Normal Gem powered up ${move.name}!`);
              }

              // Eject Button: Switch defender out on taking damage
              if (res.damage > 0 && !defender.isFainted && defender.currentHp > 0 && defender.item === 'eject_button' && !defender.itemConsumed) {
                const defIdx = defenderTeam.findIndex((p) => p.instanceId === defender.instanceId);
                const defSlotPos = defenderActiveIndices.indexOf(defIdx);
                const benchIdx = defenderTeam.findIndex((p, i) => !defenderActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
                if (defSlotPos !== -1 && benchIdx !== -1) {
                  defender.itemConsumed = true;
                  const incoming = defenderTeam[benchIdx];
                  defenderActiveIndices[defSlotPos] = benchIdx;
                  resetVolatileStatus(defender);
                  incoming.turnsOnField = 0;
                  incoming.proteanUsed = false;
                  pushLog(`🔴 ${defender.nickname}'s Eject Button activated! In came ${incoming.nickname}!`, { kind: 'switch', id: incoming.instanceId });
                  activeField = applyEntranceHazards(incoming, activeField, !isMyAction, pushLog);
                  if (!incoming.isFainted) {
                    const foes = attackerActiveIndices.map((i) => attackerTeam[i]).filter((f) => f && !f.isFainted && f.currentHp > 0);
                    const allies = defenderActiveIndices.map((i) => defenderTeam[i]).filter((a) => a && !a.isFainted && a.currentHp > 0);
                    activeField = checkEntranceAbilities(incoming, activeField, pushLog, foes, allies);
                  }
                }
              }

              // Red Card: Force attacker to switch out on dealing damage
              if (!isAlly && res.damage > 0 && !defender.isFainted && !attacker.isFainted && defender.item === 'red_card' && !defender.itemConsumed) {
                const atkBench = attackerTeam
                  .map((p, i) => ({ p, i }))
                  .filter(({ p, i }) => !attackerActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
                const atkSlotPos = attackerActiveIndices.indexOf(actorTeamIndex);
                if (atkSlotPos !== -1 && atkBench.length > 0) {
                  defender.itemConsumed = true;
                  const chosen = atkBench[Math.floor(Math.random() * atkBench.length)];
                  attackerActiveIndices[atkSlotPos] = chosen.i;
                  resetVolatileStatus(attacker);
                  chosen.p.turnsOnField = 0;
                  chosen.p.proteanUsed = false;
                  pushLog(`🟥 ${defender.nickname} held up its Red Card! ${attacker.nickname} was forced out for ${chosen.p.nickname}!`, { kind: 'switch', id: chosen.p.instanceId });
                  activeField = applyEntranceHazards(chosen.p, activeField, isMyAction, pushLog);
                  if (!chosen.p.isFainted) {
                    const foes = defenderActiveIndices.map((i) => defenderTeam[i]).filter((f) => f && !f.isFainted && f.currentHp > 0);
                    const allies = attackerActiveIndices.map((i) => attackerTeam[i]).filter((a) => a && !a.isFainted && a.currentHp > 0);
                    activeField = checkEntranceAbilities(chosen.p, activeField, pushLog, foes, allies);
                  }
                }
              }

              // Cursed Body
              if (res.damage > 0 && defender.ability === 'Cursed Body' && !attacker.disabledMoveId && Math.random() < 0.3) {
                attacker.disabledMoveId = move.id;
                attacker.disabledMoveTurns = 4;
                pushLog(`👻 ${defender.nickname}'s Cursed Body disabled ${attacker.nickname}'s ${move.name}!`, { kind: 'ability', id: defender.instanceId });
              }

              // Spicy Spray ability (burns attacker when hit)
              if (defender.ability === 'Spicy Spray' && res.damage > 0 && !attacker.isFainted && !attacker.status) {
                attacker.status = 'Burn';
                pushLog(`🌶️ ${defender.nickname}'s Spicy Spray burned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
              }

              // Incinerate: Burns up target's held Berry
              if (move.id === 'incinerate' && res.damage > 0 && defender.item && !defender.itemConsumed && defender.item.includes('berry')) {
                const burnedBerry = defender.item;
                defender.item = 'none';
                defender.itemConsumed = true;
                pushLog(`🔥 ${defender.nickname}'s ${burnedBerry} was burned up by Incinerate!`);
              }

              tryEmergencyExit(defender, prevDefenderHp);
            }
          });
          if (move.id === 'explosion' && !attacker.isFainted) {
            attacker.currentHp = 0;
            attacker.isFainted = true;
            pushLog(`💥 ${attacker.nickname} fainted from Explosion!`, { kind: 'faint', id: attacker.instanceId });
          }
        } else {
          // Single target attack
          const targetSlot = action.targetSlot || 0;
          let targetSlotIdx = defenderActiveIndices[targetSlot] ?? defenderActiveIndices[0];
          let defender = defenderTeam[targetSlotIdx];

          // Follow Me / Rage Powder redirection
          if (format === 'Doubles') {
            const redirectorIdx = defenderActiveIndices.find((idx) => {
              const p = defenderTeam[idx];
              if (!p || p.isFainted || p.currentHp <= 0 || !p.isFollowMeActive) return false;
              if (p.lastUsedMoveId === 'rage_powder') {
                const atkTypes = attacker.activeTypes || attacker.species.types;
                if (atkTypes.includes('Grass') || attacker.item === 'safety_goggles') return false;
              }
              return true;
            });
            if (redirectorIdx !== undefined && redirectorIdx !== targetSlotIdx) {
              targetSlotIdx = redirectorIdx;
              defender = defenderTeam[targetSlotIdx];
              pushLog(`${attacker.nickname}'s attack was redirected to ${defender.nickname}!`);
            }
          }

          // Mid-turn retargeting: if targeted enemy fainted mid-turn, redirect to remaining alive defender
          if ((!defender || defender.isFainted || defender.currentHp <= 0) && format === 'Doubles') {
            const alternateSlotIdx = defenderActiveIndices.find(
              (idx) => idx !== targetSlotIdx && defenderTeam[idx] && !defenderTeam[idx].isFainted && defenderTeam[idx].currentHp > 0
            );
            if (alternateSlotIdx !== undefined) {
              targetSlotIdx = alternateSlotIdx;
              defender = defenderTeam[targetSlotIdx];
              pushLog(`${attacker.nickname}'s attack redirected to ${defender.nickname}!`);
            }
          }

          if (defender && !defender.isFainted && defender.currentHp > 0) {
            // Psychic Terrain blocks priority attacks against grounded targets
            if (activeField.terrain === 'Psychic' && moveEffectivePriority > 0 && isGrounded(defender)) {
              pushLog(`🔮 Psychic Terrain protected ${defender.nickname} from ${attacker.nickname}'s ${move.name}!`);
              return;
            }

            // Armor Tail & Queenly Majesty block opposing priority moves
            const activeSingleDefs = defenderTeam.filter((p) => p && !p.isFainted && p.currentHp > 0);
            const singlePriorityBlocker = activeSingleDefs.find((p) => p.ability === 'Armor Tail' || p.ability === 'Queenly Majesty');
            if (singlePriorityBlocker && moveEffectivePriority > 0) {
              pushLog(`👑 ${singlePriorityBlocker.nickname}'s ${singlePriorityBlocker.ability} blocked ${attacker.nickname}'s ${move.name}!`, {
                kind: 'ability',
                id: singlePriorityBlocker.instanceId
              });
              return;
            }

            // Sucker Punch check: Fails if target already moved or selected non-damaging move
            if (move.id === 'sucker_punch') {
              const targetActIdx = allActions.findIndex((a) => a.actorTeamIndex === targetSlotIdx && a.isMyAction !== isMyAction);
              const targetMovedAlready = targetActIdx !== -1 && executedActionIndices.has(targetActIdx);
              const targetActionItem = targetActIdx !== -1 ? allActions[targetActIdx] : null;
              const targetMoveObj = targetActionItem?.action.type === 'MOVE' && targetActionItem.action.moveId ? MOVES_DATABASE[targetActionItem.action.moveId] : null;
              const isTargetAttacking = targetMoveObj && targetMoveObj.category !== 'Status';
              if (targetMovedAlready || !isTargetAttacking) {
                pushLog(`${attacker.nickname} used Sucker Punch... but it failed!`);
                attacker.lastMoveFailed = true;
                return;
              }
            }

            // Protection check
            let piercingMultSingle = 1;
            if (defender.isProtecting) {
              if (move.id === 'feint' || move.id === 'phantom_force') {
                defender.isProtecting = false;
                defender.protectType = undefined;
                pushLog(`🛡️ ${defender.nickname}'s protection was broken by ${move.name}!`);
              } else if (defender.protectType === 'wide_guard') {
                // Wide Guard does not protect against single-target attacks!
              } else if (defender.protectType === 'quick_guard') {
                if (moveEffectivePriority > 0) {
                  pushLog(`🛡️ Quick Guard protected ${defender.nickname} from ${move.name}!`);
                  attacker.lastMoveFailed = true;
                  return;
                }
              } else if (attacker.ability === 'Piercing Drill' && makesContact(move)) {
                piercingMultSingle = 0.25;
                pushLog(`🔩 ${attacker.nickname}'s Piercing Drill pierced through ${defender.nickname}'s protection!`, {
                  kind: 'ability',
                  id: attacker.instanceId
                });
              } else {
                if (move.id === 'high_jump_kick') {
                  const crashDmg = Math.max(1, Math.floor(attacker.maxStats.hp / 2));
                  attacker.currentHp = Math.max(0, attacker.currentHp - crashDmg);
                  pushLog(`🛡️ ${defender.nickname} protected itself!`);
                  pushLog(`💥 ${attacker.nickname} kept going and crashed! (-${crashDmg} HP)`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                  attacker.lastMoveFailed = true;
                  return;
                }
                if (defender.protectType === 'spiky_shield' && makesContact(move) && !attacker.isFainted) {
                  const spikeDmg = Math.max(1, Math.floor(attacker.maxStats.hp / 8));
                  attacker.currentHp = Math.max(0, attacker.currentHp - spikeDmg);
                  pushLog(`🌵 ${attacker.nickname} was hurt by ${defender.nickname}'s Spiky Shield! (-${spikeDmg} HP)`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                } else if (defender.protectType === 'kings_shield' && makesContact(move) && !attacker.isFainted) {
                  applyStatStages(attacker, 'attack', -1);
                }
                pushLog(`🛡️ ${defender.nickname} protected itself!`);
                attacker.lastMoveFailed = true;
                return;
              }
            }

            // Lightning Rod draws in single-target Electric moves
            if (move.type === 'Electric' && attacker.ability !== 'Mold Breaker') {
              const lrDefender = defenderTeam.find(
                (p, idx) => defenderActiveIndices.includes(idx) && p && !p.isFainted && p.currentHp > 0 && p.ability === 'Lightning Rod'
              );
              if (lrDefender) {
                lrDefender.statStages.spAtk = Math.min(6, (lrDefender.statStages.spAtk || 0) + 1);
                pushLog(`⚡ ${lrDefender.nickname}'s Lightning Rod drew in the Electric attack and boosted its Sp. Atk!`, {
                  kind: 'stat',
                  id: lrDefender.instanceId,
                  dir: 'up',
                  stat: 'spAtk'
                });
                return;
              }
            }

            // Ground immunity: Levitate, Air Balloon, Earth Eater
            if (visualMoveType === 'Ground') {
              if (defender.ability === 'Levitate' && attacker.ability !== 'Mold Breaker') {
                pushLog(`🎈 ${defender.nickname}'s Levitate made it immune to ${move.name}!`, { kind: 'ability', id: defender.instanceId });
                return;
              }
              if (defender.item === 'air_balloon' && !defender.itemConsumed) {
                pushLog(`🎈 ${defender.nickname}'s Air Balloon made it immune to ${move.name}!`);
                return;
              }
              if (defender.ability === 'Earth Eater' && attacker.ability !== 'Mold Breaker') {
                const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                pushLog(`🪨 ${defender.nickname}'s Earth Eater restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                return;
              }
            }

            // Type Absorption Abilities (Flash Fire, Well-Baked Body, Water Absorb, Dry Skin, Storm Drain, Volt Absorb, Motor Drive, Sap Sipper)
            if (attacker.ability !== 'Mold Breaker') {
              if (visualMoveType === 'Fire' && defender.ability === 'Flash Fire') {
                defender.hasFlashFireActive = true;
                pushLog(`🔥 ${defender.nickname}'s Flash Fire absorbed the Fire attack and boosted its Fire power!`, { kind: 'ability', id: defender.instanceId });
                return;
              }
              if (visualMoveType === 'Fire' && defender.ability === 'Well-Baked Body') {
                applyStatStages(defender, 'defense', 2);
                pushLog(`🍞 ${defender.nickname}'s Well-Baked Body absorbed the Fire attack!`, { kind: 'ability', id: defender.instanceId });
                return;
              }
              if (visualMoveType === 'Water' && (defender.ability === 'Water Absorb' || defender.ability === 'Dry Skin')) {
                const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                pushLog(`💧 ${defender.nickname}'s ${defender.ability} restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                return;
              }
              if (visualMoveType === 'Water' && defender.ability === 'Storm Drain') {
                applyStatStages(defender, 'spAtk', 1);
                pushLog(`🌊 ${defender.nickname}'s Storm Drain absorbed the Water attack!`, { kind: 'ability', id: defender.instanceId });
                return;
              }
              if (visualMoveType === 'Electric' && defender.ability === 'Volt Absorb') {
                const heal = Math.max(1, Math.floor(defender.maxStats.hp / 4));
                defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + heal);
                pushLog(`⚡ ${defender.nickname}'s Volt Absorb restored its HP! (+${heal} HP)`, { kind: 'heal', id: defender.instanceId, amount: heal });
                return;
              }
              if (visualMoveType === 'Electric' && defender.ability === 'Motor Drive') {
                applyStatStages(defender, 'speed', 1);
                pushLog(`⚡ ${defender.nickname}'s Motor Drive boosted its Speed!`, { kind: 'ability', id: defender.instanceId });
                return;
              }
              if (visualMoveType === 'Grass' && defender.ability === 'Sap Sipper') {
                defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                pushLog(`🍃 ${defender.nickname}'s Sap Sipper boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
                return;
              }
            }

            if (!checkMoveHit(move, attacker, defender)) {
              pushLog(`${attacker.nickname}'s attack missed ${defender.nickname}!`);
              if (move.id === 'high_jump_kick' || move.id === 'supercell_slam') {
                const crashDmg = Math.max(1, Math.floor(attacker.maxStats.hp / 2));
                attacker.currentHp = Math.max(0, attacker.currentHp - crashDmg);
                pushLog(`💥 ${attacker.nickname} kept going and crashed! (-${crashDmg} HP)`);
                if (attacker.currentHp <= 0) {
                  attacker.isFainted = true;
                  pushLog(`${attacker.nickname} fainted!`);
                }
              }
              attacker.lastMoveFailed = true;
              return;
            }

            const multiHitConfig = MULTI_HIT_CONFIGS[move.id];
            const totalHitsToAttempt = multiHitConfig
              ? (multiHitConfig.escalatingPower
                  ? 3
                  : multiHitConfig.maxHits === 2
                  ? 2
                  : multiHitConfig.maxHits === 10
                  ? 10
                  : attacker.item === 'loaded_dice'
                  ? 4 + (Math.random() < 0.5 ? 1 : 0)
                  : (() => { const r = Math.random(); return r < 0.35 ? 2 : r < 0.70 ? 3 : r < 0.85 ? 4 : 5; })())
              : 1;

            let hitsLanded = 0;
            let totalDamageDealt = 0;

            for (let hitNum = 1; hitNum <= totalHitsToAttempt; hitNum++) {
              if (defender.isFainted || defender.currentHp <= 0) break;
              if (hitNum > 1 && multiHitConfig?.perHitAccuracy) {
                if (!checkMoveHit(move, attacker, defender)) break;
              }

              let currentMove = move;
              if (multiHitConfig?.escalatingPower) {
                currentMove = { ...move, power: multiHitConfig.escalatingPower[hitNum - 1] || move.power };
              }

              defender.timesHit = (defender.timesHit || 0) + 1;
              const rawRes = calculateBattleDamage(attacker, defender, currentMove, format, false, attackerTeam, isDefAuroraActive, makeDefFieldFor(defender));
              const res = piercingMultSingle < 1
                ? { ...rawRes, damage: rawRes.effectiveness > 0 ? Math.max(1, Math.floor(rawRes.damage * piercingMultSingle)) : 0 }
                : rawRes;

              // Disguise Ability: Absorbs first damage hit
              if (defender.ability === 'Disguise' && !defender.isDisguiseBusted && res.damage > 0 && attacker.ability !== 'Mold Breaker') {
                defender.isDisguiseBusted = true;
                const disguiseDamage = Math.max(1, Math.floor(defender.maxStats.hp / 8));
                defender.currentHp = Math.max(0, defender.currentHp - disguiseDamage);
                pushLog(`🎭 ${defender.nickname}'s Disguise absorbed the hit and was busted!`, {
                  kind: 'damage',
                  id: defender.instanceId,
                  amount: disguiseDamage
                });
                hitsLanded++;
                if (defender.currentHp <= 0) {
                  defender.isFainted = true;
                  pushLog(`${defender.nickname} fainted!`);
                  break;
                }
                continue;
              }

              // Substitute Absorption
              if (defender.substituteHp && defender.substituteHp > 0 && !SOUND_MOVES.has(move.id)) {
                defender.substituteHp = Math.max(0, defender.substituteHp - res.damage);
                hitsLanded++;
                if (defender.substituteHp <= 0) {
                  defender.substituteHp = undefined;
                  pushLog(`🧸 The substitute took damage for ${defender.nickname} and faded!`);
                } else {
                  pushLog(`🧸 The substitute took ${res.damage} damage for ${defender.nickname}!`);
                }
                continue;
              }

              const isFullHp = defender.currentHp === defender.maxStats.hp;
              const prevDefenderHp = defender.currentHp;
              defender.currentHp = Math.max(0, defender.currentHp - res.damage);
              totalDamageDealt += res.damage;
              hitsLanded++;

              const hasSturdy = defender.ability === 'Sturdy' && attacker.ability !== 'Mold Breaker';
              if (defender.currentHp <= 0 && isFullHp) {
                if (hasSturdy) {
                  defender.currentHp = 1;
                  pushLog(`🛡️ ${defender.nickname} endured the hit with Sturdy!`, { kind: 'ability', id: defender.instanceId });
                } else if (defender.item === 'focus_sash' && !defender.itemConsumed) {
                  defender.currentHp = 1;
                  defender.itemConsumed = true;
                  pushLog(`${defender.nickname} hung on using its Focus Sash!`);
                }
              }

              if (!multiHitConfig && res.description) pushLog(res.description);
              pushLog(`${defender.nickname} took ${res.damage} damage!`, {
                kind: 'damage',
                id: defender.instanceId,
                amount: res.damage,
                eff: res.effectiveness,
                isCrit: res.isCrit
              });

              // Stamina Ability
              if (defender.ability === 'Stamina' && defender.currentHp > 0 && res.damage > 0) {
                const curDef = defender.statStages.defense || 0;
                if (curDef < 6) {
                  defender.statStages.defense = curDef + 1;
                  pushLog(`🛡️ ${defender.nickname}'s Stamina boosted its Defense!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'defense' });
                }
              }

              // Weak Armor
              if (defender.ability === 'Weak Armor' && move.category === 'Physical' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.defense = Math.max(-6, (defender.statStages.defense || 0) - 1);
                defender.statStages.speed = Math.min(6, (defender.statStages.speed || 0) + 2);
                pushLog(`🛡️ ${defender.nickname}'s Weak Armor lowered Defense and sharply raised Speed!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'speed' });
              }

              // Thermal Exchange
              if (defender.ability === 'Thermal Exchange' && move.type === 'Fire' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                pushLog(`❄️ ${defender.nickname}'s Thermal Exchange boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
              }

              // Justified
              if (defender.ability === 'Justified' && move.type === 'Dark' && defender.currentHp > 0 && res.damage > 0) {
                defender.statStages.attack = Math.min(6, (defender.statStages.attack || 0) + 1);
                pushLog(`⚔️ ${defender.nickname}'s Justified boosted its Attack!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'attack' });
              }

              // Berserk
              if (defender.ability === 'Berserk' && defender.currentHp > 0 && prevDefenderHp > Math.floor(defender.maxStats.hp / 2) && defender.currentHp <= Math.floor(defender.maxStats.hp / 2) && res.damage > 0) {
                defender.statStages.spAtk = Math.min(6, (defender.statStages.spAtk || 0) + 1);
                pushLog(`🐉 ${defender.nickname}'s Berserk boosted its Sp. Atk!`, { kind: 'stat', id: defender.instanceId, dir: 'up', stat: 'spAtk' });
              }

              // Toxic Debris
              if (defender.ability === 'Toxic Debris' && move.category === 'Physical' && res.damage > 0) {
                if (isMyAction) {
                  const cur = activeField.toxicSpikesTeam1 || 0;
                  if (cur < 2) {
                    activeField.toxicSpikesTeam1 = cur + 1;
                    pushLog(`☠️ ${defender.nickname}'s Toxic Debris scattered poison spikes on your team's field!`, { kind: 'field' });
                  }
                } else {
                  const cur = activeField.toxicSpikesTeam2 || 0;
                  if (cur < 2) {
                    activeField.toxicSpikesTeam2 = cur + 1;
                    pushLog(`☠️ ${defender.nickname}'s Toxic Debris scattered poison spikes on opposing team's field!`, { kind: 'field' });
                  }
                }
              }

              // Sitrus Berry (+ Cheek Pouch bonus heal)
              if (defender.currentHp > 0 && defender.currentHp <= Math.floor(defender.maxStats.hp / 2) && defender.item === 'sitrus_berry' && !defender.itemConsumed) {
                const sitrusHeal = Math.floor(defender.maxStats.hp / 4);
                const cheekBonus = defender.ability === 'Cheek Pouch' ? Math.floor(defender.maxStats.hp / 3) : 0;
                defender.currentHp = Math.min(defender.maxStats.hp, defender.currentHp + sitrusHeal + cheekBonus);
                defender.itemConsumed = true;
                pushLog(`🫐 ${defender.nickname} restored its health using its Sitrus Berry!${cheekBonus > 0 ? ' (Cheek Pouch bonus!)' : ''}`);
              }

              if (defender.currentHp <= 0) {
                defender.isFainted = true;
                pushLog(`${defender.nickname} fainted!`);
                if (defender.isDestinyBond && attacker && !attacker.isFainted && attacker.instanceId !== defender.instanceId) {
                  attacker.currentHp = 0;
                  attacker.isFainted = true;
                  pushLog(`👻 ${defender.nickname} took ${attacker.nickname} down with it via Destiny Bond!`, {
                    kind: 'faint',
                    id: attacker.instanceId
                  });
                }
                if (attacker.ability === 'Moxie' && !attacker.isFainted) {
                  attacker.statStages.attack = Math.min(6, (attacker.statStages.attack || 0) + 1);
                  pushLog(`🐉 ${attacker.nickname}'s Moxie boosted its Attack!`, { kind: 'stat', id: attacker.instanceId, dir: 'up', stat: 'attack' });
                }
                break;
              }
            }

            if (multiHitConfig && hitsLanded > 0) {
              pushLog(`Hit ${hitsLanded} time(s)!`);
            }

            if (hitsLanded > 0) {
              // Thaw frozen defender if hit by a Fire-type damaging move or Scald/thawing move
              if (
                defender.status === 'Freeze' &&
                !defender.isFainted &&
                defender.currentHp > 0 &&
                totalDamageDealt > 0 &&
                shouldThawOnHit(visualMoveType, move.id)
              ) {
                defender.status = undefined;
                pushLog(`🔥 ${defender.nickname} was thawed out by ${move.name}!`, { kind: 'status', id: defender.instanceId });
              }

              // Psychic Noise: 2-turn Heal Block
              if (move.id === 'psychic_noise' && totalDamageDealt > 0 && !defender.isFainted && defender.currentHp > 0) {
                defender.healBlockTurns = 2;
                pushLog(`🔇 ${defender.nickname} was prevented from healing by Psychic Noise!`);
              }

              applyMoveSecondaryEffects(move, attacker, defender, totalDamageDealt);

              // Scale Shot stat buffs/drops
              if (move.id === 'scale_shot' && !attacker.isFainted) {
                applyStatStages(attacker, 'defense', -1);
                applyStatStages(attacker, 'speed', 1);
              }

              // Stone Axe: Sets Stealth Rock
              if (move.id === 'stone_axe' && !attacker.isFainted) {
                if (isMyAction) {
                  if (!activeField.stealthRockTeam2) {
                    activeField.stealthRockTeam2 = true;
                    pushLog(`🪨 Pointed stones float in the air around the opposing team!`, { kind: 'field' });
                  }
                } else {
                  if (!activeField.stealthRockTeam1) {
                    activeField.stealthRockTeam1 = true;
                    pushLog(`🪨 Pointed stones float in the air around your team!`, { kind: 'field' });
                  }
                }
              }

              // Ice Spinner: Clears Terrain
              if (move.id === 'ice_spinner' && activeField.terrain && activeField.terrain !== 'None') {
                activeField.terrain = 'None';
                activeField.terrainTurns = 0;
                pushLog(`❄️ The terrain was destroyed by Ice Spinner!`, { kind: 'field', field: { ...activeField } });
              }

              // Brick Break & Psychic Fangs: Shatter opposing Reflect, Light Screen, and Aurora Veil
              if ((move.id === 'brick_break' || move.id === 'psychic_fangs') && hitsLanded > 0) {
                const hadScreens = isMyAction
                  ? Boolean(activeField.reflectTeam2 || activeField.lightScreenTeam2 || activeField.auroraVeilTeam2)
                  : Boolean(activeField.reflectTeam1 || activeField.lightScreenTeam1 || activeField.auroraVeilTeam1);
                if (hadScreens) {
                  if (isMyAction) {
                    activeField.reflectTeam2 = 0;
                    activeField.lightScreenTeam2 = 0;
                    activeField.auroraVeilTeam2 = 0;
                  } else {
                    activeField.reflectTeam1 = 0;
                    activeField.lightScreenTeam1 = 0;
                    activeField.auroraVeilTeam1 = 0;
                  }
                  pushLog(`💥 ${attacker.nickname}'s ${move.name} shattered the opposing team's barriers!`, { kind: 'field', field: { ...activeField } });
                }
              }

              // Clear Smog: Reset target's stat stages to 0
              if (move.id === 'clear_smog' && !defender.isFainted && defender.statStages) {
                defender.statStages = { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 };
                pushLog(`🌫️ ${defender.nickname}'s stat changes were eliminated by Clear Smog!`);
              }

              // Dragon Tail: Force target to switch out on hit
              if (move.id === 'dragon_tail' && !defender.isFainted && defender.currentHp > 0) {
                const oppBench = defenderTeam
                  .map((p, i) => ({ p, i }))
                  .filter(({ p, i }) => !defenderActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
                if (oppBench.length > 0) {
                  const chosen = oppBench[Math.floor(Math.random() * oppBench.length)];
                  const defSlotPos = defenderActiveIndices.indexOf(targetSlotIdx);
                  if (defSlotPos !== -1) {
                    defenderActiveIndices[defSlotPos] = chosen.i;
                    resetVolatileStatus(defender);
                    chosen.p.turnsOnField = 0;
                    chosen.p.proteanUsed = false;
                    pushLog(`🐉 ${defender.nickname} was dragged out! In came ${chosen.p.nickname}!`);
                    activeField = applyEntranceHazards(chosen.p, activeField, !isMyAction, pushLog);
                  }
                }
              }

              // Knock Off: Item removal
              if (move.id === 'knock_off' && defender.item && !defender.itemConsumed && defender.item !== 'none') {
                const isMegaStone = defender.item.endsWith('ite') || defender.item.endsWith('ite_x') || defender.item.endsWith('ite_y') || defender.item.endsWith('ite_z');
                if (!isMegaStone) {
                  const knocked = defender.item;
                  defender.item = 'none';
                  defender.itemConsumed = true;
                  defender.lockedMoveId = undefined;
                  pushLog(`💥 ${attacker.nickname} knocked off ${defender.nickname}'s ${knocked}!`);
                }
              }

              // Steel Beam: 50% max HP recoil
              if (move.id === 'steel_beam' && !attacker.isFainted) {
                const beamCost = Math.max(1, Math.ceil(attacker.maxStats.hp / 2));
                attacker.currentHp = Math.max(0, attacker.currentHp - beamCost);
                pushLog(`💥 ${attacker.nickname} took ${beamCost} recoil damage from Steel Beam!`, {
                  kind: 'damage',
                  id: attacker.instanceId,
                  amount: beamCost
                });
                if (attacker.currentHp <= 0) {
                  attacker.isFainted = true;
                  pushLog(`${attacker.nickname} fainted!`, { kind: 'faint', id: attacker.instanceId });
                }
              }

              // Bug Bite: Berry consumption
              if (move.id === 'bug_bite' && defender.item && !defender.itemConsumed && defender.item.includes('berry') && !attacker.isFainted) {
                const berry = defender.item;
                defender.item = 'none';
                defender.itemConsumed = true;
                const healAmt = Math.max(1, Math.floor(attacker.maxStats.hp / 4));
                attacker.currentHp = Math.min(attacker.maxStats.hp, attacker.currentHp + healAmt);
                pushLog(`🐛 ${attacker.nickname} stole and ate ${defender.nickname}'s ${berry}! (+${healAmt} HP)`, {
                  kind: 'heal',
                  id: attacker.instanceId,
                  amount: healAmt
                });
              }

              // Sparkling Aria: Cures Burn
              if (move.id === 'sparkling_aria' && defender.status === 'Burn' && !defender.isFainted) {
                defender.status = undefined;
                pushLog(`💧 ${defender.nickname}'s burn was cured by Sparkling Aria!`, { kind: 'status', id: defender.instanceId });
              }

              // Dire Claw: 50% random status
              if (move.id === 'dire_claw' && !defender.status && !defender.isFainted && Math.random() < 0.5) {
                const r = Math.random();
                const eff: 'Poison' | 'Paralysis' | 'Sleep' = r < 0.4 ? 'Poison' : r < 0.7 ? 'Paralysis' : 'Sleep';
                defender.status = eff;
                if (eff === 'Sleep') defender.sleepTurns = rollSleepTurns();
                pushLog(`✨ Dire Claw afflicted ${defender.nickname} with ${eff}!`, { kind: 'status', id: defender.instanceId });
              }

              // Throat Chop: 2-turn sound move seal
              if (move.id === 'throat_chop' && !defender.isFainted) {
                defender.throatChopTurns = 2;
                pushLog(`🔇 ${defender.nickname} cannot use sound moves for 2 turns!`);
              }

              // Hazard clearing with Mortal Spin / Rapid Spin
              if ((move.id === 'mortal_spin' || move.id === 'rapid_spin') && !attacker.isFainted) {
                if (isMyAction) {
                  if (activeField.stealthRockTeam1 || activeField.toxicSpikesTeam1) {
                    activeField.stealthRockTeam1 = false;
                    activeField.toxicSpikesTeam1 = 0;
                    pushLog(`🌪️ ${attacker.nickname} blew away entry hazards from your team's field!`, { kind: 'field' });
                  }
                } else {
                  if (activeField.stealthRockTeam2 || activeField.toxicSpikesTeam2) {
                    activeField.stealthRockTeam2 = false;
                    activeField.toxicSpikesTeam2 = 0;
                    pushLog(`🌪️ ${attacker.nickname} blew away entry hazards from opposing team's field!`, { kind: 'field' });
                  }
                }
              }

              // Recoil damage calculation (Rock Head blocks recoil)
              if (move.recoilPercent && totalDamageDealt > 0 && !attacker.isFainted) {
                if (attacker.ability === 'Rock Head') {
                  pushLog(`🛡️ ${attacker.nickname}'s Rock Head protected it from recoil!`, { kind: 'ability', id: attacker.instanceId });
                } else {
                  const recoilDamage = Math.max(1, Math.floor((totalDamageDealt * move.recoilPercent) / 100));
                  attacker.currentHp = Math.max(0, attacker.currentHp - recoilDamage);
                  pushLog(`${attacker.nickname} took ${recoilDamage} recoil damage!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted from recoil!`);
                  }
                }
              }

              // Contact Retaliation abilities (Rough Skin, Flame Body, Static) and Rocky Helmet
              if (totalDamageDealt > 0 && !attacker.isFainted && makesContact(move)) {
                if (defender.item === 'rocky_helmet') {
                  const rockyDamage = Math.max(1, Math.floor(attacker.maxStats.hp / 6));
                  attacker.currentHp = Math.max(0, attacker.currentHp - rockyDamage);
                  pushLog(`💥 ${attacker.nickname} was hurt by ${defender.nickname}'s Rocky Helmet!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                }
                if (defender.ability === 'Rough Skin' && !attacker.isFainted) {
                  const roughDamage = Math.max(1, Math.floor(attacker.maxStats.hp / 8));
                  attacker.currentHp = Math.max(0, attacker.currentHp - roughDamage);
                  pushLog(`💥 ${attacker.nickname} was hurt by ${defender.nickname}'s Rough Skin!`);
                  if (attacker.currentHp <= 0) {
                    attacker.isFainted = true;
                    pushLog(`${attacker.nickname} fainted!`);
                  }
                }
                if (defender.ability === 'Flame Body' && !attacker.isFainted && !attacker.status && Math.random() < 0.3) {
                  attacker.status = 'Burn';
                  pushLog(`🔥 ${defender.nickname}'s Flame Body burned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
                }
                if (defender.ability === 'Static' && !attacker.isFainted && !attacker.status && Math.random() < 0.3) {
                  attacker.status = 'Paralysis';
                  pushLog(`⚡ ${defender.nickname}'s Static paralyzed ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
                }
                if (attacker.ability === 'Poison Touch' && !defender.isFainted && !defender.status && Math.random() < 0.3) {
                  defender.status = 'Poison';
                  pushLog(`☠️ ${attacker.nickname}'s Poison Touch poisoned ${defender.nickname}!`, { kind: 'status', id: defender.instanceId });
                }
                if (defender.ability === 'Effect Spore' && !attacker.isFainted && !attacker.status && !(attacker.activeTypes || attacker.species.types).includes('Grass') && attacker.item !== 'safety_goggles' && Math.random() < 0.3) {
                  const r = Math.random();
                  const spStatus: 'Sleep' | 'Paralysis' | 'Poison' = r < 0.34 ? 'Sleep' : r < 0.67 ? 'Paralysis' : 'Poison';
                  attacker.status = spStatus;
                  if (spStatus === 'Sleep') attacker.sleepTurns = rollSleepTurns();
                  pushLog(`🍄 ${defender.nickname}'s Effect Spore afflicted ${attacker.nickname} with ${spStatus}!`, { kind: 'status', id: attacker.instanceId });
                }
              }

              // Normal Gem consumption (triggers Unburden!)
              if (totalDamageDealt > 0 && move.type === 'Normal' && attacker.item === 'normal_gem' && !attacker.itemConsumed) {
                attacker.itemConsumed = true;
                pushLog(`💎 ${attacker.nickname}'s Normal Gem powered up ${move.name}!`);
              }

              // Eject Button: Switch defender out on taking damage
              if (totalDamageDealt > 0 && !defender.isFainted && defender.currentHp > 0 && defender.item === 'eject_button' && !defender.itemConsumed) {
                const defIdx = defenderTeam.findIndex((p) => p.instanceId === defender.instanceId);
                const defSlotPos = defenderActiveIndices.indexOf(defIdx);
                const benchIdx = defenderTeam.findIndex((p, i) => !defenderActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
                if (defSlotPos !== -1 && benchIdx !== -1) {
                  defender.itemConsumed = true;
                  const incoming = defenderTeam[benchIdx];
                  defenderActiveIndices[defSlotPos] = benchIdx;
                  resetVolatileStatus(defender);
                  incoming.turnsOnField = 0;
                  incoming.proteanUsed = false;
                  pushLog(`🔴 ${defender.nickname}'s Eject Button activated! In came ${incoming.nickname}!`, { kind: 'switch', id: incoming.instanceId });
                  activeField = applyEntranceHazards(incoming, activeField, !isMyAction, pushLog);
                  if (!incoming.isFainted) {
                    const foes = attackerActiveIndices.map((i) => attackerTeam[i]).filter((f) => f && !f.isFainted && f.currentHp > 0);
                    const allies = defenderActiveIndices.map((i) => defenderTeam[i]).filter((a) => a && !a.isFainted && a.currentHp > 0);
                    activeField = checkEntranceAbilities(incoming, activeField, pushLog, foes, allies);
                  }
                }
              }

              // Red Card: Force attacker to switch out on dealing damage
              if (totalDamageDealt > 0 && !defender.isFainted && !attacker.isFainted && defender.item === 'red_card' && !defender.itemConsumed) {
                const atkBench = attackerTeam
                  .map((p, i) => ({ p, i }))
                  .filter(({ p, i }) => !attackerActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0);
                const atkSlotPos = attackerActiveIndices.indexOf(actorTeamIndex);
                if (atkSlotPos !== -1 && atkBench.length > 0) {
                  defender.itemConsumed = true;
                  const chosen = atkBench[Math.floor(Math.random() * atkBench.length)];
                  attackerActiveIndices[atkSlotPos] = chosen.i;
                  resetVolatileStatus(attacker);
                  chosen.p.turnsOnField = 0;
                  chosen.p.proteanUsed = false;
                  pushLog(`🟥 ${defender.nickname} held up its Red Card! ${attacker.nickname} was forced out for ${chosen.p.nickname}!`, { kind: 'switch', id: chosen.p.instanceId });
                  activeField = applyEntranceHazards(chosen.p, activeField, isMyAction, pushLog);
                  if (!chosen.p.isFainted) {
                    const foes = defenderActiveIndices.map((i) => defenderTeam[i]).filter((f) => f && !f.isFainted && f.currentHp > 0);
                    const allies = attackerActiveIndices.map((i) => attackerTeam[i]).filter((a) => a && !a.isFainted && a.currentHp > 0);
                    activeField = checkEntranceAbilities(chosen.p, activeField, pushLog, foes, allies);
                  }
                }
              }

              // Cursed Body
              if (totalDamageDealt > 0 && defender.ability === 'Cursed Body' && !attacker.disabledMoveId && Math.random() < 0.3) {
                attacker.disabledMoveId = move.id;
                attacker.disabledMoveTurns = 4;
                pushLog(`👻 ${defender.nickname}'s Cursed Body disabled ${attacker.nickname}'s ${move.name}!`, { kind: 'ability', id: defender.instanceId });
              }

              // Spicy Spray ability
              if (defender.ability === 'Spicy Spray' && totalDamageDealt > 0 && !attacker.isFainted && !attacker.status) {
                attacker.status = 'Burn';
                pushLog(`🌶️ ${defender.nickname}'s Spicy Spray burned ${attacker.nickname}!`, { kind: 'status', id: attacker.instanceId });
              }

              if (hitsLanded > 0) {
                const startHp = defender.currentHp + totalDamageDealt;
                tryEmergencyExit(defender, startHp);
              }

              // Pivot moves: U-turn, Flip Turn, Volt Switch
              if (
                (move.id === 'u_turn' || move.id === 'flip_turn' || move.id === 'volt_switch') &&
                !attacker.isFainted &&
                attacker.currentHp > 0 &&
                attackerActiveIndices.includes(actorTeamIndex)
              ) {
                const benchIdx = attackerTeam.findIndex(
                  (p, i) => !attackerActiveIndices.includes(i) && !p.isFainted && p.currentHp > 0
                );
                if (benchIdx !== -1) {
                  const slotPos = attackerActiveIndices.indexOf(actorTeamIndex);
                  const newPkmn = attackerTeam[benchIdx];
                  if (slotPos !== -1 && newPkmn) {
                    attackerActiveIndices[slotPos] = benchIdx;
                    resetVolatileStatus(attacker);
                    newPkmn.turnsOnField = 0;
                    newPkmn.proteanUsed = false;
                    pushLog(`🔄 ${attacker.nickname} pivoted and switched to ${newPkmn.nickname}!`, {
                      kind: 'switch',
                      id: newPkmn.instanceId
                    });
                    activeField = applyEntranceHazards(newPkmn, activeField, isMyAction, pushLog);
                    if (!newPkmn.isFainted) {
                      const foes = defenderActiveIndices
                        .map((i) => defenderTeam[i])
                        .filter((f) => f && !f.isFainted && f.currentHp > 0);
                      const allies = attackerActiveIndices
                        .map((i) => attackerTeam[i])
                        .filter((a) => a && !a.isFainted && a.currentHp > 0);
                      activeField = checkEntranceAbilities(newPkmn, activeField, pushLog, foes, allies);
                    }
                  }
                }
              }
            }
          }
        }
      }
    };

    while (pendingActionIndices.length > 0) {
      let nextIdx: number;
      if (afterYouNextActionIdx !== null) {
        const forcedPos = pendingActionIndices.indexOf(afterYouNextActionIdx);
        afterYouNextActionIdx = null;
        if (forcedPos !== -1) {
          nextIdx = pendingActionIndices.splice(forcedPos, 1)[0];
          executeQueuedAction(allActions[nextIdx], nextIdx);
          continue;
        }
      }

      pendingActionIndices.sort((idxA, idxB) => {
        const a = allActions[idxA];
        const b = allActions[idxB];
        const pkmnA = (a.isMyAction ? nextMyTeam : nextOppTeam)[a.actorTeamIndex];
        const pkmnB = (b.isMyAction ? nextMyTeam : nextOppTeam)[b.actorTeamIndex];

        const prioA = getActionPriority(a.action, pkmnA);
        const prioB = getActionPriority(b.action, pkmnB);
        if (prioB !== prioA) return prioB - prioA;

        // Stall moves last within its priority bracket (for non-SWITCH moves)
        const stallA = a.action.type === 'MOVE' && pkmnA?.ability === 'Stall' ? 1 : 0;
        const stallB = b.action.type === 'MOVE' && pkmnB?.ability === 'Stall' ? 1 : 0;
        if (stallA !== stallB) return stallA - stallB;

        const spdA = getEffectiveSpeed(pkmnA, a.isMyAction, a.action);
        const spdB = getEffectiveSpeed(pkmnB, b.isMyAction, b.action);
        const speedDiff = activeField.trickRoom && activeField.trickRoom > 0 ? spdA - spdB : spdB - spdA;
        if (speedDiff !== 0) return speedDiff;

        return b.randomTiebreaker - a.randomTiebreaker;
      });

      nextIdx = pendingActionIndices.shift()!;
      executeQueuedAction(allActions[nextIdx], nextIdx);
    }

    // Clear single-turn temporary flags (protect, flinch, helping hand, follow me, destiny bond)
    nextMyTeam.forEach((p) => {
      p.isProtecting = false;
      p.protectType = undefined;
      p.isFlinched = false;
      p.isHelpingHandActive = false;
      p.isFollowMeActive = false;
      p.isDestinyBond = false;
    });
    nextOppTeam.forEach((p) => {
      p.isProtecting = false;
      p.protectType = undefined;
      p.isFlinched = false;
      p.isHelpingHandActive = false;
      p.isFollowMeActive = false;
      p.isDestinyBond = false;
    });

    // Increment turns on field for active Pokemon
    hostActiveSlots.forEach((idx) => {
      if (nextMyTeam[idx] && !nextMyTeam[idx].isFainted) {
        nextMyTeam[idx].turnsOnField = (nextMyTeam[idx].turnsOnField ?? 0) + 1;
      }
    });
    guestActiveSlots.forEach((idx) => {
      if (nextOppTeam[idx] && !nextOppTeam[idx].isFainted) {
        nextOppTeam[idx].turnsOnField = (nextOppTeam[idx].turnsOnField ?? 0) + 1;
      }
    });

    // End-of-Turn Weather & Terrain Effects
    // 1. Grassy Terrain HP recovery (1/16 max HP to alive grounded active Pokemon)
    if (activeField.terrain === 'Grassy') {
      [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])].forEach((pkmn) => {
        if (pkmn && !pkmn.isFainted && pkmn.currentHp > 0 && pkmn.currentHp < pkmn.maxStats.hp && isGrounded(pkmn)) {
          const healAmount = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
          pkmn.currentHp = Math.min(pkmn.maxStats.hp, pkmn.currentHp + healAmount);
          pushLog(`🌿 Grassy Terrain restored HP to ${pkmn.nickname}! (+${healAmount} HP)`);
        }
      });
    }
    
    // 1.5 Leftovers & Ability healing / chip
    [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])].forEach((pkmn) => {
      if (pkmn && !pkmn.isFainted && pkmn.currentHp > 0) {
        // Leftovers
        if (pkmn.currentHp < pkmn.maxStats.hp && pkmn.item === 'leftovers') {
          const healAmount = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
          pkmn.currentHp = Math.min(pkmn.maxStats.hp, pkmn.currentHp + healAmount);
          pushLog(`🍏 ${pkmn.nickname} restored a little HP using its Leftovers!`);
        }
        // Rain Dish in Rain
        if (activeField.weather === 'Rain' && pkmn.ability === 'Rain Dish' && pkmn.currentHp < pkmn.maxStats.hp) {
          const healAmount = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
          pkmn.currentHp = Math.min(pkmn.maxStats.hp, pkmn.currentHp + healAmount);
          pushLog(`🌧️ ${pkmn.nickname}'s Rain Dish restored HP!`);
        }
        // Ice Body in Snow
        if (activeField.weather === 'Snow' && pkmn.ability === 'Ice Body' && pkmn.currentHp < pkmn.maxStats.hp) {
          const healAmount = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
          pkmn.currentHp = Math.min(pkmn.maxStats.hp, pkmn.currentHp + healAmount);
          pushLog(`❄️ ${pkmn.nickname}'s Ice Body restored HP!`);
        }
        // Solar Power in Sun (loses 1/8 max HP)
        if (activeField.weather === 'Sun' && pkmn.ability === 'Solar Power') {
          const solarChip = Math.max(1, Math.floor(pkmn.maxStats.hp / 8));
          pkmn.currentHp = Math.max(0, pkmn.currentHp - solarChip);
          pushLog(`☀️ ${pkmn.nickname} lost HP from Solar Power! (-${solarChip} HP)`);
          if (pkmn.currentHp <= 0) {
            pkmn.isFainted = true;
            pushLog(`${pkmn.nickname} fainted from Solar Power!`);
          }
        }
        // Non-volatile status chip damage (Burn: 1/16, Poison: 1/8) — Magic Guard is immune
        if (!pkmn.isFainted && pkmn.currentHp > 0 && pkmn.ability !== 'Magic Guard') {
          if (pkmn.status === 'Burn') {
            const burnDmg = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
            pkmn.currentHp = Math.max(0, pkmn.currentHp - burnDmg);
            pushLog(`🔥 ${pkmn.nickname} is hurt by its burn! (-${burnDmg} HP)`);
            if (pkmn.currentHp <= 0) {
              pkmn.isFainted = true;
              pushLog(`${pkmn.nickname} fainted from its burn!`);
            }
          } else if (pkmn.status === 'Poison') {
            const psnDmg = Math.max(1, Math.floor(pkmn.maxStats.hp / 8));
            pkmn.currentHp = Math.max(0, pkmn.currentHp - psnDmg);
            pushLog(`☠️ ${pkmn.nickname} is hurt by poison! (-${psnDmg} HP)`);
            if (pkmn.currentHp <= 0) {
              pkmn.isFainted = true;
              pushLog(`${pkmn.nickname} fainted from poison!`);
            }
          }
        }
        // Decrement Cursed Body disabled move turns
        if (pkmn.disabledMoveTurns && pkmn.disabledMoveTurns > 0) {
          pkmn.disabledMoveTurns -= 1;
          if (pkmn.disabledMoveTurns === 0) {
            pkmn.disabledMoveId = undefined;
            pushLog(`🔓 ${pkmn.nickname} is no longer disabled!`);
          }
        }

        // Leech Seed drain (1/8 max HP)
        if (pkmn.isSeeded && !pkmn.isFainted && pkmn.currentHp > 0) {
          const leechDmg = Math.max(1, Math.floor(pkmn.maxStats.hp / 8));
          pkmn.currentHp = Math.max(0, pkmn.currentHp - leechDmg);
          pushLog(`🌱 ${pkmn.nickname}'s health is sapped by Leech Seed! (-${leechDmg} HP)`);

          const recipientTeam = pkmn.seededBySide === 'my' ? nextMyTeam : nextOppTeam;
          const recipientSlots = pkmn.seededBySide === 'my' ? hostActiveSlots : guestActiveSlots;
          const recipient = recipientSlots.map((s) => recipientTeam[s]).find((p) => p && !p.isFainted && p.currentHp > 0);
          if (recipient && recipient.currentHp < recipient.maxStats.hp) {
            const healAmount = Math.min(recipient.maxStats.hp - recipient.currentHp, leechDmg);
            recipient.currentHp += healAmount;
            pushLog(`🌱 Leech Seed restored ${recipient.nickname}'s HP! (+${healAmount} HP)`);
          }

          if (pkmn.currentHp <= 0) {
            pkmn.isFainted = true;
            pushLog(`${pkmn.nickname} fainted from Leech Seed!`);
          }
        }

        // Perish Song countdown
        if (pkmn.perishCount !== undefined && !pkmn.isFainted && pkmn.currentHp > 0) {
          pkmn.perishCount -= 1;
          pushLog(`🎵 ${pkmn.nickname}'s perish count fell to ${pkmn.perishCount}!`);
          if (pkmn.perishCount <= 0) {
            pkmn.currentHp = 0;
            pkmn.isFainted = true;
            pkmn.perishCount = undefined;
            pushLog(`💀 ${pkmn.nickname} fainted from Perish Song!`, { kind: 'faint', id: pkmn.instanceId });
          }
        }

        // Decrement Taunt
        if (pkmn.tauntTurns && pkmn.tauntTurns > 0) {
          pkmn.tauntTurns -= 1;
          if (pkmn.tauntTurns === 0) {
            pushLog(`🕊️ ${pkmn.nickname}'s taunt wore off!`);
          }
        }

        // Decrement Throat Chop
        if (pkmn.throatChopTurns && pkmn.throatChopTurns > 0) {
          pkmn.throatChopTurns -= 1;
          if (pkmn.throatChopTurns === 0) {
            pushLog(`🗣️ ${pkmn.nickname} can use sound moves again!`);
          }
        }

        // Decrement Encore
        if (pkmn.encoreTurns && pkmn.encoreTurns > 0) {
          pkmn.encoreTurns -= 1;
          if (pkmn.encoreTurns === 0) {
            pkmn.encoreMoveId = undefined;
            pushLog(`👏 ${pkmn.nickname}'s encore ended!`);
          }
        }

        // Decrement Heal Block
        if (pkmn.healBlockTurns && pkmn.healBlockTurns > 0) {
          pkmn.healBlockTurns -= 1;
          if (pkmn.healBlockTurns === 0) {
            pkmn.healBlockTurns = undefined;
          }
        }

        // Yawn drowsiness countdown: triggers Sleep when yawnTurns reaches 0
        if (pkmn.yawnTurns && pkmn.yawnTurns > 0 && !pkmn.isFainted && pkmn.currentHp > 0) {
          pkmn.yawnTurns -= 1;
          if (pkmn.yawnTurns <= 0) {
            pkmn.yawnTurns = undefined;
            const isHostMon = nextMyTeam.some((m) => m.instanceId === pkmn.instanceId);
            const sideTeam = isHostMon ? nextMyTeam : nextOppTeam;
            const sideActive = isHostMon ? hostActiveSlots : guestActiveSlots;
            const sleepBlock = getSleepBlockReason(pkmn, sideTeam, sideActive);
            if (sleepBlock) {
              pushLog(sleepBlock);
            } else {
              pkmn.status = 'Sleep';
              pkmn.sleepTurns = rollSleepTurns();
              pushLog(`😴 ${pkmn.nickname} fell asleep from drowsiness!`, { kind: 'status', id: pkmn.instanceId });
            }
          }
        }
      }
    });

    // 1.5b Resolve Wish end-of-turn delayed healing
    const resolveWishForSide = (slotsMap: Record<number, { turns: number; heal: number }> | undefined, activeSlots: number[], team: ActivePokemonState[]) => {
      if (!slotsMap) return undefined;
      const nextMap: Record<number, { turns: number; heal: number }> = {};
      Object.entries(slotsMap).forEach(([slotKey, entry]) => {
        const sIdx = Number(slotKey);
        const rem = entry.turns - 1;
        if (rem <= 0) {
          const teamIdx = activeSlots[sIdx];
          const recipient = teamIdx !== undefined ? team[teamIdx] : undefined;
          if (recipient && !recipient.isFainted && recipient.currentHp > 0 && recipient.currentHp < recipient.maxStats.hp) {
            const healed = Math.min(recipient.maxStats.hp - recipient.currentHp, entry.heal);
            recipient.currentHp += healed;
            pushLog(`🌟 ${recipient.nickname}'s wish came true! (+${healed} HP)`, {
              kind: 'heal',
              id: recipient.instanceId,
              amount: healed
            });
          }
        } else {
          nextMap[sIdx] = { ...entry, turns: rem };
        }
      });
      return Object.keys(nextMap).length > 0 ? nextMap : undefined;
    };
    activeField.wishSlots1 = resolveWishForSide(activeField.wishSlots1, hostActiveSlots, nextMyTeam);
    activeField.wishSlots2 = resolveWishForSide(activeField.wishSlots2, guestActiveSlots, nextOppTeam);

    // 2. Sandstorm chip damage (1/16 max HP to non-Rock/Steel/Ground active Pokemon)
    if (activeField.weather === 'Sandstorm') {
      [...hostActiveSlots.map((i) => nextMyTeam[i]), ...guestActiveSlots.map((i) => nextOppTeam[i])].forEach((pkmn) => {
        if (pkmn && !pkmn.isFainted && pkmn.currentHp > 0) {
          const types = pkmn.activeTypes || pkmn.species.types;
          const isImmune =
            types.includes('Rock') ||
            types.includes('Ground') ||
            types.includes('Steel') ||
            pkmn.ability === 'Sand Force' ||
            pkmn.ability === 'Sand Rush' ||
            pkmn.ability === 'Sand Veil' ||
            pkmn.ability === 'Magic Guard';
          if (!isImmune) {
            const chip = Math.max(1, Math.floor(pkmn.maxStats.hp / 16));
            pkmn.currentHp = Math.max(0, pkmn.currentHp - chip);
            pushLog(`⏳ ${pkmn.nickname} is buffeted by the sandstorm! (-${chip} HP)`);
            if (pkmn.currentHp <= 0) {
              pkmn.isFainted = true;
              pushLog(`${pkmn.nickname} fainted from the sandstorm!`);
            }
          }
        }
      });
    }

    // 3. Weather & Terrain duration countdown
    if (!conditionsSetThisTurn.has('weather') && activeField.weather && activeField.weather !== 'Clear') {
      activeField.weatherTurns = (activeField.weatherTurns || 5) - 1;
      if (activeField.weatherTurns <= 0) {
        pushLog(`☀️ The ${activeField.weather.toLowerCase()} cleared up!`);
        activeField.weather = 'Clear';
      }
    }
    if (!conditionsSetThisTurn.has('terrain') && activeField.terrain && activeField.terrain !== 'None') {
      activeField.terrainTurns = (activeField.terrainTurns || 5) - 1;
      if (activeField.terrainTurns <= 0) {
        pushLog(`✨ The ${activeField.terrain.toLowerCase()} terrain faded away!`);
        activeField.terrain = 'None';
      }
    }
    // 3.5 Field screens & countdowns
    if (!conditionsSetThisTurn.has('trickRoom') && activeField.trickRoom && activeField.trickRoom > 0) {
      activeField.trickRoom -= 1;
      if (activeField.trickRoom <= 0) pushLog(`🔄 The dimensions returned to normal! (Trick Room ended)`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('tailwindTeam1') && activeField.tailwindTeam1 && activeField.tailwindTeam1 > 0) {
      activeField.tailwindTeam1 -= 1;
      if (activeField.tailwindTeam1 <= 0) pushLog(`💨 Your team's Tailwind petered out!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('tailwindTeam2') && activeField.tailwindTeam2 && activeField.tailwindTeam2 > 0) {
      activeField.tailwindTeam2 -= 1;
      if (activeField.tailwindTeam2 <= 0) pushLog(`💨 Opposing team's Tailwind petered out!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('reflectTeam1') && activeField.reflectTeam1 && activeField.reflectTeam1 > 0) {
      activeField.reflectTeam1 -= 1;
      if (activeField.reflectTeam1 <= 0) pushLog(`🧱 Your team's Reflect wore off!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('reflectTeam2') && activeField.reflectTeam2 && activeField.reflectTeam2 > 0) {
      activeField.reflectTeam2 -= 1;
      if (activeField.reflectTeam2 <= 0) pushLog(`🧱 Opposing team's Reflect wore off!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('lightScreenTeam1') && activeField.lightScreenTeam1 && activeField.lightScreenTeam1 > 0) {
      activeField.lightScreenTeam1 -= 1;
      if (activeField.lightScreenTeam1 <= 0) pushLog(`✨ Your team's Light Screen wore off!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('lightScreenTeam2') && activeField.lightScreenTeam2 && activeField.lightScreenTeam2 > 0) {
      activeField.lightScreenTeam2 -= 1;
      if (activeField.lightScreenTeam2 <= 0) pushLog(`✨ Opposing team's Light Screen wore off!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('auroraVeilTeam1') && activeField.auroraVeilTeam1 && activeField.auroraVeilTeam1 > 0) {
      activeField.auroraVeilTeam1 -= 1;
      if (activeField.auroraVeilTeam1 <= 0) pushLog(`❄️ Host's Aurora Veil wore off!`, { kind: 'field', field: { ...activeField } });
    }
    if (!conditionsSetThisTurn.has('auroraVeilTeam2') && activeField.auroraVeilTeam2 && activeField.auroraVeilTeam2 > 0) {
      activeField.auroraVeilTeam2 -= 1;
      if (activeField.auroraVeilTeam2 <= 0) pushLog(`❄️ Opposing Aurora Veil wore off!`, { kind: 'field', field: { ...activeField } });
    }

    // 4. Process Guest / Opponent & Host / Player replacements (hazards first, then simultaneous entrance abilities in Speed order)
    let updatedOppActive = [...guestActiveSlots];
    snapGuestActive = updatedOppActive;
    const newlyEnteredOpp: ActivePokemonState[] = [];
    guestActiveSlots.forEach((oppIdx, slotNum) => {
      const oppMon = nextOppTeam[oppIdx];
      if (oppMon && (oppMon.isFainted || oppMon.currentHp <= 0)) {
        const availableBenchIdx = nextOppTeam.findIndex(
          (p, i) => !updatedOppActive.includes(i) && !p.isFainted && p.currentHp > 0
        );
        if (availableBenchIdx !== -1) {
          updatedOppActive[slotNum] = availableBenchIdx;
          const sentMon = nextOppTeam[availableBenchIdx];
          sentMon.turnsOnField = 1;
          pushLog(`⚡ Opponent sent out ${sentMon.nickname}!`, { kind: 'switch', id: sentMon.instanceId });
          activeField = applyEntranceHazards(sentMon, activeField, false, pushLog);
          if (!sentMon.isFainted && sentMon.currentHp > 0) {
            newlyEnteredOpp.push(sentMon);
          }
        }
      }
    });

    // 5. Process Host / Player replacements
    let updatedMyActive = [...hostActiveSlots];
    snapHostActive = updatedMyActive;
    const newlyEnteredMy: ActivePokemonState[] = [];
    hostActiveSlots.forEach((myIdx, slotNum) => {
      const myMon = nextMyTeam[myIdx];
      if (myMon && (myMon.isFainted || myMon.currentHp <= 0)) {
        const availableBenchIdx = nextMyTeam.findIndex(
          (p, i) => !updatedMyActive.includes(i) && !p.isFainted && p.currentHp > 0
        );
        if (availableBenchIdx !== -1) {
          updatedMyActive[slotNum] = availableBenchIdx;
          const sentMon = nextMyTeam[availableBenchIdx];
          sentMon.turnsOnField = 1;
          pushLog(`⚡ Go, ${sentMon.nickname}!`, { kind: 'switch', id: sentMon.instanceId });
          activeField = applyEntranceHazards(sentMon, activeField, true, pushLog);
          if (!sentMon.isFainted && sentMon.currentHp > 0) {
            newlyEnteredMy.push(sentMon);
          }
        }
      }
    });

    if (newlyEnteredMy.length > 0 || newlyEnteredOpp.length > 0) {
      const allActiveMy = updatedMyActive.map((i) => nextMyTeam[i]).filter((p) => p && !p.isFainted && p.currentHp > 0);
      const allActiveOpp = updatedOppActive.map((i) => nextOppTeam[i]).filter((p) => p && !p.isFainted && p.currentHp > 0);
      const cloudNineNow = [...allActiveMy, ...allActiveOpp].some((p) => p.ability === 'Cloud Nine');
      const entrants: { mon: ActivePokemonState; side: 'host' | 'guest'; speed: number; tie: number }[] = [
        ...newlyEnteredMy.map((mon) => ({
          mon,
          side: 'host' as const,
          speed: computeEffectiveSpeed(mon, activeField, true, cloudNineNow),
          tie: Math.random(),
        })),
        ...newlyEnteredOpp.map((mon) => ({
          mon,
          side: 'guest' as const,
          speed: computeEffectiveSpeed(mon, activeField, false, cloudNineNow),
          tie: Math.random(),
        })),
      ];
      const isTR = Boolean(activeField.trickRoom && activeField.trickRoom > 0);
      entrants.sort((a, b) => {
        const diff = isTR ? a.speed - b.speed : b.speed - a.speed;
        return diff !== 0 ? diff : a.tie - b.tie;
      });
      for (const e of entrants) {
        activeField = checkEntranceAbilities(
          e.mon,
          activeField,
          pushLog,
          e.side === 'host' ? allActiveOpp : allActiveMy,
          e.side === 'host' ? allActiveMy : allActiveOpp
        );
      }
    }

    // 6. Check Win / Loss condition immediately
    let turnWinner: string | null = null;
    const myAllFainted = nextMyTeam.every((p) => p.isFainted || p.currentHp <= 0);
    const oppAllFainted = nextOppTeam.every((p) => p.isFainted || p.currentHp <= 0);

    if (myAllFainted && oppAllFainted) {
      turnWinner = 'Draw';
      pushLog('The battle ended in a Draw!');
    } else if (oppAllFainted) {
      turnWinner = 'Player';
      pushLog('You won the Pokémon Champion battle!');
    } else if (myAllFainted) {
      turnWinner = 'Opponent';
      pushLog('Opponent won the battle!');
    } else {
      pushLog('Turn finished! Choose your next moves.');
    }

    return {
      nextHostTeam: nextMyTeam,
      nextGuestTeam: nextOppTeam,
      activeField,
      turnLogs,
      winner: turnWinner,
      nextHostActive: updatedMyActive,
      nextGuestActive: updatedOppActive
    };
  };