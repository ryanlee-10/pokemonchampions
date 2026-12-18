import type {
  ActivePokemonState,
  BattleAction,
  BattleFieldConditions,
  BattleFormat,
  MegaForm,
  Move,
  PokemonSpecies,
  PokemonType,
} from '../types/pokemon';
import { MOVES_DATABASE } from '../data/moves';
import { getTypeEffectiveness } from '../data/typeChart';
import { ALL_ADJACENT_MOVE_IDS, getMoveRestriction } from './battleEngine';

export const OBS_DIM = 318;
export const ACTION_SPACE_SIZE = 20;

export const PROTECT_MOVE_IDS_SET = new Set([
  'protect',
  'detect',
  'spiky_shield',
  'kings_shield',
]);

export const SETUP_MOVE_IDS_SET = new Set([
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

export const HEAL_MOVE_IDS_SET = new Set([
  'recover',
  'roost',
  'slack_off',
  'life_dew',
  'wish',
  'strength_sap',
  'soft_boiled',
  'milk_drink',
  'heal_pulse',
]);

export const SOUND_MOVE_IDS_SET = new Set([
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
  'overdrive',
]);

export const POWDER_MOVE_IDS_SET = new Set(['spore', 'sleep_powder', 'rage_powder']);

export const HIGH_VALUE_SUPPORT_SPECIES_SET = new Set([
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

export const WEATHER_ABILITY_SET = new Set([
  'Drizzle',
  'Drought',
  'Sand Stream',
  'Snow Warning',
  'Grassy Surge',
  'Psychic Surge',
  'Electric Surge',
  'Misty Surge',
]);

export const SPEED_CONTROL_MOVE_IDS_SET = new Set([
  'tailwind',
  'trick_room',
  'icy_wind',
  'electroweb',
  'thunder_wave',
]);

export const REDIRECT_SUPPORT_MOVE_IDS_SET = new Set([
  'follow_me',
  'rage_powder',
  'helping_hand',
  'parting_shot',
  'taunt',
  'wide_guard',
  'quick_guard',
  'reflect',
  'light_screen',
  'aurora_veil',
  'coaching',
  'after_you',
]);

export interface DoublesSlot0Context {
  queuedProtect: boolean;
  queuedRedirect: boolean;
  queuedSpeedControl: boolean;
  queuedMega: boolean;
  reservedSwitchTeamIdx: number | null;
}

export interface LegalSlotActions {
  mask: Float32Array;
  actions: (BattleAction | null)[];
  benchTeamIndices: number[];
}

export function isMonAlive(mon: ActivePokemonState | undefined): mon is ActivePokemonState {
  return Boolean(mon && !mon.isFainted && mon.currentHp > 0);
}

export function getMonTypes(mon: ActivePokemonState): PokemonType[] {
  return mon.activeTypes && mon.activeTypes.length > 0 ? mon.activeTypes : mon.species.types;
}

export function getStageMultiplier(stage: number): number {
  const clamped = Math.max(-6, Math.min(6, stage || 0));
  return clamped >= 0 ? (2 + clamped) / 2 : 2 / (2 - clamped);
}

export function getMatchingMegaForm(mon: ActivePokemonState): MegaForm | null {
  if (mon.isMegaEvolved || !mon.species.megaForm) return null;
  const forms = Array.isArray(mon.species.megaForm) ? mon.species.megaForm : [mon.species.megaForm];
  return forms.find((mf) => mf.megaStoneId === mon.item) || null;
}

export function isMonGrounded(mon: ActivePokemonState): boolean {
  const types = getMonTypes(mon);
  if (types.includes('Flying')) return false;
  if (mon.ability === 'Levitate') return false;
  if (mon.item === 'air_balloon' && !mon.itemConsumed) return false;
  return true;
}

export function getEffectiveMoveType(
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
  if (attacker.ability === 'Liquid Voice' && SOUND_MOVE_IDS_SET.has(move.id)) {
    return 'Water';
  }
  return move.type;
}

export function getEffectiveTypeMultiplier(
  move: Move,
  moveType: PokemonType,
  attacker: ActivePokemonState,
  defender: ActivePokemonState
): number {
  const defTypes = getMonTypes(defender);
  let eff = getTypeEffectiveness(moveType, defTypes);
  if (eff === 0) return 0;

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

  if (
    attacker.ability === 'Scrappy' &&
    (moveType === 'Normal' || moveType === 'Fighting') &&
    defTypes.includes('Ghost')
  ) {
    const nonGhostTypes = defTypes.filter((t) => t !== 'Ghost');
    eff = nonGhostTypes.length > 0 ? getTypeEffectiveness(moveType, nonGhostTypes) : 1;
  }

  if (move.category === 'Status' && defender.ability === 'Good as Gold') {
    return 0;
  }

  return eff;
}

export function getMovePriority(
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

export function isPriorityBlocked(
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

export function getEffectiveSpeedEstimate(
  mon: ActivePokemonState,
  isSideHost: boolean,
  field: BattleFieldConditions
): number {
  let speed = mon.maxStats.speed * getStageMultiplier(mon.statStages.speed);
  if (mon.status === 'Paralysis') speed *= 0.5;
  if (mon.item === 'choice_scarf' && !mon.itemConsumed) speed *= 1.5;
  if (field.weather === 'Rain' && mon.ability === 'Swift Swim') speed *= 2;
  if (field.weather === 'Sun' && mon.ability === 'Chlorophyll') speed *= 2;
  if (field.weather === 'Sandstorm' && mon.ability === 'Sand Rush') speed *= 2;
  const hasTailwind = isSideHost
    ? Boolean(field.tailwindTeam1 && field.tailwindTeam1 > 0)
    : Boolean(field.tailwindTeam2 && field.tailwindTeam2 > 0);
  if (hasTailwind) speed *= 2;
  return speed;
}

export function getUsableMoves(mon: ActivePokemonState): { move: Move; currentPp: number }[] {
  let pool = mon.moves.filter((m) => !getMoveRestriction(mon, m.move.id).blocked);

  if (mon.throatChopTurns && mon.throatChopTurns > 0) {
    const nonSound = pool.filter((m) => !SOUND_MOVE_IDS_SET.has(m.move.id));
    if (nonSound.length > 0) pool = nonSound;
  }

  return pool.length > 0 ? pool : mon.moves.slice(0, 1);
}

export function estimateSingleTargetDamageFraction(
  move: Move,
  attacker: ActivePokemonState,
  defender: ActivePokemonState,
  field: BattleFieldConditions,
  isSpreadWithMultiFoes: boolean,
  attackerFaintedCount: number,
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
          attack: Math.round(
            attacker.maxStats.attack *
              (willMega.megaBaseStats.attack / Math.max(1, attacker.species.baseStats.attack))
          ),
          spAtk: Math.round(
            attacker.maxStats.spAtk *
              (willMega.megaBaseStats.spAtk / Math.max(1, attacker.species.baseStats.spAtk))
          ),
          speed: Math.round(
            attacker.maxStats.speed *
              (willMega.megaBaseStats.speed / Math.max(1, attacker.species.baseStats.speed))
          ),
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
    power = 50 + attackerFaintedCount * 50;
  } else if (move.id === 'dragon_darts' || move.id === 'dual_wingbeat' || move.id === 'twin_beam') {
    power *= 2;
  } else if (move.id === 'triple_axel') {
    power = 100;
  } else if (move.id === 'population_bomb') {
    power = 160;
  } else if (move.id === 'water_shuriken') {
    power = 52;
  } else if (
    move.id === 'expanding_force' &&
    field.terrain === 'Psychic' &&
    isMonGrounded(effectiveAttacker)
  ) {
    power = Math.round(power * 1.5);
  } else if (move.id === 'electro_shot' && field.weather !== 'Rain') {
    power = Math.round(power * 0.55);
  } else if (move.requiresCharge && !(move.id === 'solar_beam' && field.weather === 'Sun')) {
    power = Math.round(power * 0.55);
  }

  if (power <= 0) {
    return { maxHpFraction: 0, currentHpFraction: 0, eff };
  }

  if (effectiveAttacker.ability === 'Technician' && move.power > 0 && move.power <= 60) {
    power *= 1.5;
  }
  if (
    (effectiveAttacker.ability === 'Pixilate' || effectiveAttacker.ability === 'Aerilate') &&
    move.type === 'Normal'
  ) {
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

  let dmg = ((22 * power * (atkStat / Math.max(1, defStat))) / 50 + 2) * eff;

  const atkTypes = getMonTypes(effectiveAttacker);
  if (atkTypes.includes(moveType)) {
    dmg *= effectiveAttacker.ability === 'Adaptability' ? 2.0 : 1.5;
  }

  if (isPhysical && attacker.status === 'Burn') {
    dmg *= 0.5;
  }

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

  if (field.terrain === 'Grassy' && moveType === 'Grass' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Psychic' && moveType === 'Psychic' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Electric' && moveType === 'Electric' && isMonGrounded(effectiveAttacker)) dmg *= 1.3;
  if (field.terrain === 'Misty' && moveType === 'Dragon' && isMonGrounded(defender)) dmg *= 0.5;

  const hasReflect = defenderIsHost
    ? Boolean((field.reflectTeam1 && field.reflectTeam1 > 0) || (field.auroraVeilTeam1 && field.auroraVeilTeam1 > 0))
    : Boolean((field.reflectTeam2 && field.reflectTeam2 > 0) || (field.auroraVeilTeam2 && field.auroraVeilTeam2 > 0));
  const hasLightScreen = defenderIsHost
    ? Boolean((field.lightScreenTeam1 && field.lightScreenTeam1 > 0) || (field.auroraVeilTeam1 && field.auroraVeilTeam1 > 0))
    : Boolean((field.lightScreenTeam2 && field.lightScreenTeam2 > 0) || (field.auroraVeilTeam2 && field.auroraVeilTeam2 > 0));
  if (isPhysical && hasReflect && effectiveAttacker.ability !== 'Infiltrator') dmg *= 0.67;
  if (!isPhysical && hasLightScreen && effectiveAttacker.ability !== 'Infiltrator') dmg *= 0.67;

  if (!attacker.itemConsumed) {
    if (attacker.item === 'life_orb') dmg *= 1.3;
    if (attacker.item === 'expert_belt' && eff > 1) dmg *= 1.2;
    if (attacker.item === 'choice_band' && isPhysical) dmg *= 1.5;
    if (attacker.item === 'choice_specs' && !isPhysical) dmg *= 1.5;
  }
  if (!defender.itemConsumed && defender.item === 'assault_vest' && !isPhysical && move.id !== 'psyshock') {
    dmg /= 1.5;
  }

  if (isSpreadWithMultiFoes) dmg *= 0.75;
  if (defender.isGlaiveRushVulnerable) dmg *= 2;
  if (defender.ability === 'Multiscale' && defender.currentHp >= defender.maxStats.hp) dmg *= 0.5;
  if (defender.ability === 'Disguise' && !defender.isDisguiseBusted) dmg *= 0.15;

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

const ANON_BENCH_SPECIES: PokemonSpecies = {
  id: 'unknown_bench',
  name: 'Unknown',
  types: ['Normal'],
  baseStats: { hp: 80, attack: 80, defense: 80, spAtk: 80, spDef: 80, speed: 80 },
  abilities: ['Run Away'],
  spriteUrl: '',
  learnset: ['tackle'],
};

const ANON_FALLBACK_MOVE: Move = MOVES_DATABASE['tackle'] || {
  id: 'tackle',
  name: 'Tackle',
  type: 'Normal',
  power: 40,
  accuracy: 100,
  pp: 35,
  maxPp: 35,
  category: 'Physical',
  target: 'SingleEnemy',
  description: 'A physical attack.',
};

/**
 * Clones the opponent team while stripping ALL hidden bench details
 * (species, HP%, stats, ability, item, moves, status).
 * Preserves ONLY active opponent slots and public alive/fainted bench counts.
 */
export function sanitizeOpponentTeamForPublicInfo(
  oppTeam: ActivePokemonState[],
  oppActiveIndices: number[]
): ActivePokemonState[] {
  const activeSet = new Set(oppActiveIndices);
  return oppTeam.map((p, idx) => {
    if (activeSet.has(idx)) {
      return {
        ...p,
        activeTypes: p.activeTypes ? [...p.activeTypes] : undefined,
        statStages: { ...p.statStages },
        moves: p.moves.map((m) => ({ ...m })),
      };
    }
    const alive = isMonAlive(p);
    return {
      instanceId: `hidden_opp_${idx}`,
      species: ANON_BENCH_SPECIES,
      nickname: `Opponent #${idx + 1}`,
      level: 50,
      item: 'none',
      ability: '',
      maxStats: { hp: 150, attack: 100, defense: 100, spAtk: 100, spDef: 100, speed: 100 },
      currentHp: alive ? 150 : 0,
      statStages: { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 },
      moves: [{ move: ANON_FALLBACK_MOVE, currentPp: 35 }],
      isFainted: !alive,
      turnsOnField: 0,
    };
  });
}

function isMoveSingleEnemy(
  move: Move,
  attacker: ActivePokemonState,
  field: BattleFieldConditions
): boolean {
  if (move.target !== 'SingleEnemy') return false;
  if (ALL_ADJACENT_MOVE_IDS.has(move.id)) return false;
  if (move.id === 'expanding_force' && field.terrain === 'Psychic' && isMonGrounded(attacker)) {
    return false;
  }
  return true;
}

export function getBenchTeamIndices(
  myTeam: ActivePokemonState[],
  myActiveIndices: number[]
): number[] {
  const activeSet = new Set(myActiveIndices);
  const res: number[] = [];
  for (let i = 0; i < myTeam.length; i++) {
    if (!activeSet.has(i) && isMonAlive(myTeam[i])) {
      res.push(i);
      if (res.length >= 4) break;
    }
  }
  return res;
}

function isMoveAllowedForActor(mon: ActivePokemonState, moveId: string): boolean {
  if (getMoveRestriction(mon, moveId).blocked) return false;
  if (mon.throatChopTurns && mon.throatChopTurns > 0 && SOUND_MOVE_IDS_SET.has(moveId)) {
    const anyNonSoundUnblocked = mon.moves.some(
      (m) => !SOUND_MOVE_IDS_SET.has(m.move.id) && !getMoveRestriction(mon, m.move.id).blocked
    );
    if (anyNonSoundUnblocked) return false;
  }
  return true;
}

export function getLegalSlotActions(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  actorAlivePos: number;
  playerId: string;
  slot0Context?: DoublesSlot0Context;
}): LegalSlotActions {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    actorAlivePos,
    playerId,
    slot0Context,
  } = params;

  const mask = new Float32Array(ACTION_SPACE_SIZE);
  const actions: (BattleAction | null)[] = new Array(ACTION_SPACE_SIZE).fill(null);

  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  const aliveOppActive = oppActiveIndices.filter((idx) => isMonAlive(oppTeam[idx]));
  const benchTeamIndices = getBenchTeamIndices(myTeam, myActiveIndices);

  const actorTeamIdx = aliveMyActive[actorAlivePos];
  const actor = actorTeamIdx !== undefined ? myTeam[actorTeamIdx] : undefined;
  if (!actor || !isMonAlive(actor)) {
    return { mask, actions, benchTeamIndices };
  }

  const allyTeamIdx = aliveMyActive.find((idx) => idx !== actorTeamIdx);
  const allyMon = allyTeamIdx !== undefined ? myTeam[allyTeamIdx] : undefined;

  const foe0Slot =
    aliveOppActive.length > 0 ? Math.max(0, oppActiveIndices.indexOf(aliveOppActive[0])) : 0;
  const foe1Slot =
    aliveOppActive.length > 1 ? Math.max(0, oppActiveIndices.indexOf(aliveOppActive[1])) : 0;
  const hasTwoLivingFoes = format === 'Doubles' && aliveOppActive.length > 1;

  const canMega =
    !myTeam.some((p) => p.isMegaEvolved) &&
    !slot0Context?.queuedMega &&
    Boolean(getMatchingMegaForm(actor));

  const moveCount = Math.min(4, actor.moves.length);
  for (let m = 0; m < moveCount; m++) {
    const move = actor.moves[m].move;
    if (!isMoveAllowedForActor(actor, move.id)) continue;

    const targetAlly =
      format === 'Doubles' && Boolean(allyMon) && move.target === 'Ally' ? true : undefined;
    const baseAction: BattleAction = {
      playerId,
      actorIndex: actorAlivePos,
      type: 'MOVE',
      moveId: move.id,
      targetSlot: foe0Slot,
      targetAlly,
      megaEvolve: false,
    };

    mask[m] = 1;
    actions[m] = baseAction;

    if (canMega) {
      mask[8 + m] = 1;
      actions[8 + m] = { ...baseAction, megaEvolve: true };
    }

    if (hasTwoLivingFoes && isMoveSingleEnemy(move, actor, fieldConditions)) {
      const slot1Action: BattleAction = {
        ...baseAction,
        targetSlot: foe1Slot,
      };
      mask[4 + m] = 1;
      actions[4 + m] = slot1Action;

      if (canMega) {
        mask[12 + m] = 1;
        actions[12 + m] = { ...slot1Action, megaEvolve: true };
      }
    }
  }

  // Voluntary switches (16..19), disallowed when charging or recharging
  const canSwitch = !actor.mustRecharge && !actor.isChargingMove;
  if (canSwitch) {
    for (let b = 0; b < Math.min(4, benchTeamIndices.length); b++) {
      const teamIdx = benchTeamIndices[b];
      if (slot0Context?.reservedSwitchTeamIdx === teamIdx) continue;
      mask[16 + b] = 1;
      actions[16 + b] = {
        playerId,
        actorIndex: actorAlivePos,
        type: 'SWITCH',
        switchToTeamIndex: teamIdx,
      };
    }
  }

  // Guarantee at least 1 legal action if every move was blocked and switching is unavailable
  let hasAny = false;
  for (let i = 0; i < ACTION_SPACE_SIZE; i++) {
    if (mask[i] > 0) {
      hasAny = true;
      break;
    }
  }
  if (!hasAny && moveCount > 0) {
    const fallbackMove = actor.moves[0].move;
    mask[0] = 1;
    actions[0] = {
      playerId,
      actorIndex: actorAlivePos,
      type: 'MOVE',
      moveId: fallbackMove.id,
      targetSlot: foe0Slot,
      targetAlly:
        format === 'Doubles' && Boolean(allyMon) && fallbackMove.target === 'Ally' ? true : undefined,
      megaEvolve: false,
    };
  }

  return { mask, actions, benchTeamIndices };
}

function writeActiveSlotFeatures(
  out: Float32Array,
  offset: number,
  mon: ActivePokemonState | undefined,
  isSideHost: boolean,
  opposingActives: ActivePokemonState[],
  field: BattleFieldConditions
): number {
  if (!isMonAlive(mon)) {
    return offset + 32;
  }

  const types = getMonTypes(mon);
  const canMega = Boolean(getMatchingMegaForm(mon));
  const atkEff =
    mon.maxStats.attack *
    getStageMultiplier(mon.statStages.attack) *
    (mon.status === 'Burn' ? 0.5 : 1);
  const defEff = mon.maxStats.defense * getStageMultiplier(mon.statStages.defense);
  const spaEff = mon.maxStats.spAtk * getStageMultiplier(mon.statStages.spAtk);
  const spdEff = mon.maxStats.spDef * getStageMultiplier(mon.statStages.spDef);
  const speEff = getEffectiveSpeedEstimate(mon, isSideHost, field);

  let idx = offset;
  out[idx++] = 1;
  out[idx++] = Math.min(1, Math.max(0, mon.currentHp / Math.max(1, mon.maxStats.hp)));
  out[idx++] = Math.min(2, mon.maxStats.hp / 250);
  out[idx++] = Math.min(3, atkEff / 250);
  out[idx++] = Math.min(3, defEff / 250);
  out[idx++] = Math.min(3, spaEff / 250);
  out[idx++] = Math.min(3, spdEff / 250);
  out[idx++] = Math.min(4, speEff / 250);

  out[idx++] = Math.max(-1, Math.min(1, (mon.statStages.attack || 0) / 6));
  out[idx++] = Math.max(-1, Math.min(1, (mon.statStages.defense || 0) / 6));
  out[idx++] = Math.max(-1, Math.min(1, (mon.statStages.spAtk || 0) / 6));
  out[idx++] = Math.max(-1, Math.min(1, (mon.statStages.spDef || 0) / 6));
  out[idx++] = Math.max(-1, Math.min(1, (mon.statStages.speed || 0) / 6));

  out[idx++] = mon.status === 'Burn' ? 1 : 0;
  out[idx++] = mon.status === 'Paralysis' ? 1 : 0;
  out[idx++] = mon.status === 'Sleep' ? 1 : 0;
  out[idx++] = mon.status === 'Poison' ? 1 : 0;
  out[idx++] = mon.status === 'Freeze' ? 1 : 0;

  out[idx++] = isMonGrounded(mon) ? 1 : 0;
  out[idx++] = mon.isMegaEvolved ? 1 : 0;
  out[idx++] = canMega ? 1 : 0;
  out[idx++] = (mon.turnsOnField || 1) <= 1 ? 1 : 0;
  out[idx++] = Math.min(1, (mon.consecutiveProtectCount || 0) / 3);
  out[idx++] = (mon.tauntTurns || 0) > 0 ? 1 : 0;
  out[idx++] = Boolean(!mon.itemConsumed && mon.lockedMoveId) ? 1 : 0;
  out[idx++] = (mon.substituteHp || 0) > 0 ? 1 : 0;

  // Matchup summary vs opposing actives [0, 1]
  for (let o = 0; o < 2; o++) {
    const opp = opposingActives[o];
    if (!opp || !isMonAlive(opp)) {
      out[idx++] = 0;
    } else {
      let bestOff = 0;
      for (const mEntry of mon.moves) {
        if (mEntry.currentPp <= 0 || mEntry.move.category === 'Status' || mEntry.move.power <= 0) continue;
        const mType = getEffectiveMoveType(mEntry.move, mon, field);
        const eff = getEffectiveTypeMultiplier(mEntry.move, mType, mon, opp);
        if (eff > bestOff) bestOff = eff;
      }
      out[idx++] = Math.min(1, bestOff / 4);
    }
  }
  for (let o = 0; o < 2; o++) {
    const opp = opposingActives[o];
    if (!opp || !isMonAlive(opp)) {
      out[idx++] = 0;
    } else {
      let worstDef = 0;
      for (const oType of getMonTypes(opp)) {
        const eff = getTypeEffectiveness(oType, types);
        if (eff > worstDef) worstDef = eff;
      }
      for (const oMove of opp.moves) {
        if (oMove.currentPp <= 0 || oMove.move.category === 'Status' || oMove.move.power <= 0) continue;
        const mType = getEffectiveMoveType(oMove.move, opp, field);
        const eff = getEffectiveTypeMultiplier(oMove.move, mType, opp, mon);
        if (eff > worstDef) worstDef = eff;
      }
      out[idx++] = Math.min(1, worstDef / 4);
    }
  }

  const isSupport =
    HIGH_VALUE_SUPPORT_SPECIES_SET.has(mon.species.id) ||
    mon.moves.some((m) => REDIRECT_SUPPORT_MOVE_IDS_SET.has(m.move.id));
  const hasPriority = mon.moves.some(
    (m) => m.currentPp > 0 && getMovePriority(m.move, mon, field) > 0
  );
  out[idx++] = isSupport ? 1 : 0;
  out[idx++] = hasPriority ? 1 : 0;

  return idx;
}

/**
 * Encodes strictly public battle state into a fixed-length Float32Array (OBS_DIM = 318).
 * NEVER inspects unrevealed opponent bench Pokémon or opponent's pending moves.
 */
export function encodeBattleObservation(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  format: BattleFormat;
  actorAlivePos: number;
  isMySideHost: boolean;
  slot0Context?: DoublesSlot0Context;
}): Float32Array {
  const {
    myTeam,
    myActiveIndices,
    oppTeam,
    oppActiveIndices,
    fieldConditions,
    format,
    actorAlivePos,
    isMySideHost,
    slot0Context,
  } = params;

  const obs = new Float32Array(OBS_DIM);
  const aliveMyActive = myActiveIndices.filter((idx) => isMonAlive(myTeam[idx]));
  const aliveOppActive = oppActiveIndices.filter((idx) => isMonAlive(oppTeam[idx]));

  const actorTeamIdx = aliveMyActive[actorAlivePos];
  const actor = actorTeamIdx !== undefined ? myTeam[actorTeamIdx] : undefined;
  const allyTeamIdx = aliveMyActive.find((idx) => idx !== actorTeamIdx);
  const ally = allyTeamIdx !== undefined ? myTeam[allyTeamIdx] : undefined;
  const foe0 = aliveOppActive[0] !== undefined ? oppTeam[aliveOppActive[0]] : undefined;
  const foe1 = aliveOppActive[1] !== undefined ? oppTeam[aliveOppActive[1]] : undefined;
  const livingFoes = [foe0, foe1].filter(isMonAlive);
  const livingMyActives = [actor, ally].filter(isMonAlive);

  const myMegaUsed = myTeam.some((p) => p.isMegaEvolved) || Boolean(slot0Context?.queuedMega);
  const canActorMega =
    !myMegaUsed && Boolean(actor && isMonAlive(actor) && getMatchingMegaForm(actor));
  const oppMegaUsed = oppTeam.some((p, i) => oppActiveIndices.includes(i) && p.isMegaEvolved);

  let idx = 0;

  // 1. Global + Field + Public Team Summary + Slot-0 Context (38 dims)
  obs[idx++] = format === 'Doubles' ? 1 : 0;
  obs[idx++] = actorAlivePos > 0 ? 1 : 0;
  obs[idx++] = myMegaUsed ? 1 : 0;
  obs[idx++] = canActorMega ? 1 : 0;
  obs[idx++] = oppMegaUsed ? 1 : 0;

  const weather = fieldConditions.weather || 'Clear';
  obs[idx++] = weather === 'Clear' ? 1 : 0;
  obs[idx++] = weather === 'Sun' ? 1 : 0;
  obs[idx++] = weather === 'Rain' ? 1 : 0;
  obs[idx++] = weather === 'Sandstorm' ? 1 : 0;
  obs[idx++] = weather === 'Snow' ? 1 : 0;
  obs[idx++] = weather !== 'Clear' ? Math.min(1, (fieldConditions.weatherTurns || 0) / 8) : 0;

  const terrain = fieldConditions.terrain || 'None';
  obs[idx++] = terrain === 'None' ? 1 : 0;
  obs[idx++] = terrain === 'Electric' ? 1 : 0;
  obs[idx++] = terrain === 'Grassy' ? 1 : 0;
  obs[idx++] = terrain === 'Psychic' ? 1 : 0;
  obs[idx++] = terrain === 'Misty' ? 1 : 0;
  obs[idx++] = terrain !== 'None' ? Math.min(1, (fieldConditions.terrainTurns || 0) / 8) : 0;

  obs[idx++] = Math.min(1, (fieldConditions.trickRoom || 0) / 5);
  const myTW = isMySideHost ? fieldConditions.tailwindTeam1 : fieldConditions.tailwindTeam2;
  const oppTW = isMySideHost ? fieldConditions.tailwindTeam2 : fieldConditions.tailwindTeam1;
  const myRef = isMySideHost ? fieldConditions.reflectTeam1 : fieldConditions.reflectTeam2;
  const oppRef = isMySideHost ? fieldConditions.reflectTeam2 : fieldConditions.reflectTeam1;
  const myLS = isMySideHost ? fieldConditions.lightScreenTeam1 : fieldConditions.lightScreenTeam2;
  const oppLS = isMySideHost ? fieldConditions.lightScreenTeam2 : fieldConditions.lightScreenTeam1;
  const myAV = isMySideHost ? fieldConditions.auroraVeilTeam1 : fieldConditions.auroraVeilTeam2;
  const oppAV = isMySideHost ? fieldConditions.auroraVeilTeam2 : fieldConditions.auroraVeilTeam1;
  const mySR = isMySideHost ? fieldConditions.stealthRockTeam1 : fieldConditions.stealthRockTeam2;
  const oppSR = isMySideHost ? fieldConditions.stealthRockTeam2 : fieldConditions.stealthRockTeam1;
  const myTS = isMySideHost ? fieldConditions.toxicSpikesTeam1 : fieldConditions.toxicSpikesTeam2;
  const oppTS = isMySideHost ? fieldConditions.toxicSpikesTeam2 : fieldConditions.toxicSpikesTeam1;

  obs[idx++] = Math.min(1, (myTW || 0) / 4);
  obs[idx++] = Math.min(1, (oppTW || 0) / 4);
  obs[idx++] = Math.min(1, (myRef || 0) / 5);
  obs[idx++] = Math.min(1, (oppRef || 0) / 5);
  obs[idx++] = Math.min(1, (myLS || 0) / 5);
  obs[idx++] = Math.min(1, (oppLS || 0) / 5);
  obs[idx++] = Math.min(1, (myAV || 0) / 5);
  obs[idx++] = Math.min(1, (oppAV || 0) / 5);
  obs[idx++] = mySR ? 1 : 0;
  obs[idx++] = oppSR ? 1 : 0;
  obs[idx++] = Math.min(1, (myTS || 0) / 2);
  obs[idx++] = Math.min(1, (oppTS || 0) / 2);

  // Public team counts ONLY (never inspects unrevealed opponent bench attributes)
  const myAliveCount = myTeam.filter(isMonAlive).length;
  const myHpSum = myTeam.reduce(
    (sum, p) => sum + (isMonAlive(p) ? Math.max(0, p.currentHp) / Math.max(1, p.maxStats.hp) : 0),
    0
  );
  const oppAliveCount = oppTeam.filter(isMonAlive).length;
  const oppBenchAliveCount = Math.max(0, oppAliveCount - livingFoes.length);

  obs[idx++] = myAliveCount / Math.max(1, myTeam.length);
  obs[idx++] = myHpSum / Math.max(1, myTeam.length);
  obs[idx++] = oppAliveCount / Math.max(1, oppTeam.length);
  obs[idx++] = oppBenchAliveCount / Math.max(1, oppTeam.length);

  obs[idx++] = slot0Context?.queuedProtect ? 1 : 0;
  obs[idx++] = slot0Context?.queuedRedirect ? 1 : 0;
  obs[idx++] = slot0Context?.queuedSpeedControl ? 1 : 0;
  obs[idx++] = slot0Context?.queuedMega ? 1 : 0;

  // 2. 4 Active Slots [self, ally, foe0, foe1] * 32 = 128 dims
  idx = writeActiveSlotFeatures(obs, idx, actor, isMySideHost, livingFoes, fieldConditions);
  idx = writeActiveSlotFeatures(obs, idx, ally, isMySideHost, livingFoes, fieldConditions);
  idx = writeActiveSlotFeatures(obs, idx, foe0, !isMySideHost, livingMyActives, fieldConditions);
  idx = writeActiveSlotFeatures(obs, idx, foe1, !isMySideHost, livingMyActives, fieldConditions);

  // 3. 4 Own Bench Slots [bench0..bench3] * 16 = 64 dims
  const benchIndices = getBenchTeamIndices(myTeam, myActiveIndices);
  const oppActiveSpeeds = livingFoes.map((f) =>
    getEffectiveSpeedEstimate(f, !isMySideHost, fieldConditions)
  );
  const isTrickRoom = Boolean(fieldConditions.trickRoom && fieldConditions.trickRoom > 0);

  for (let b = 0; b < 4; b++) {
    const bTeamIdx = benchIndices[b];
    const bMon = bTeamIdx !== undefined ? myTeam[bTeamIdx] : undefined;
    if (!bMon || !isMonAlive(bMon)) {
      idx += 16;
      continue;
    }

    const bTypes = getMonTypes(bMon);
    const bSpe = getEffectiveSpeedEstimate(bMon, isMySideHost, fieldConditions);
    obs[idx++] = 1;
    obs[idx++] = Math.min(1, Math.max(0, bMon.currentHp / Math.max(1, bMon.maxStats.hp)));
    obs[idx++] = Math.min(3, bMon.maxStats.attack / 250);
    obs[idx++] = Math.min(3, bMon.maxStats.spAtk / 250);
    obs[idx++] = Math.min(4, bSpe / 250);
    obs[idx++] = bMon.status ? 1 : 0;

    for (let o = 0; o < 2; o++) {
      const foe = livingFoes[o];
      if (!foe) {
        obs[idx++] = 0;
      } else {
        let bestOff = 0;
        for (const bm of bMon.moves) {
          if (bm.currentPp <= 0 || bm.move.category === 'Status' || bm.move.power <= 0) continue;
          const mType = getEffectiveMoveType(bm.move, bMon, fieldConditions);
          const eff = getEffectiveTypeMultiplier(bm.move, mType, bMon, foe);
          if (eff > bestOff) bestOff = eff;
        }
        obs[idx++] = Math.min(1, bestOff / 4);
      }
    }

    for (let o = 0; o < 2; o++) {
      const foe = livingFoes[o];
      if (!foe) {
        obs[idx++] = 0;
      } else {
        let worstDef = 0;
        for (const ft of getMonTypes(foe)) {
          const eff = getTypeEffectiveness(ft, bTypes);
          if (eff > worstDef) worstDef = eff;
        }
        for (const fm of foe.moves) {
          if (fm.currentPp <= 0 || fm.move.category === 'Status' || fm.move.power <= 0) continue;
          const mType = getEffectiveMoveType(fm.move, foe, fieldConditions);
          const eff = getEffectiveTypeMultiplier(fm.move, mType, foe, bMon);
          if (eff > worstDef) worstDef = eff;
        }
        obs[idx++] = Math.min(1, worstDef / 4);
      }
    }

    obs[idx++] = bMon.ability === 'Intimidate' ? 1 : 0;
    obs[idx++] = WEATHER_ABILITY_SET.has(bMon.ability) ? 1 : 0;
    obs[idx++] = bMon.moves.some((m) => m.move.id === 'fake_out' && m.currentPp > 0) ? 1 : 0;
    obs[idx++] = !myMegaUsed && Boolean(getMatchingMegaForm(bMon)) ? 1 : 0;
    obs[idx++] = bMon.ability === 'Regenerator' || bMon.ability === 'Hospitality' ? 1 : 0;

    let outspeeds = false;
    for (const fSpe of oppActiveSpeeds) {
      if (isTrickRoom ? bSpe < fSpe : bSpe > fSpe) {
        outspeeds = true;
        break;
      }
    }
    obs[idx++] = outspeeds ? 1 : 0;
  }

  // 4. 4 Move Slots [move0..move3] * 22 = 88 dims
  const myFaintedCount = myTeam.filter((p) => !isMonAlive(p)).length;
  const megaForm = canActorMega && actor ? getMatchingMegaForm(actor) : null;

  for (let m = 0; m < 4; m++) {
    const mEntry = actor && m < actor.moves.length ? actor.moves[m] : undefined;
    if (!actor || !mEntry) {
      idx += 22;
      continue;
    }
    const move = mEntry.move;
    const usable = isMoveAllowedForActor(actor, move.id);
    const priority = getMovePriority(move, actor, fieldConditions);
    const isAllAdjacent = move.target === 'AllAdjacent' || ALL_ADJACENT_MOVE_IDS.has(move.id);
    const isSpread =
      move.target === 'SpreadEnemies' ||
      isAllAdjacent ||
      (move.id === 'expanding_force' &&
        fieldConditions.terrain === 'Psychic' &&
        isMonGrounded(actor));

    obs[idx++] = usable ? 1 : 0;
    obs[idx++] = move.category === 'Physical' ? 1 : 0;
    obs[idx++] = move.category === 'Special' ? 1 : 0;
    obs[idx++] = move.category === 'Status' ? 1 : 0;
    obs[idx++] = Math.min(1.5, (move.power || 0) / 150);
    obs[idx++] = Math.min(1.01, (move.accuracy || 100) / 100);
    obs[idx++] = Math.max(-1, Math.min(1, priority / 4));
    obs[idx++] = isSpread ? 1 : 0;
    obs[idx++] = isAllAdjacent ? 1 : 0;
    obs[idx++] = PROTECT_MOVE_IDS_SET.has(move.id)
      ? (actor.consecutiveProtectCount || 0) > 0 ||
        (actor.lastUsedMoveId && PROTECT_MOVE_IDS_SET.has(actor.lastUsedMoveId))
        ? -1
        : 1
      : 0;
    obs[idx++] =
      move.id === 'fake_out' || move.id === 'first_impression'
        ? (actor.turnsOnField || 1) <= 1
          ? 1
          : -1
        : 0;
    obs[idx++] = SETUP_MOVE_IDS_SET.has(move.id) ? 1 : 0;
    obs[idx++] = HEAL_MOVE_IDS_SET.has(move.id) ? 1 : 0;
    obs[idx++] = SPEED_CONTROL_MOVE_IDS_SET.has(move.id) ? 1 : 0;
    obs[idx++] = REDIRECT_SUPPORT_MOVE_IDS_SET.has(move.id) ? 1 : 0;
    obs[idx++] = Boolean(move.statusEffect) ? 1 : 0;

    if (foe0 && move.category !== 'Status' && (move.power || 0) > 0) {
      const blocked = isPriorityBlocked(priority, foe0, livingFoes, fieldConditions);
      if (blocked) {
        obs[idx++] = 0;
        obs[idx++] = 0;
        obs[idx++] = 0;
      } else {
        const est = estimateSingleTargetDamageFraction(
          move,
          actor,
          foe0,
          fieldConditions,
          isSpread && livingFoes.length > 1,
          myFaintedCount,
          megaForm,
          !isMySideHost
        );
        obs[idx++] = Math.min(1.5, Math.max(0, est.maxHpFraction));
        obs[idx++] = est.currentHpFraction >= 1.0 ? 1 : 0;
        obs[idx++] = Math.min(1, est.eff / 4);
      }
    } else {
      obs[idx++] = 0;
      obs[idx++] = 0;
      obs[idx++] = 0;
    }

    let typeEff1 = 0;
    if (foe1 && move.category !== 'Status' && (move.power || 0) > 0) {
      const blocked = isPriorityBlocked(priority, foe1, livingFoes, fieldConditions);
      if (blocked) {
        obs[idx++] = 0;
        obs[idx++] = 0;
        typeEff1 = 0;
      } else {
        const est = estimateSingleTargetDamageFraction(
          move,
          actor,
          foe1,
          fieldConditions,
          isSpread && livingFoes.length > 1,
          myFaintedCount,
          megaForm,
          !isMySideHost
        );
        obs[idx++] = Math.min(1.5, Math.max(0, est.maxHpFraction));
        obs[idx++] = est.currentHpFraction >= 1.0 ? 1 : 0;
        typeEff1 = Math.min(1, est.eff / 4);
      }
    } else {
      obs[idx++] = 0;
      obs[idx++] = 0;
    }

    if (
      isAllAdjacent &&
      ally &&
      isMonAlive(ally) &&
      move.category !== 'Status' &&
      (move.power || 0) > 0
    ) {
      const allyImmuneByTelepathy = ally.ability === 'Telepathy' && actor.ability !== 'Mold Breaker';
      if (allyImmuneByTelepathy) {
        obs[idx++] = 0;
      } else {
        const allyEst = estimateSingleTargetDamageFraction(
          move,
          actor,
          ally,
          fieldConditions,
          true,
          myFaintedCount,
          megaForm,
          isMySideHost
        );
        obs[idx++] = -Math.min(1.5, Math.max(0, allyEst.maxHpFraction));
      }
    } else {
      obs[idx++] = typeEff1;
    }
  }

  // Ensure strictly finite outputs
  for (let i = 0; i < OBS_DIM; i++) {
    if (!Number.isFinite(obs[i])) obs[i] = 0;
  }
  return obs;
}

/**
 * Evaluates board advantage from `isMySideHost`'s perspective in [-1, 1].
 * Strictly uses ONLY own team + active opponent Pokémon + public alive opponent count
 * + field conditions (zero peeking at hidden opponent bench Pokémon).
 */
export function evaluateBoardHeuristic(params: {
  myTeam: ActivePokemonState[];
  myActiveIndices: number[];
  oppTeam: ActivePokemonState[];
  oppActiveIndices: number[];
  fieldConditions: BattleFieldConditions;
  isMySideHost: boolean;
}): number {
  const { myTeam, myActiveIndices, oppTeam, oppActiveIndices, fieldConditions, isMySideHost } = params;

  const myAlive = myTeam.filter(isMonAlive);
  const oppAliveCount = oppTeam.filter(isMonAlive).length;
  if (myAlive.length === 0 && oppAliveCount === 0) return 0;
  if (oppAliveCount === 0) return 1;
  if (myAlive.length === 0) return -1;

  const myTotalFrac = myTeam.reduce(
    (s, p) => s + (isMonAlive(p) ? Math.max(0, p.currentHp) / Math.max(1, p.maxStats.hp) : 0),
    0
  );
  const myMeanHp = myTotalFrac / Math.max(1, myTeam.length);

  const oppActiveSet = new Set(oppActiveIndices);
  let oppVisibleHpSum = 0;
  let oppVisibleAlive = 0;
  for (const idx of oppActiveSet) {
    const p = oppTeam[idx];
    if (isMonAlive(p)) {
      oppVisibleAlive += 1;
      oppVisibleHpSum += Math.max(0, p.currentHp) / Math.max(1, p.maxStats.hp);
    }
  }
  // Unrevealed living bench opponent mons are assumed at full 1.0 HP (zero peeking!)
  const oppHiddenBenchAlive = Math.max(0, oppAliveCount - oppVisibleAlive);
  const oppEstHpFrac = (oppVisibleHpSum + oppHiddenBenchAlive) / Math.max(1, oppTeam.length);

  const aliveAdv = (myAlive.length - oppAliveCount) / Math.max(1, Math.max(myTeam.length, oppTeam.length));
  const hpAdv = myMeanHp - oppEstHpFrac;

  let activeBonus = 0;
  const myActives = myActiveIndices.map((i) => myTeam[i]).filter(isMonAlive);
  const oppActives = oppActiveIndices.map((i) => oppTeam[i]).filter(isMonAlive);

  for (const m of myActives) {
    const stages =
      (m.statStages.attack || 0) +
      (m.statStages.spAtk || 0) +
      (m.statStages.defense || 0) +
      (m.statStages.spDef || 0) +
      (m.statStages.speed || 0);
    activeBonus += stages * 0.025;
    if (m.status === 'Sleep' || m.status === 'Freeze') activeBonus -= 0.1;
    else if (m.status) activeBonus -= 0.04;
  }

  for (const o of oppActives) {
    const stages =
      (o.statStages.attack || 0) +
      (o.statStages.spAtk || 0) +
      (o.statStages.defense || 0) +
      (o.statStages.spDef || 0) +
      (o.statStages.speed || 0);
    activeBonus -= stages * 0.025;
    if (o.status === 'Sleep' || o.status === 'Freeze') activeBonus += 0.1;
    else if (o.status) activeBonus += 0.04;
  }

  const myTW = isMySideHost ? fieldConditions.tailwindTeam1 : fieldConditions.tailwindTeam2;
  const oppTW = isMySideHost ? fieldConditions.tailwindTeam2 : fieldConditions.tailwindTeam1;
  if ((myTW || 0) > 0) activeBonus += 0.06;
  if ((oppTW || 0) > 0) activeBonus -= 0.06;

  const myScreens =
    (isMySideHost ? fieldConditions.reflectTeam1 || 0 : fieldConditions.reflectTeam2 || 0) +
    (isMySideHost ? fieldConditions.lightScreenTeam1 || 0 : fieldConditions.lightScreenTeam2 || 0) +
    (isMySideHost ? fieldConditions.auroraVeilTeam1 || 0 : fieldConditions.auroraVeilTeam2 || 0);
  const oppScreens =
    (isMySideHost ? fieldConditions.reflectTeam2 || 0 : fieldConditions.reflectTeam1 || 0) +
    (isMySideHost ? fieldConditions.lightScreenTeam2 || 0 : fieldConditions.lightScreenTeam1 || 0) +
    (isMySideHost ? fieldConditions.auroraVeilTeam2 || 0 : fieldConditions.auroraVeilTeam1 || 0);
  if (myScreens > 0) activeBonus += 0.04;
  if (oppScreens > 0) activeBonus -= 0.04;

  // Public active positional matchup (never touches unrevealed opponent bench)
  let matchupScore = 0;
  for (const m of myActives) {
    const mTypes = getMonTypes(m);
    for (const o of oppActives) {
      let bestOff = 1;
      for (const mv of m.moves) {
        if (mv.currentPp <= 0 || mv.move.category === 'Status' || mv.move.power <= 0) continue;
        const mt = getEffectiveMoveType(mv.move, m, fieldConditions);
        const eff = getEffectiveTypeMultiplier(mv.move, mt, m, o);
        if (eff > bestOff) bestOff = eff;
      }
      if (bestOff >= 2) matchupScore += 0.035;

      let worstDef = 1;
      for (const ot of getMonTypes(o)) {
        const eff = getTypeEffectiveness(ot, mTypes);
        if (eff > worstDef) worstDef = eff;
      }
      for (const om of o.moves) {
        if (om.currentPp <= 0 || om.move.category === 'Status' || om.move.power <= 0) continue;
        const omt = getEffectiveMoveType(om.move, o, fieldConditions);
        const eff = getEffectiveTypeMultiplier(om.move, omt, o, m);
        if (eff > worstDef) worstDef = eff;
      }
      if (worstDef >= 2) matchupScore -= 0.04;
    }
  }
  const clampedMatchup = Math.max(-0.1, Math.min(0.1, matchupScore));

  const raw = aliveAdv * 1.15 + hpAdv * 0.9 + activeBonus + clampedMatchup;
  return Math.tanh(raw);
}
