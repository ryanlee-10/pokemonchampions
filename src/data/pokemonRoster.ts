import type { PokemonSpecies } from '../types/pokemon';

export const POKEMON_ROSTER: PokemonSpecies[] = [
  // 1. Rillaboom
  {
    id: 'rillaboom',
    name: 'Rillaboom',
    types: ['Grass'],
    baseStats: { hp: 100, attack: 125, defense: 90, spAtk: 60, spDef: 70, speed: 85 },
    abilities: ['Grassy Surge', 'Overgrow'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/812.png',
    learnset: ['grassy_glide', 'wood_hammer', 'drum_beating', 'fake_out', 'u_turn', 'knock_off', 'high_horsepower', 'protect', 'bullet_seed', 'drain_punch', 'superpower', 'stomping_tantrum', 'swords_dance', 'bulk_up', 'taunt', 'brick_break', 'leech_seed', 'body_press', 'low_kick', 'acrobatics', 'trailblaze', 'grassy_terrain', 'boomburst', 'substitute']
  },
  // 2. Sneasler
  {
    id: 'sneasler',
    name: 'Sneasler',
    types: ['Fighting', 'Poison'],
    baseStats: { hp: 80, attack: 130, defense: 60, spAtk: 40, spDef: 80, speed: 120 },
    abilities: ['Unburden', 'Pressure', 'Poison Touch'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/903.png',
    learnset: ['dire_claw', 'close_combat', 'rock_slide', 'protect', 'fake_out', 'feint', 'coaching', 'acrobatics', 'swords_dance', 'u_turn', 'throat_chop', 'gunk_shot', 'poison_jab', 'night_slash', 'taunt', 'quick_guard', 'detect', 'low_kick', 'brick_break', 'shadow_claw', 'fire_punch', 'lash_out', 'bulk_up', 'substitute']
  },
  // 3. Kingambit
  {
    id: 'kingambit',
    name: 'Kingambit',
    types: ['Dark', 'Steel'],
    baseStats: { hp: 100, attack: 135, defense: 120, spAtk: 60, spDef: 85, speed: 50 },
    abilities: ['Defiant', 'Supreme Overlord', 'Pressure'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/983.png',
    learnset: ['sucker_punch', 'kowtow_cleave', 'iron_head', 'swords_dance', 'low_kick', 'protect', 'iron_defense', 'brick_break', 'lash_out', 'foul_play', 'snarl', 'taunt', 'stealth_rock', 'thunder_wave', 'x_scissor', 'poison_jab', 'zen_headbutt', 'stone_edge', 'rock_tomb', 'air_slash', 'substitute', 'facade']
  },
  // 4. Basculegion (Male)
  {
    id: 'basculegion',
    name: 'Basculegion (Male)',
    types: ['Water', 'Ghost'],
    baseStats: { hp: 120, attack: 112, defense: 65, spAtk: 80, spDef: 75, speed: 78 },
    abilities: ['Swift Swim', 'Adaptability'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/902.png',
    learnset: ['last_respects', 'wave_crash', 'aqua_jet', 'head_smash', 'flip_turn', 'protect', 'liquidation', 'waterfall', 'phantom_force', 'shadow_ball', 'hydro_pump', 'surf', 'muddy_water', 'ice_beam', 'blizzard', 'icy_wind', 'psychic_fangs', 'crunch', 'zen_headbutt', 'rain_dance', 'substitute', 'facade']
  },
  // 5. Garchomp / Mega Garchomp Z & Mega Garchomp
  {
    id: 'garchomp',
    name: 'Garchomp',
    types: ['Dragon', 'Ground'],
    baseStats: { hp: 108, attack: 130, defense: 95, spAtk: 80, spDef: 85, speed: 102 },
    abilities: ['Rough Skin', 'Sand Veil'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/445.png',
    learnset: ['earthquake', 'dragon_claw', 'draco_meteor', 'earth_power', 'power_gem', 'flamethrower', 'rock_slide', 'swords_dance', 'stealth_rock', 'stomping_tantrum', 'protect', 'dragon_pulse', 'fire_blast', 'scale_shot', 'iron_head', 'crunch', 'liquidation', 'breaking_swipe', 'dragon_tail', 'stone_edge', 'rock_tomb', 'poison_jab', 'fire_fang', 'thunder_fang', 'bulldoze', 'scorching_sands', 'surf', 'outrage', 'substitute'],
    megaForm: [
      {
        megaName: 'Mega Garchomp Z',
        megaStoneId: 'garchompite_z',
        megaTypes: ['Dragon'],
        megaBaseStats: { hp: 108, attack: 130, defense: 85, spAtk: 141, spDef: 85, speed: 151 },
        megaAbility: 'Levitate',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/445.png'
      },
      {
        megaName: 'Mega Garchomp',
        megaStoneId: 'garchompite',
        megaTypes: ['Dragon', 'Ground'],
        megaBaseStats: { hp: 108, attack: 170, defense: 115, spAtk: 120, spDef: 95, speed: 92 },
        megaAbility: 'Sand Force',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10058.png'
      }
    ]
  },
  // 6. Incineroar
  {
    id: 'incineroar',
    name: 'Incineroar',
    types: ['Fire', 'Dark'],
    baseStats: { hp: 95, attack: 115, defense: 90, spAtk: 80, spDef: 90, speed: 60 },
    abilities: ['Intimidate', 'Blaze'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/727.png',
    learnset: ['fake_out', 'throat_chop', 'darkest_lariat', 'flare_blitz', 'parting_shot', 'protect', 'knock_off', 'will_o_wisp', 'taunt', 'u_turn', 'helping_hand', 'snarl', 'drain_punch', 'low_kick', 'close_combat', 'swords_dance', 'bulk_up', 'roar', 'brick_break', 'temper_flare', 'heat_wave', 'crunch', 'stomping_tantrum', 'fire_punch']
  },
  // 7. Salamence / Mega Salamence
  {
    id: 'salamence',
    name: 'Salamence',
    types: ['Dragon', 'Flying'],
    baseStats: { hp: 95, attack: 135, defense: 80, spAtk: 110, spDef: 80, speed: 100 },
    abilities: ['Intimidate', 'Moxie'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/373.png',
    learnset: ['double_edge', 'hyper_voice', 'draco_meteor', 'tailwind', 'roost', 'flamethrower', 'earthquake', 'protect', 'dragon_claw', 'dragon_dance', 'outrage', 'dual_wingbeat', 'air_slash', 'hurricane', 'fire_blast', 'heat_wave', 'hydro_pump', 'crunch', 'iron_head', 'rock_slide', 'breaking_swipe', 'dragon_tail', 'temper_flare', 'facade', 'substitute'],
    megaForm: {
      megaName: 'Mega Salamence',
      megaStoneId: 'salamencite',
      megaBaseStats: { hp: 95, attack: 145, defense: 130, spAtk: 120, spDef: 90, speed: 120 },
      megaAbility: 'Aerilate',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10089.png'
    }
  },
  // 8. Archaludon
  {
    id: 'archaludon',
    name: 'Archaludon',
    types: ['Steel', 'Dragon'],
    baseStats: { hp: 90, attack: 105, defense: 130, spAtk: 125, spDef: 65, speed: 85 },
    abilities: ['Stamina', 'Sturdy', 'Heavy Metal'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1018.png',
    learnset: ['electro_shot', 'flash_cannon', 'draco_meteor', 'body_press', 'snarl', 'dragon_pulse', 'protect', 'thunderbolt', 'steel_beam', 'iron_defense', 'roar', 'stealth_rock', 'rock_slide', 'heavy_slam', 'aura_sphere', 'dark_pulse', 'foul_play', 'breaking_swipe', 'dragon_tail', 'thunder_wave', 'light_screen', 'reflect', 'solar_beam', 'meteor_beam']
  },
  // 9. Floette (Eternal Flower) / Mega Floette
  {
    id: 'floette_eternal',
    name: 'Floette (Eternal Flower)',
    types: ['Fairy'],
    baseStats: { hp: 74, attack: 65, defense: 67, spAtk: 125, spDef: 128, speed: 92 },
    abilities: ['Flower Veil'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10061.png',
    learnset: ['light_of_ruin', 'moonblast', 'dazzling_gleam', 'calm_mind', 'wish', 'protect', 'energy_ball', 'giga_drain', 'psychic_move', 'alluring_voice', 'draining_kiss', 'disarming_voice', 'helping_hand', 'synthesis', 'pollen_puff', 'misty_terrain', 'grassy_terrain', 'safeguard', 'charm', 'trailblaze', 'substitute'],
    megaForm: {
      megaName: 'Mega Floette',
      megaStoneId: 'floettite',
      megaBaseStats: { hp: 74, attack: 85, defense: 87, spAtk: 155, spDef: 148, speed: 102 },
      megaAbility: 'Fairy Aura',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10061.png'
    }
  },
  // 10. Farigiraf
  {
    id: 'farigiraf',
    name: 'Farigiraf',
    types: ['Normal', 'Psychic'],
    baseStats: { hp: 120, attack: 90, defense: 70, spAtk: 110, spDef: 70, speed: 60 },
    abilities: ['Armor Tail', 'Cud Chew', 'Sap Sipper'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/981.png',
    learnset: ['hyper_voice', 'twin_beam', 'psychic_move', 'trick_room', 'helping_hand', 'imprison', 'protect', 'psyshock', 'dazzling_gleam', 'foul_play', 'shadow_ball', 'energy_ball', 'thunderbolt', 'nasty_plot', 'calm_mind', 'skill_swap', 'reflect', 'light_screen', 'thunder_wave', 'roar', 'psychic_noise', 'stored_power', 'crunch', 'psychic_fangs', 'agility', 'wish']
  },
  // 11. Whimsicott
  {
    id: 'whimsicott',
    name: 'Whimsicott',
    types: ['Grass', 'Fairy'],
    baseStats: { hp: 60, attack: 67, defense: 85, spAtk: 77, spDef: 75, speed: 116 },
    abilities: ['Prankster', 'Infiltrator', 'Chlorophyll'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/547.png',
    learnset: ['tailwind', 'moonblast', 'encore', 'taunt', 'sunny_day', 'helping_hand', 'protect', 'energy_ball', 'giga_drain', 'dazzling_gleam', 'leech_seed', 'stun_spore', 'charm', 'fake_tears', 'endeavor', 'memento', 'trick_room', 'switcheroo', 'u_turn', 'light_screen', 'safeguard', 'misty_terrain', 'grassy_terrain', 'hurricane', 'substitute']
  },
  // 12. Gholdengo
  {
    id: 'gholdengo',
    name: 'Gholdengo',
    types: ['Steel', 'Ghost'],
    baseStats: { hp: 87, attack: 60, defense: 95, spAtk: 133, spDef: 91, speed: 84 },
    abilities: ['Good as Gold'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1000.png',
    learnset: ['make_it_rain', 'shadow_ball', 'nasty_plot', 'thunderbolt', 'focus_blast', 'recover', 'protect', 'flash_cannon', 'steel_beam', 'dazzling_gleam', 'power_gem', 'psychic_move', 'psyshock', 'trick', 'thunder_wave', 'hex', 'night_shade', 'reflect', 'light_screen', 'substitute', 'thunder']
  },
  // 13. Pelipper
  {
    id: 'pelipper',
    name: 'Pelipper',
    types: ['Water', 'Flying'],
    baseStats: { hp: 60, attack: 50, defense: 100, spAtk: 95, spDef: 70, speed: 65 },
    abilities: ['Drizzle', 'Keen Eye', 'Rain Dish'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/279.png',
    learnset: ['hurricane', 'weather_ball', 'tailwind', 'protect', 'wide_guard', 'scald', 'hydro_pump', 'surf', 'muddy_water', 'icy_wind', 'u_turn', 'roost', 'helping_hand', 'knock_off', 'ice_beam', 'blizzard', 'chilling_water', 'air_slash', 'quick_guard', 'rain_dance', 'defog']
  },
  // 14. Tyranitar
  {
    id: 'tyranitar',
    name: 'Tyranitar',
    types: ['Rock', 'Dark'],
    baseStats: { hp: 100, attack: 134, defense: 110, spAtk: 95, spDef: 100, speed: 61 },
    abilities: ['Sand Stream', 'Unnerve'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/248.png',
    learnset: ['rock_slide', 'dragon_dance', 'low_kick', 'ice_punch', 'knock_off', 'protect', 'stone_edge', 'crunch', 'earthquake', 'high_horsepower', 'stomping_tantrum', 'fire_punch', 'thunder_punch', 'iron_head', 'heavy_slam', 'stealth_rock', 'taunt', 'roar', 'dragon_tail', 'brick_break', 'lash_out', 'superpower', 'rock_blast', 'rock_tomb', 'foul_play', 'ice_beam', 'flamethrower']
  },
  // 15. Charizard / Mega Charizard X & Y
  {
    id: 'charizard',
    name: 'Charizard',
    types: ['Fire', 'Flying'],
    baseStats: { hp: 78, attack: 84, defense: 78, spAtk: 109, spDef: 85, speed: 100 },
    abilities: ['Blaze', 'Solar Power'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
    learnset: ['heat_wave', 'solar_beam', 'weather_ball', 'protect', 'dragon_claw', 'dragon_dance', 'flare_blitz', 'flamethrower', 'fire_blast', 'overheat', 'air_slash', 'hurricane', 'scorching_sands', 'dragon_pulse', 'focus_blast', 'will_o_wisp', 'roost', 'tailwind', 'earthquake', 'fire_punch', 'thunder_punch', 'brick_break', 'temper_flare', 'acrobatics', 'belly_drum', 'swords_dance', 'substitute'],
    megaForm: [
      {
        megaName: 'Mega Charizard X',
        megaStoneId: 'charizardite_x',
        megaTypes: ['Fire', 'Dragon'],
        megaBaseStats: { hp: 78, attack: 130, defense: 111, spAtk: 130, spDef: 85, speed: 100 },
        megaAbility: 'Tough Claws',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10034.png'
      },
      {
        megaName: 'Mega Charizard Y',
        megaStoneId: 'charizardite_y',
        megaTypes: ['Fire', 'Flying'],
        megaBaseStats: { hp: 78, attack: 104, defense: 78, spAtk: 159, spDef: 115, speed: 100 },
        megaAbility: 'Drought',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10035.png'
      }
    ]
  },
  // 16. Sinistcha
  {
    id: 'sinistcha',
    name: 'Sinistcha',
    types: ['Grass', 'Ghost'],
    baseStats: { hp: 71, attack: 60, defense: 106, spAtk: 121, spDef: 80, speed: 70 },
    abilities: ['Hospitality', 'Heatproof'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1013.png',
    learnset: ['matcha_gotcha', 'shadow_ball', 'rage_powder', 'life_dew', 'strength_sap', 'trick_room', 'protect', 'imprison', 'hex', 'energy_ball', 'giga_drain', 'leaf_storm', 'scald', 'calm_mind', 'nasty_plot', 'iron_defense', 'foul_play', 'stun_spore', 'curse', 'night_shade', 'shadow_claw', 'substitute']
  },
  // 17. Hisuian Arcanine
  {
    id: 'arcanine_hisui',
    name: 'Arcanine (Hisui)',
    types: ['Fire', 'Rock'],
    baseStats: { hp: 95, attack: 115, defense: 80, spAtk: 95, spDef: 80, speed: 90 },
    abilities: ['Rock Head', 'Intimidate', 'Flash Fire'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10229.png',
    learnset: ['flare_blitz', 'head_smash', 'extreme_speed', 'will_o_wisp', 'wild_charge', 'protect', 'rock_slide', 'stone_edge', 'close_combat', 'crunch', 'psychic_fangs', 'snarl', 'helping_hand', 'morning_sun', 'roar', 'flamethrower', 'heat_wave', 'overheat', 'temper_flare', 'flame_charge', 'stealth_rock', 'bulldoze', 'facade']
  },
  // 18. Baxcalibur / Mega Baxcalibur
  {
    id: 'baxcalibur',
    name: 'Baxcalibur',
    types: ['Dragon', 'Ice'],
    baseStats: { hp: 115, attack: 145, defense: 92, spAtk: 75, spDef: 86, speed: 87 },
    abilities: ['Thermal Exchange', 'Ice Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/998.png',
    learnset: ['glaive_rush', 'ice_shard', 'dragon_dance', 'high_horsepower', 'iron_head', 'scale_shot', 'protect', 'icicle_crash', 'icicle_spear', 'earthquake', 'crunch', 'dragon_claw', 'outrage', 'breaking_swipe', 'dragon_tail', 'swords_dance', 'brick_break', 'zen_headbutt', 'ice_fang', 'avalanche', 'body_press', 'snowscape', 'substitute', 'facade'],
    megaForm: {
      megaName: 'Mega Baxcalibur',
      megaStoneId: 'baxcalibrite',
      megaBaseStats: { hp: 115, attack: 175, defense: 117, spAtk: 105, spDef: 101, speed: 87 },
      megaAbility: 'Thermal Exchange',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/998.png'
    }
  },
  // 19. Indeedee (Female)
  {
    id: 'indeedee_f',
    name: 'Indeedee (Female)',
    types: ['Psychic', 'Normal'],
    baseStats: { hp: 70, attack: 55, defense: 65, spAtk: 95, spDef: 105, speed: 85 },
    abilities: ['Psychic Surge', 'Own Tempo', 'Synchronize'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10186.png',
    learnset: ['follow_me', 'helping_hand', 'trick_room', 'imprison', 'psychic_move', 'protect', 'expanding_force', 'dazzling_gleam', 'alluring_voice', 'hyper_voice', 'shadow_ball', 'energy_ball', 'mystical_fire', 'psychic_noise', 'heal_pulse', 'reflect', 'light_screen', 'skill_swap', 'calm_mind', 'fake_tears', 'charm', 'psychic_terrain', 'stored_power']
  },
  // 20. Golisopod / Mega Golisopod
  {
    id: 'golisopod',
    name: 'Golisopod',
    types: ['Bug', 'Water'],
    baseStats: { hp: 75, attack: 125, defense: 140, spAtk: 60, spDef: 90, speed: 40 },
    abilities: ['Emergency Exit'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/768.png',
    learnset: ['first_impression', 'liquidation', 'sucker_punch', 'iron_head', 'leech_life', 'protect', 'aqua_jet', 'razor_shell', 'close_combat', 'knock_off', 'rock_slide', 'x_scissor', 'lunge', 'drill_run', 'poison_jab', 'bulk_up', 'swords_dance', 'wide_guard', 'taunt', 'pain_split', 'scald', 'ice_beam', 'substitute'],
    megaForm: {
      megaName: 'Mega Golisopod',
      megaStoneId: 'golisopodite',
      megaTypes: ['Bug', 'Steel'],
      megaBaseStats: { hp: 75, attack: 150, defense: 175, spAtk: 70, spDef: 120, speed: 40 },
      megaAbility: 'Tough Claws',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/768.png'
    }
  },
  // 21. Sylveon
  {
    id: 'sylveon',
    name: 'Sylveon',
    types: ['Fairy'],
    baseStats: { hp: 95, attack: 65, defense: 65, spAtk: 110, spDef: 130, speed: 60 },
    abilities: ['Pixilate', 'Cute Charm'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/700.png',
    learnset: ['hyper_voice', 'quick_attack', 'moonblast', 'psyshock', 'shadow_ball', 'calm_mind', 'wish', 'hyper_beam', 'protect', 'dazzling_gleam', 'draining_kiss', 'alluring_voice', 'mystical_fire', 'yawn', 'helping_hand', 'charm', 'fake_tears', 'baby_doll_eyes', 'reflect', 'light_screen', 'skill_swap', 'stored_power', 'substitute', 'safeguard']
  },
  // 22. Milotic
  {
    id: 'milotic',
    name: 'Milotic',
    types: ['Water'],
    baseStats: { hp: 95, attack: 60, defense: 79, spAtk: 100, spDef: 125, speed: 81 },
    abilities: ['Competitive', 'Marvel Scale'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/350.png',
    learnset: ['scald', 'muddy_water', 'ice_beam', 'icy_wind', 'recover', 'coil', 'hypnosis', 'haze', 'protect', 'hydro_pump', 'surf', 'chilling_water', 'alluring_voice', 'dragon_pulse', 'dragon_tail', 'flip_turn', 'life_dew', 'helping_hand', 'safeguard', 'light_screen', 'rain_dance', 'blizzard', 'rest', 'substitute']
  },
  // 23. Raichu / Mega Raichu Y
  {
    id: 'raichu',
    name: 'Raichu',
    types: ['Electric'],
    baseStats: { hp: 60, attack: 90, defense: 55, spAtk: 90, spDef: 80, speed: 110 },
    abilities: ['Lightning Rod', 'Static'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/26.png',
    learnset: ['fake_out', 'volt_switch', 'zap_cannon', 'focus_blast', 'endeavor', 'encore', 'protect', 'thunderbolt', 'thunder', 'discharge', 'electroweb', 'nuzzle', 'eerie_impulse', 'helping_hand', 'feint', 'nasty_plot', 'grass_knot', 'surf', 'alluring_voice', 'play_rough', 'brick_break', 'knock_off', 'trailblaze', 'wild_charge', 'quick_attack'],
    megaForm: {
      megaName: 'Mega Raichu Y',
      megaStoneId: 'raichunite_y',
      megaBaseStats: { hp: 60, attack: 100, defense: 55, spAtk: 160, spDef: 80, speed: 130 },
      megaAbility: 'No Guard',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/26.png'
    }
  },
  // 24. Dragonite / Mega Dragonite
  {
    id: 'dragonite',
    name: 'Dragonite',
    types: ['Dragon', 'Flying'],
    baseStats: { hp: 91, attack: 134, defense: 95, spAtk: 100, spDef: 100, speed: 80 },
    abilities: ['Multiscale', 'Inner Focus'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/149.png',
    learnset: ['extreme_speed', 'dragon_claw', 'earthquake', 'dragon_dance', 'roost', 'hyper_voice', 'double_edge', 'flamethrower', 'tailwind', 'draco_meteor', 'thunderbolt', 'ice_beam', 'protect', 'outrage', 'scale_shot', 'ice_spinner', 'fire_punch', 'thunder_punch', 'ice_punch', 'iron_head', 'low_kick', 'brick_break', 'superpower', 'aqua_jet', 'waterfall', 'hurricane', 'air_slash', 'heat_wave', 'fire_blast', 'thunder', 'blizzard', 'surf', 'hydro_pump', 'haze', 'encore', 'breaking_swipe', 'dragon_tail', 'facade'],
    megaForm: {
      megaName: 'Mega Dragonite',
      megaStoneId: 'dragoninite',
      megaBaseStats: { hp: 91, attack: 124, defense: 115, spAtk: 145, spDef: 125, speed: 100 },
      megaAbility: 'Multiscale',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/149.png'
    }
  },
  // 25. Grimmsnarl
  {
    id: 'grimmsnarl',
    name: 'Grimmsnarl',
    types: ['Dark', 'Fairy'],
    baseStats: { hp: 95, attack: 120, defense: 65, spAtk: 95, spDef: 75, speed: 60 },
    abilities: ['Prankster', 'Frisk'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/861.png',
    learnset: ['reflect', 'light_screen', 'spirit_break', 'foul_play', 'thunder_wave', 'parting_shot', 'fake_out', 'sucker_punch', 'play_rough', 'darkest_lariat', 'crunch', 'taunt', 'trick', 'bulk_up', 'drain_punch', 'low_kick', 'fire_punch', 'ice_punch', 'thunder_punch', 'stomping_tantrum', 'snarl', 'misty_terrain', 'protect', 'substitute']
  },
  // 26. Primarina
  {
    id: 'primarina',
    name: 'Primarina',
    types: ['Water', 'Fairy'],
    baseStats: { hp: 80, attack: 74, defense: 74, spAtk: 126, spDef: 116, speed: 60 },
    abilities: ['Liquid Voice', 'Torrent'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/730.png',
    learnset: ['hyper_voice', 'moonblast', 'sparkling_aria', 'dazzling_gleam', 'protect', 'hydro_pump', 'surf', 'muddy_water', 'scald', 'ice_beam', 'blizzard', 'icy_wind', 'energy_ball', 'psychic_move', 'psychic_noise', 'shadow_ball', 'draining_kiss', 'alluring_voice', 'calm_mind', 'haze', 'perish_song', 'life_dew', 'flip_turn', 'substitute']
  },
  // 27. Metagross / Mega Metagross
  {
    id: 'metagross',
    name: 'Metagross',
    types: ['Steel', 'Psychic'],
    baseStats: { hp: 80, attack: 135, defense: 130, spAtk: 95, spDef: 90, speed: 70 },
    abilities: ['Clear Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/376.png',
    learnset: ['iron_head', 'meteor_mash', 'zen_headbutt', 'bullet_punch', 'ice_punch', 'protect', 'heavy_slam', 'earthquake', 'stomping_tantrum', 'psychic_fangs', 'thunder_punch', 'fire_punch', 'knock_off', 'rock_slide', 'brick_break', 'hammer_arm', 'body_press', 'iron_defense', 'agility', 'stealth_rock', 'reflect', 'light_screen', 'trick', 'explosion', 'trailblaze', 'flash_cannon', 'psychic_move'],
    megaForm: {
      megaName: 'Mega Metagross',
      megaStoneId: 'metagrossite',
      megaBaseStats: { hp: 80, attack: 145, defense: 150, spAtk: 105, spDef: 110, speed: 110 },
      megaAbility: 'Tough Claws',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10076.png'
    }
  },
  // 28. Meowscarada
  {
    id: 'meowscarada',
    name: 'Meowscarada',
    types: ['Grass', 'Dark'],
    baseStats: { hp: 76, attack: 110, defense: 70, spAtk: 81, spDef: 70, speed: 123 },
    abilities: ['Protean', 'Overgrow'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/908.png',
    learnset: ['flower_trick', 'knock_off', 'u_turn', 'sucker_punch', 'triple_axel', 'protect', 'play_rough', 'low_kick', 'brick_break', 'leaf_storm', 'energy_ball', 'giga_drain', 'acrobatics', 'shadow_claw', 'thunder_punch', 'night_slash', 'taunt', 'trick', 'helping_hand', 'pollen_puff', 'toxic_spikes', 'skill_swap', 'leech_seed', 'substitute']
  },
  // 29. Gardevoir / Mega Gardevoir
  {
    id: 'gardevoir',
    name: 'Gardevoir',
    types: ['Psychic', 'Fairy'],
    baseStats: { hp: 68, attack: 65, defense: 65, spAtk: 125, spDef: 115, speed: 80 },
    abilities: ['Trace', 'Synchronize'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/282.png',
    learnset: ['hyper_voice', 'moonblast', 'dazzling_gleam', 'expanding_force', 'trick_room', 'imprison', 'calm_mind', 'protect', 'psychic_move', 'psyshock', 'psychic_noise', 'mystical_fire', 'shadow_ball', 'energy_ball', 'thunderbolt', 'focus_blast', 'icy_wind', 'draining_kiss', 'alluring_voice', 'will_o_wisp', 'thunder_wave', 'taunt', 'encore', 'trick', 'helping_hand', 'life_dew', 'heal_pulse', 'wish', 'reflect', 'light_screen', 'destiny_bond'],
    megaForm: {
      megaName: 'Mega Gardevoir',
      megaStoneId: 'gardevoirite',
      megaBaseStats: { hp: 68, attack: 85, defense: 65, spAtk: 165, spDef: 135, speed: 100 },
      megaAbility: 'Pixilate',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10051.png'
    }
  },
  // 30. Hippowdon
  {
    id: 'hippowdon',
    name: 'Hippowdon',
    types: ['Ground'],
    baseStats: { hp: 108, attack: 112, defense: 118, spAtk: 68, spDef: 72, speed: 47 },
    abilities: ['Sand Stream', 'Sand Force'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/450.png',
    learnset: ['earthquake', 'slack_off', 'stealth_rock', 'yawn', 'whirlwind', 'protect', 'high_horsepower', 'stomping_tantrum', 'rock_slide', 'stone_edge', 'rock_tomb', 'crunch', 'body_press', 'heavy_slam', 'ice_fang', 'fire_fang', 'thunder_fang', 'roar', 'curse', 'amnesia', 'sandstorm', 'iron_head']
  },
  // 31. Greninja / Mega Greninja
  {
    id: 'greninja',
    name: 'Greninja',
    types: ['Water', 'Dark'],
    baseStats: { hp: 72, attack: 95, defense: 67, spAtk: 103, spDef: 71, speed: 122 },
    abilities: ['Protean', 'Torrent'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/658.png',
    learnset: ['hydro_pump', 'scald', 'dark_pulse', 'ice_beam', 'water_shuriken', 'u_turn', 'protect', 'surf', 'blizzard', 'extrasensory', 'sludge_wave', 'gunk_shot', 'low_kick', 'night_slash', 'shadow_sneak', 'grass_knot', 'liquidation', 'waterfall', 'rock_slide', 'acrobatics', 'swords_dance', 'taunt', 'haze', 'toxic_spikes', 'switcheroo', 'substitute'],
    megaForm: {
      megaName: 'Mega Greninja',
      megaStoneId: 'greninjite',
      megaBaseStats: { hp: 72, attack: 125, defense: 77, spAtk: 133, spDef: 81, speed: 142 },
      megaAbility: 'Protean',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10116.png'
    }
  },
  // 32. Alolan Ninetales
  {
    id: 'ninetales_alola',
    name: 'Ninetales (Alola)',
    types: ['Ice', 'Fairy'],
    baseStats: { hp: 73, attack: 67, defense: 75, spAtk: 81, spDef: 100, speed: 109 },
    abilities: ['Snow Warning', 'Snow Cloak'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10103.png',
    learnset: ['aurora_veil', 'blizzard', 'freeze_dry', 'moonblast', 'encore', 'protect', 'dazzling_gleam', 'ice_beam', 'icy_wind', 'draining_kiss', 'alluring_voice', 'nasty_plot', 'calm_mind', 'disable', 'hypnosis', 'roar', 'helping_hand', 'snowscape', 'pain_split', 'foul_play', 'dark_pulse', 'substitute']
  },
  // 33. Gengar / Mega Gengar
  {
    id: 'gengar',
    name: 'Gengar',
    types: ['Ghost', 'Poison'],
    baseStats: { hp: 60, attack: 65, defense: 60, spAtk: 130, spDef: 75, speed: 110 },
    abilities: ['Cursed Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png',
    learnset: ['shadow_ball', 'sludge_bomb', 'perish_song', 'icy_wind', 'taunt', 'destiny_bond', 'protect', 'sludge_wave', 'hex', 'dazzling_gleam', 'focus_blast', 'thunderbolt', 'energy_ball', 'psychic_move', 'nasty_plot', 'will_o_wisp', 'encore', 'disable', 'trick', 'haze', 'clear_smog', 'acid_spray', 'night_shade', 'hypnosis', 'toxic_spikes', 'substitute'],
    megaForm: {
      megaName: 'Mega Gengar',
      megaStoneId: 'gengarite',
      megaBaseStats: { hp: 60, attack: 65, defense: 80, spAtk: 170, spDef: 95, speed: 130 },
      megaAbility: 'Shadow Tag',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10038.png'
    }
  },
  // 34. Froslass / Mega Froslass
  {
    id: 'froslass',
    name: 'Froslass',
    types: ['Ice', 'Ghost'],
    baseStats: { hp: 70, attack: 80, defense: 70, spAtk: 80, spDef: 70, speed: 110 },
    abilities: ['Snow Cloak', 'Cursed Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/478.png',
    learnset: ['blizzard', 'shadow_ball', 'aurora_veil', 'taunt', 'protect', 'ice_beam', 'icy_wind', 'triple_axel', 'poltergeist', 'hex', 'thunderbolt', 'draining_kiss', 'will_o_wisp', 'thunder_wave', 'destiny_bond', 'disable', 'trick', 'snowscape', 'pain_split', 'switcheroo', 'psychic_move', 'substitute'],
    megaForm: {
      megaName: 'Mega Froslass',
      megaStoneId: 'froslassite',
      megaBaseStats: { hp: 70, attack: 80, defense: 70, spAtk: 140, spDef: 100, speed: 120 },
      megaAbility: 'Snow Warning',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/478.png'
    }
  },
  // 35. Scizor / Mega Scizor
  {
    id: 'scizor',
    name: 'Scizor',
    types: ['Bug', 'Steel'],
    baseStats: { hp: 70, attack: 130, defense: 100, spAtk: 55, spDef: 80, speed: 65 },
    abilities: ['Technician', 'Swarm'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/212.png',
    learnset: ['bullet_punch', 'bug_bite', 'u_turn', 'swords_dance', 'dual_wingbeat', 'protect', 'x_scissor', 'pounce', 'lunge', 'close_combat', 'knock_off', 'trailblaze', 'iron_head', 'brick_break', 'acrobatics', 'feint', 'tailwind', 'defog', 'roost', 'iron_defense', 'agility', 'quick_attack', 'substitute', 'facade'],
    megaForm: {
      megaName: 'Mega Scizor',
      megaStoneId: 'scizorite',
      megaBaseStats: { hp: 70, attack: 150, defense: 140, spAtk: 65, spDef: 100, speed: 75 },
      megaAbility: 'Technician',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10046.png'
    }
  },
  // 36. Corviknight
  {
    id: 'corviknight',
    name: 'Corviknight',
    types: ['Flying', 'Steel'],
    baseStats: { hp: 98, attack: 87, defense: 105, spAtk: 53, spDef: 85, speed: 67 },
    abilities: ['Mirror Armor', 'Pressure', 'Unnerve'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/823.png',
    learnset: ['brave_bird', 'body_press', 'iron_defense', 'roost', 'tailwind', 'u_turn', 'protect', 'iron_head', 'dual_wingbeat', 'air_slash', 'bulk_up', 'defog', 'taunt', 'substitute', 'reflect', 'light_screen', 'agility', 'heavy_slam', 'facade']
  },
  // 37. Staraptor / Mega Staraptor
  {
    id: 'staraptor',
    name: 'Staraptor',
    types: ['Normal', 'Flying'],
    baseStats: { hp: 85, attack: 120, defense: 70, spAtk: 50, spDef: 60, speed: 100 },
    abilities: ['Intimidate', 'Reckless'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/398.png',
    learnset: ['brave_bird', 'close_combat', 'u_turn', 'final_gambit', 'protect', 'double_edge', 'quick_attack', 'dual_wingbeat', 'acrobatics', 'tailwind', 'roost', 'feather_dance', 'defog', 'endeavor', 'facade', 'agility', 'rain_dance', 'sunny_day', 'substitute'],
    megaForm: {
      megaName: 'Mega Staraptor',
      megaStoneId: 'staraptorite',
      megaTypes: ['Fighting', 'Flying'],
      megaBaseStats: { hp: 85, attack: 140, defense: 100, spAtk: 60, spDef: 90, speed: 110 },
      megaAbility: 'Contrary',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/398.png'
    }
  },
  // 38. Venusaur / Mega Venusaur
  {
    id: 'venusaur',
    name: 'Venusaur',
    types: ['Grass', 'Poison'],
    baseStats: { hp: 80, attack: 82, defense: 83, spAtk: 100, spDef: 100, speed: 80 },
    abilities: ['Chlorophyll', 'Overgrow'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/3.png',
    learnset: ['sludge_bomb', 'giga_drain', 'earth_power', 'sleep_powder', 'protect', 'energy_ball', 'leaf_storm', 'solar_beam', 'weather_ball', 'sludge_wave', 'synthesis', 'leech_seed', 'growth', 'knock_off', 'power_whip', 'seed_bomb', 'earthquake', 'amnesia', 'curse', 'toxic', 'sunny_day', 'substitute'],
    megaForm: {
      megaName: 'Mega Venusaur',
      megaStoneId: 'venusaurite',
      megaBaseStats: { hp: 80, attack: 100, defense: 123, spAtk: 122, spDef: 120, speed: 80 },
      megaAbility: 'Thick Fat',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10033.png'
    }
  },
  // 39. Gyarados / Mega Gyarados
  {
    id: 'gyarados',
    name: 'Gyarados',
    types: ['Water', 'Flying'],
    baseStats: { hp: 95, attack: 125, defense: 79, spAtk: 60, spDef: 100, speed: 81 },
    abilities: ['Intimidate', 'Moxie'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/130.png',
    learnset: ['waterfall', 'crunch', 'dragon_dance', 'earthquake', 'ice_fang', 'protect', 'aqua_tail', 'stone_edge', 'iron_head', 'power_whip', 'temper_flare', 'taunt', 'thunder_wave', 'roar', 'dragon_tail', 'helping_hand', 'icy_wind', 'scald', 'hydro_pump', 'hurricane', 'thunder', 'flamethrower', 'substitute', 'facade'],
    megaForm: {
      megaName: 'Mega Gyarados',
      megaStoneId: 'gyaradosite',
      megaTypes: ['Water', 'Dark'],
      megaBaseStats: { hp: 95, attack: 155, defense: 109, spAtk: 70, spDef: 130, speed: 81 },
      megaAbility: 'Mold Breaker',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10041.png'
    }
  },
  // 40. Lucario / Mega Lucario Z & Mega Lucario
  {
    id: 'lucario',
    name: 'Lucario',
    types: ['Fighting', 'Steel'],
    baseStats: { hp: 70, attack: 110, defense: 70, spAtk: 115, spDef: 70, speed: 90 },
    abilities: ['Inner Focus', 'Justified'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png',
    learnset: ['close_combat', 'meteor_mash', 'extreme_speed', 'swords_dance', 'bullet_punch', 'aura_sphere', 'vacuum_wave', 'flash_cannon', 'shadow_ball', 'dark_pulse', 'dragon_pulse', 'nasty_plot', 'protect', 'drain_punch', 'high_jump_kick', 'brick_break', 'ice_punch', 'thunder_punch', 'crunch', 'earthquake', 'rock_slide', 'stone_edge', 'iron_defense', 'psychic_move', 'focus_blast', 'water_pulse', 'agility', 'coaching', 'detect', 'quick_guard', 'feint', 'final_gambit', 'substitute'],
    megaForm: [
      {
        megaName: 'Mega Lucario Z',
        megaStoneId: 'lucarionite_z',
        megaBaseStats: { hp: 70, attack: 100, defense: 70, spAtk: 164, spDef: 70, speed: 151 },
        megaAbility: 'Aura Guard',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/448.png'
      },
      {
        megaName: 'Mega Lucario',
        megaStoneId: 'lucarionite',
        megaBaseStats: { hp: 70, attack: 145, defense: 88, spAtk: 145, spDef: 70, speed: 112 },
        megaAbility: 'Adaptability',
        megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10059.png'
      }
    ]
  },
  // 41. Hydreigon
  {
    id: 'hydreigon',
    name: 'Hydreigon',
    types: ['Dark', 'Dragon'],
    baseStats: { hp: 92, attack: 105, defense: 90, spAtk: 125, spDef: 90, speed: 98 },
    abilities: ['Levitate'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/635.png',
    learnset: ['dark_pulse', 'draco_meteor', 'flamethrower', 'earth_power', 'tailwind', 'nasty_plot', 'protect', 'dragon_pulse', 'flash_cannon', 'fire_blast', 'heat_wave', 'surf', 'hydro_pump', 'focus_blast', 'u_turn', 'snarl', 'taunt', 'thunder_wave', 'roar', 'dragon_tail', 'breaking_swipe', 'substitute', 'stealth_rock', 'crunch', 'superpower']
  },
  // 42. Delphox / Mega Delphox
  {
    id: 'delphox',
    name: 'Delphox',
    types: ['Fire', 'Psychic'],
    baseStats: { hp: 75, attack: 69, defense: 72, spAtk: 114, spDef: 100, speed: 104 },
    abilities: ['Blaze', 'Magician'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/655.png',
    learnset: ['heat_wave', 'psychic_move', 'nasty_plot', 'will_o_wisp', 'focus_blast', 'protect', 'flamethrower', 'fire_blast', 'overheat', 'mystical_fire', 'psyshock', 'expanding_force', 'dazzling_gleam', 'shadow_ball', 'grass_knot', 'solar_beam', 'calm_mind', 'trick', 'switcheroo', 'trick_room', 'encore', 'hypnosis', 'light_screen', 'skill_swap', 'substitute'],
    megaForm: {
      megaName: 'Mega Delphox',
      megaStoneId: 'delphoxite',
      megaBaseStats: { hp: 75, attack: 69, defense: 72, spAtk: 159, spDef: 125, speed: 134 },
      megaAbility: 'Levitate',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/655.png'
    }
  },
  // 43. Swampert / Mega Swampert
  {
    id: 'swampert',
    name: 'Swampert',
    types: ['Water', 'Ground'],
    baseStats: { hp: 100, attack: 110, defense: 90, spAtk: 85, spDef: 90, speed: 60 },
    abilities: ['Torrent', 'Damp'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/260.png',
    learnset: ['waterfall', 'earthquake', 'ice_punch', 'flip_turn', 'yawn', 'protect', 'liquidation', 'wave_crash', 'high_horsepower', 'stomping_tantrum', 'rock_slide', 'stone_edge', 'stealth_rock', 'wide_guard', 'helping_hand', 'roar', 'curse', 'bulk_up', 'body_press', 'hammer_arm', 'scald', 'hydro_pump', 'muddy_water', 'earth_power', 'ice_beam', 'icy_wind', 'knock_off', 'rain_dance'],
    megaForm: {
      megaName: 'Mega Swampert',
      megaStoneId: 'swampertite',
      megaBaseStats: { hp: 100, attack: 150, defense: 110, spAtk: 95, spDef: 110, speed: 70 },
      megaAbility: 'Swift Swim',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10064.png'
    }
  },
  // 44. Mimikyu
  {
    id: 'mimikyu',
    name: 'Mimikyu',
    types: ['Ghost', 'Fairy'],
    baseStats: { hp: 55, attack: 90, defense: 80, spAtk: 50, spDef: 105, speed: 96 },
    abilities: ['Disguise'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/778.png',
    learnset: ['play_rough', 'shadow_sneak', 'shadow_claw', 'swords_dance', 'trick_room', 'taunt', 'protect', 'drain_punch', 'wood_hammer', 'shadow_ball', 'will_o_wisp', 'destiny_bond', 'curse', 'pain_split', 'thunder_wave', 'trick', 'charm', 'psychic_move', 'dazzling_gleam', 'substitute', 'phantom_force', 'leech_life']
  },
  // 46. Aerodactyl / Mega Aerodactyl
  {
    id: 'aerodactyl',
    name: 'Aerodactyl',
    types: ['Rock', 'Flying'],
    baseStats: { hp: 80, attack: 105, defense: 65, spAtk: 60, spDef: 75, speed: 130 },
    abilities: ['Unnerve', 'Pressure'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/142.png',
    learnset: ['rock_slide', 'dual_wingbeat', 'tailwind', 'earthquake', 'ice_fang', 'taunt', 'rain_dance', 'protect', 'stone_edge', 'head_smash', 'brave_bird', 'iron_head', 'crunch', 'psychic_fangs', 'fire_fang', 'thunder_fang', 'dragon_claw', 'stealth_rock', 'wide_guard', 'roost', 'whirlwind', 'roar', 'dragon_dance', 'aqua_tail', 'substitute'],
    megaForm: {
      megaName: 'Mega Aerodactyl',
      megaStoneId: 'aerodactylite',
      megaBaseStats: { hp: 80, attack: 135, defense: 85, spAtk: 70, spDef: 95, speed: 150 },
      megaAbility: 'Tough Claws',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10042.png'
    }
  },
  // 47. Torkoal
  {
    id: 'torkoal',
    name: 'Torkoal',
    types: ['Fire'],
    baseStats: { hp: 70, attack: 85, defense: 140, spAtk: 85, spDef: 70, speed: 20 },
    abilities: ['Drought', 'White Smoke'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/324.png',
    learnset: ['eruption', 'heat_wave', 'overheat', 'earth_power', 'body_press', 'protect', 'flamethrower', 'fire_blast', 'lava_plume', 'solar_beam', 'clear_smog', 'will_o_wisp', 'yawn', 'stealth_rock', 'rapid_spin', 'iron_defense', 'shell_smash', 'helping_hand', 'scorching_sands', 'burning_jealousy', 'weather_ball']
  },
  // 48. Annihilape
  {
    id: 'annihilape',
    name: 'Annihilape',
    types: ['Fighting', 'Ghost'],
    baseStats: { hp: 110, attack: 115, defense: 80, spAtk: 50, spDef: 90, speed: 90 },
    abilities: ['Defiant'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/979.png',
    learnset: ['rage_fist', 'drain_punch', 'close_combat', 'final_gambit', 'bulk_up', 'protect', 'shadow_claw', 'phantom_force', 'ice_punch', 'fire_punch', 'thunder_punch', 'gunk_shot', 'earthquake', 'stomping_tantrum', 'rock_slide', 'stone_edge', 'u_turn', 'taunt', 'encore', 'coaching', 'stealth_rock', 'screech', 'brick_break', 'low_kick', 'night_shade', 'substitute', 'facade']
  },
  // 49. Rotom-Wash
  {
    id: 'rotom_wash',
    name: 'Rotom (Wash)',
    types: ['Electric', 'Water'],
    baseStats: { hp: 50, attack: 65, defense: 107, spAtk: 105, spDef: 107, speed: 86 },
    abilities: ['Levitate'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10009.png',
    learnset: ['hydro_pump', 'volt_switch', 'will_o_wisp', 'thunderbolt', 'protect', 'thunder', 'discharge', 'electroweb', 'thunder_wave', 'shadow_ball', 'hex', 'dark_pulse', 'foul_play', 'trick', 'nasty_plot', 'reflect', 'light_screen', 'helping_hand', 'pain_split', 'rain_dance', 'eerie_impulse', 'substitute']
  },
  // 50. Scrafty / Mega Scrafty
  {
    id: 'scrafty',
    name: 'Scrafty',
    types: ['Dark', 'Fighting'],
    baseStats: { hp: 65, attack: 90, defense: 115, spAtk: 45, spDef: 115, speed: 58 },
    abilities: ['Intimidate'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/560.png',
    learnset: ['fake_out', 'drain_punch', 'knock_off', 'close_combat', 'taunt', 'protect', 'crunch', 'foul_play', 'snarl', 'iron_head', 'ice_punch', 'fire_punch', 'thunder_punch', 'poison_jab', 'rock_slide', 'zen_headbutt', 'dragon_dance', 'bulk_up', 'coaching', 'quick_guard', 'detect', 'encore', 'roar', 'acid_spray', 'brick_break', 'substitute'],
    megaForm: {
      megaName: 'Mega Scrafty',
      megaStoneId: 'scraftinite',
      megaBaseStats: { hp: 65, attack: 130, defense: 135, spAtk: 55, spDef: 135, speed: 68 },
      megaAbility: 'Intimidate',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/560.png'
    }
  },
  // 54. Snorlax
  {
    id: 'snorlax',
    name: 'Snorlax',
    types: ['Normal'],
    baseStats: { hp: 160, attack: 110, defense: 65, spAtk: 65, spDef: 110, speed: 30 },
    abilities: ['Thick Fat'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/143.png',
    learnset: ['body_slam', 'double_edge', 'high_horsepower', 'belly_drum', 'curse', 'protect', 'fissure', 'stockpile', 'facade', 'earthquake', 'stomping_tantrum', 'heavy_slam', 'crunch', 'darkest_lariat', 'fire_punch', 'ice_punch', 'thunder_punch', 'hammer_arm', 'rock_slide', 'gunk_shot', 'seed_bomb', 'yawn', 'rest', 'amnesia', 'body_press', 'substitute']
  },
  // 55. Blastoise / Mega Blastoise
  {
    id: 'blastoise',
    name: 'Blastoise',
    types: ['Water'],
    baseStats: { hp: 79, attack: 83, defense: 100, spAtk: 85, spDef: 105, speed: 78 },
    abilities: ['Torrent', 'Rain Dish'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/9.png',
    learnset: ['water_pulse', 'dark_pulse', 'aura_sphere', 'ice_beam', 'shell_smash', 'protect', 'hydro_pump', 'surf', 'muddy_water', 'scald', 'wave_crash', 'liquidation', 'aqua_jet', 'flip_turn', 'blizzard', 'icy_wind', 'flash_cannon', 'dragon_pulse', 'focus_blast', 'rapid_spin', 'fake_out', 'follow_me', 'helping_hand', 'life_dew', 'yawn', 'haze', 'iron_defense', 'body_press', 'rain_dance'],
    megaForm: {
      megaName: 'Mega Blastoise',
      megaStoneId: 'blastoisinite',
      megaBaseStats: { hp: 79, attack: 103, defense: 120, spAtk: 135, spDef: 115, speed: 78 },
      megaAbility: 'Mega Launcher',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10036.png'
    }
  },
  // 56. Scovillain / Mega Scovillain
  {
    id: 'scovillain',
    name: 'Scovillain',
    types: ['Grass', 'Fire'],
    baseStats: { hp: 65, attack: 108, defense: 65, spAtk: 108, spDef: 65, speed: 75 },
    abilities: ['Chlorophyll'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/952.png',
    learnset: ['overheat', 'giga_drain', 'rage_powder', 'leech_seed', 'protect', 'flamethrower', 'fire_blast', 'heat_wave', 'solar_beam', 'energy_ball', 'leaf_storm', 'seed_bomb', 'crunch', 'stomping_tantrum', 'will_o_wisp', 'growth', 'sunny_day', 'burning_jealousy', 'temper_flare', 'trailblaze', 'substitute'],
    megaForm: {
      megaName: 'Mega Scovillain',
      megaStoneId: 'scovillainite',
      megaBaseStats: { hp: 65, attack: 138, defense: 85, spAtk: 138, spDef: 85, speed: 75 },
      megaAbility: 'Spicy Spray',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/952.png'
    }
  },
  // 63. Meowstic / Mega Meowstic
  {
    id: 'meowstic',
    name: 'Meowstic',
    types: ['Psychic'],
    baseStats: { hp: 74, attack: 48, defense: 76, spAtk: 83, spDef: 81, speed: 104 },
    abilities: ['Prankster', 'Infiltrator'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/678.png',
    learnset: ['expanding_force', 'psychic_move', 'shadow_ball', 'nasty_plot', 'skill_swap', 'fake_out', 'protect', 'psyshock', 'psychic_noise', 'dazzling_gleam', 'alluring_voice', 'energy_ball', 'thunderbolt', 'dark_pulse', 'reflect', 'light_screen', 'thunder_wave', 'yawn', 'charm', 'fake_tears', 'helping_hand', 'trick_room', 'trick', 'imprison', 'sunny_day', 'rain_dance', 'calm_mind', 'stored_power'],
    megaForm: {
      megaName: 'Mega Meowstic',
      megaStoneId: 'meowsticite',
      megaBaseStats: { hp: 74, attack: 48, defense: 76, spAtk: 143, spDef: 101, speed: 124 },
      megaAbility: 'Trace',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/678.png'
    }
  },
  // 68. Crabominable / Mega Crabominable
  {
    id: 'crabominable',
    name: 'Crabominable',
    types: ['Fighting', 'Ice'],
    baseStats: { hp: 97, attack: 132, defense: 77, spAtk: 62, spDef: 67, speed: 43 },
    abilities: ['Iron Fist'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/740.png',
    learnset: ['ice_hammer', 'ice_spinner', 'close_combat', 'mach_punch', 'drain_punch', 'thunder_punch', 'stomping_tantrum', 'crabhammer', 'protect', 'ice_punch', 'icicle_crash', 'avalanche', 'earthquake', 'rock_slide', 'stone_edge', 'iron_head', 'zen_headbutt', 'gunk_shot', 'bulk_up', 'iron_defense', 'amnesia', 'wide_guard', 'coaching', 'brick_break', 'superpower', 'facade', 'substitute'],
    megaForm: {
      megaName: 'Mega Crabominable',
      megaStoneId: 'crabominite',
      megaBaseStats: { hp: 97, attack: 157, defense: 122, spAtk: 62, spDef: 107, speed: 33 },
      megaAbility: 'Iron Fist',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/740.png'
    }
  },
  // 69. Drampa / Mega Drampa
  {
    id: 'drampa',
    name: 'Drampa',
    types: ['Normal', 'Dragon'],
    baseStats: { hp: 78, attack: 60, defense: 85, spAtk: 135, spDef: 91, speed: 36 },
    abilities: ['Berserk', 'Cloud Nine'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/780.png',
    learnset: ['hyper_voice', 'draco_meteor', 'dragon_pulse', 'earth_power', 'flamethrower', 'protect', 'fire_blast', 'heat_wave', 'ice_beam', 'blizzard', 'thunderbolt', 'thunder', 'energy_ball', 'shadow_ball', 'focus_blast', 'surf', 'alluring_voice', 'calm_mind', 'roost', 'glare', 'roar', 'dragon_tail', 'defog', 'rain_dance', 'sunny_day'],
    megaForm: {
      megaName: 'Mega Drampa',
      megaStoneId: 'drampanite',
      megaBaseStats: { hp: 78, attack: 85, defense: 110, spAtk: 160, spDef: 116, speed: 36 },
      megaAbility: 'Berserk',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/780.png'
    }
  },
  // 70. Slowbro / Mega Slowbro
  {
    id: 'slowbro',
    name: 'Slowbro',
    types: ['Water', 'Psychic'],
    baseStats: { hp: 95, attack: 75, defense: 110, spAtk: 100, spDef: 80, speed: 30 },
    abilities: ['Regenerator', 'Oblivious'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/80.png',
    learnset: ['hydro_pump', 'scald', 'ice_beam', 'surf', 'hypnosis', 'encore', 'protect', 'trick_room', 'psychic_move', 'psyshock', 'psychic_noise', 'slack_off', 'calm_mind', 'iron_defense', 'body_press', 'flamethrower', 'fire_blast', 'blizzard', 'icy_wind', 'thunder_wave', 'yawn', 'foul_play', 'helping_hand', 'chilling_water', 'nasty_plot', 'stored_power', 'heal_pulse', 'skill_swap', 'amnesia'],
    megaForm: {
      megaName: 'Mega Slowbro',
      megaStoneId: 'slowbronite',
      megaBaseStats: { hp: 95, attack: 75, defense: 180, spAtk: 130, spDef: 80, speed: 30 },
      megaAbility: 'Shell Armor',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10071.png'
    }
  },
    {
    id: 'aegislash',
    name: 'Aegislash',
    types: ['Steel', 'Ghost'],
    baseStats: { hp: 60, attack: 50, defense: 140, spAtk: 50, spDef: 140, speed: 60 },
    abilities: ['Stance Change'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/681.png',
    learnset: ['kings_shield', 'shadow_ball', 'shadow_sneak', 'flash_cannon', 'sacred_sword', 'toxic', 'wide_guard', 'substitute', 'iron_head', 'steel_beam', 'iron_defense', 'swords_dance', 'close_combat', 'shadow_claw', 'night_slash', 'air_slash', 'destiny_bond', 'gyro_ball', 'brick_break', 'head_smash', 'rock_slide', 'solar_blade', 'reflect']
  },
    {
    id: 'glimmora',
    name: 'Glimmora',
    types: ['Rock', 'Poison'],
    baseStats: { hp: 83, attack: 55, defense: 90, spAtk: 130, spDef: 81, speed: 86 },
    abilities: ['Toxic Debris', 'Corrosion'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/969.png',
    learnset: ['sludge_wave', 'mortal_spin', 'power_gem', 'earth_power', 'stealth_rock', 'toxic_spikes', 'spiky_shield', 'sludge_bomb', 'venoshock', 'acid_spray', 'meteor_beam', 'dazzling_gleam', 'energy_ball', 'flash_cannon', 'rock_slide', 'rock_blast', 'rock_tomb', 'reflect', 'light_screen', 'sandstorm', 'explosion', 'protect', 'substitute']
  },
    {
    id: 'kleavor',
    name: 'Kleavor',
    types: ['Bug', 'Rock'],
    baseStats: { hp: 70, attack: 135, defense: 95, spAtk: 45, spDef: 70, speed: 85 },
    abilities: ['Sharpness', 'Sheer Force'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/900.png',
    learnset: ['stone_axe', 'x_scissor', 'night_slash', 'close_combat', 'protect', 'rock_slide', 'stone_edge', 'u_turn', 'lunge', 'pounce', 'dual_wingbeat', 'acrobatics', 'swords_dance', 'trailblaze', 'brick_break', 'defog', 'feint', 'tailwind', 'quick_attack', 'agility', 'substitute', 'facade']
  },
    {
    id: 'lycanroc_dusk',
    name: 'Lycanroc (Dusk)',
    types: ['Rock'],
    baseStats: { hp: 75, attack: 117, defense: 65, spAtk: 55, spDef: 65, speed: 110 },
    abilities: ['Tough Claws', 'Sand Rush', 'Vital Spirit'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/10126.png',
    learnset: ['accelerock', 'rock_slide', 'close_combat', 'protect', 'stone_edge', 'rock_blast', 'rock_tomb', 'crunch', 'sucker_punch', 'psychic_fangs', 'play_rough', 'drill_run', 'stomping_tantrum', 'iron_head', 'fire_fang', 'thunder_fang', 'swords_dance', 'bulk_up', 'taunt', 'endeavor', 'stealth_rock', 'roar', 'brick_break', 'substitute']
  },
    {
    id: 'dragapult',
    name: 'Dragapult',
    types: ['Dragon', 'Ghost'],
    baseStats: { hp: 88, attack: 120, defense: 75, spAtk: 100, spDef: 75, speed: 142 },
    abilities: ['Infiltrator', 'Clear Body', 'Cursed Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/887.png',
    learnset: ['dragon_darts', 'phantom_force', 'shadow_ball', 'u_turn', 'protect', 'draco_meteor', 'dragon_pulse', 'flamethrower', 'fire_blast', 'thunderbolt', 'thunder', 'surf', 'hydro_pump', 'sucker_punch', 'will_o_wisp', 'thunder_wave', 'helping_hand', 'dragon_dance', 'breaking_swipe', 'dragon_tail', 'hex', 'psychic_fangs', 'acrobatics', 'reflect', 'light_screen', 'disable', 'substitute']
  },
    {
    id: 'sableye',
    name: 'Sableye',
    types: ['Dark', 'Ghost'],
    baseStats: { hp: 50, attack: 75, defense: 75, spAtk: 65, spDef: 65, speed: 50 },
    abilities: ['Prankster', 'Keen Eye', 'Stall'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/302.png',
    learnset: ['quash', 'rain_dance', 'foul_play', 'recover', 'taunt', 'disable', 'protect', 'will_o_wisp', 'thunder_wave', 'encore', 'fake_out', 'knock_off', 'snarl', 'night_shade', 'shadow_ball', 'dazzling_gleam', 'reflect', 'light_screen', 'helping_hand', 'trick', 'skill_swap', 'sunny_day', 'feint', 'pain_split', 'calm_mind', 'substitute']
  },
    {
    id: 'toxtricity',
    name: 'Toxtricity',
    types: ['Electric', 'Poison'],
    baseStats: { hp: 75, attack: 98, defense: 70, spAtk: 114, spDef: 70, speed: 75 },
    abilities: ['Punk Rock', 'Plus', 'Minus'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/849.png',
    learnset: ['overdrive', 'boomburst', 'sludge_bomb', 'volt_switch', 'protect', 'sludge_wave', 'thunderbolt', 'discharge', 'snarl', 'hex', 'acid_spray', 'venoshock', 'drain_punch', 'gunk_shot', 'fire_punch', 'thunder_punch', 'wild_charge', 'throat_chop', 'taunt', 'encore', 'nuzzle', 'toxic_spikes', 'eerie_impulse', 'substitute']
  },
    {
    id: 'sirfetchd',
    name: 'Sirfetch\'d',
    types: ['Fighting'],
    baseStats: { hp: 62, attack: 135, defense: 95, spAtk: 68, spDef: 82, speed: 65 },
    abilities: ['Scrappy', 'Steadfast'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/865.png',
    learnset: ['close_combat', 'brave_bird', 'leaf_blade', 'knock_off', 'protect', 'meteor_assault', 'first_impression', 'dual_wingbeat', 'poison_jab', 'iron_defense', 'swords_dance', 'brick_break', 'night_slash', 'solar_blade', 'throat_chop', 'feint', 'detect', 'quick_guard', 'helping_hand', 'body_slam', 'facade', 'substitute']
  },
    {
    id: 'indeedee_m',
    name: 'Indeedee (Male)',
    types: ['Psychic', 'Normal'],
    baseStats: { hp: 60, attack: 65, defense: 55, spAtk: 105, spDef: 95, speed: 95 },
    abilities: ['Psychic Surge', 'Inner Focus', 'Synchronize'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/876.png',
    learnset: ['expanding_force', 'shadow_ball', 'dazzling_gleam', 'trick', 'trick_room', 'helping_hand', 'imprison', 'protect', 'psychic_move', 'psyshock', 'psychic_noise', 'mystical_fire', 'energy_ball', 'hyper_voice', 'alluring_voice', 'encore', 'calm_mind', 'after_you', 'skill_swap', 'psychic_terrain', 'stored_power', 'substitute']
  },
    {
    id: 'armarouge',
    name: 'Armarouge',
    types: ['Fire', 'Psychic'],
    baseStats: { hp: 85, attack: 60, defense: 100, spAtk: 125, spDef: 80, speed: 75 },
    abilities: ['Flash Fire', 'Weak Armor'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/936.png',
    learnset: ['armor_cannon', 'expanding_force', 'trick_room', 'wide_guard', 'protect', 'heat_wave', 'flamethrower', 'fire_blast', 'overheat', 'mystical_fire', 'psychic_move', 'psyshock', 'psychic_noise', 'energy_ball', 'aura_sphere', 'focus_blast', 'flash_cannon', 'dark_pulse', 'shadow_ball', 'meteor_beam', 'calm_mind', 'iron_defense', 'will_o_wisp', 'clear_smog', 'acid_spray', 'destiny_bond', 'helping_hand', 'reflect', 'light_screen', 'stored_power']
  },
  // 71. Psyduck
  {
    id: 'psyduck',
    name: 'Psyduck',
    types: ['Water'],
    baseStats: { hp: 50, attack: 52, defense: 48, spAtk: 65, spDef: 50, speed: 55 },
    abilities: ['Cloud Nine', 'Swift Swim', 'Damp'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/54.png',
    learnset: ['hydro_pump', 'scald', 'ice_beam', 'surf', 'hypnosis', 'encore', 'protect', 'muddy_water', 'chilling_water', 'blizzard', 'icy_wind', 'psychic_move', 'psyshock', 'clear_smog', 'yawn', 'disable', 'helping_hand', 'haze', 'rain_dance', 'calm_mind', 'nasty_plot', 'light_screen', 'substitute']
  },
  // 72. Pawmot
  {
    id: 'pawmot',
    name: 'Pawmot',
    types: ['Electric', 'Fighting'],
    baseStats: { hp: 70, attack: 115, defense: 70, spAtk: 70, spDef: 60, speed: 105 },
    abilities: ['Volt Absorb', 'Natural Cure', 'Iron Fist'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/923.png',
    learnset: ['revival_blessing', 'double_shock', 'close_combat', 'mach_punch', 'fake_out', 'protect', 'wild_charge', 'supercell_slam', 'thunder_punch', 'ice_punch', 'fire_punch', 'nuzzle', 'volt_switch', 'thunderbolt', 'discharge', 'electroweb', 'brick_break', 'low_kick', 'seed_bomb', 'play_rough', 'crunch', 'encore', 'helping_hand', 'bulk_up', 'quick_guard', 'wish', 'substitute']
  },
  // 73. Absol / Mega Absol Z
  {
    id: 'absol',
    name: 'Absol',
    types: ['Dark'],
    baseStats: { hp: 65, attack: 130, defense: 60, spAtk: 75, spDef: 60, speed: 75 },
    abilities: ['Pressure', 'Super Luck', 'Justified'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/359.png',
    learnset: ['sucker_punch', 'night_slash', 'knock_off', 'shadow_claw', 'sacred_sword', 'psycho_cut', 'play_rough', 'swords_dance', 'protect', 'close_combat', 'x_scissor', 'stone_edge', 'rock_slide', 'iron_tail', 'zen_headbutt', 'dark_pulse', 'ice_beam', 'blizzard', 'flamethrower', 'fire_blast', 'thunderbolt', 'shadow_ball', 'calm_mind', 'will_o_wisp', 'thunder_wave', 'taunt', 'perish_song', 'wish', 'detect', 'feint', 'substitute'],
    megaForm: {
      megaName: 'Mega Absol Z',
      megaStoneId: 'absolite_z',
      megaTypes: ['Dark', 'Ghost'],
      megaBaseStats: { hp: 65, attack: 154, defense: 60, spAtk: 75, spDef: 60, speed: 151 },
      megaAbility: 'Sharpness',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/359.png'
    }
  },
  // 74. Politoed
  {
    id: 'politoed',
    name: 'Politoed',
    types: ['Water'],
    baseStats: { hp: 90, attack: 75, defense: 75, spAtk: 90, spDef: 100, speed: 70 },
    abilities: ['Drizzle', 'Water Absorb', 'Damp'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/186.png',
    learnset: ['muddy_water', 'weather_ball', 'icy_wind', 'ice_beam', 'helping_hand', 'perish_song', 'protect', 'scald', 'hydro_pump', 'surf', 'chilling_water', 'blizzard', 'earth_power', 'psychic_move', 'focus_blast', 'encore', 'hypnosis', 'haze', 'rest', 'belly_drum', 'waterfall', 'ice_punch', 'brick_break', 'rain_dance', 'substitute']
  },
  // 75. Excadrill / Mega Excadrill
  {
    id: 'excadrill',
    name: 'Excadrill',
    types: ['Ground', 'Steel'],
    baseStats: { hp: 110, attack: 135, defense: 60, spAtk: 50, spDef: 65, speed: 88 },
    abilities: ['Sand Rush', 'Mold Breaker', 'Sand Force'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/530.png',
    learnset: ['earthquake', 'iron_head', 'rock_slide', 'swords_dance', 'high_horsepower', 'protect', 'drill_run', 'stomping_tantrum', 'iron_defense', 'rapid_spin', 'stealth_rock', 'stone_edge', 'rock_blast', 'rock_tomb', 'x_scissor', 'poison_jab', 'shadow_claw', 'brick_break', 'smart_strike', 'bulldoze', 'sandstorm', 'metal_sound', 'substitute', 'facade'],
    megaForm: {
      megaName: 'Mega Excadrill',
      megaStoneId: 'excadrillite',
      megaBaseStats: { hp: 110, attack: 165, defense: 100, spAtk: 65, spDef: 65, speed: 103 },
      megaAbility: 'Piercing Drill',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/530.png'
    }
  },
  // 76. Volcarona
  {
    id: 'volcarona',
    name: 'Volcarona',
    types: ['Bug', 'Fire'],
    baseStats: { hp: 85, attack: 60, defense: 65, spAtk: 135, spDef: 105, speed: 100 },
    abilities: ['Flame Body', 'Swarm'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/637.png',
    learnset: ['heat_wave', 'quiver_dance', 'rage_powder', 'tailwind', 'protect', 'fiery_dance', 'flamethrower', 'fire_blast', 'overheat', 'mystical_fire', 'bug_buzz', 'giga_drain', 'struggle_bug', 'hurricane', 'air_slash', 'psychic_move', 'will_o_wisp', 'morning_sun', 'flame_charge', 'u_turn', 'light_screen', 'safeguard', 'substitute']
  },
  // 77. Maushold
  {
    id: 'maushold',
    name: 'Maushold',
    types: ['Normal'],
    baseStats: { hp: 74, attack: 75, defense: 70, spAtk: 65, spDef: 75, speed: 111 },
    abilities: ['Technician', 'Friend Guard', 'Cheek Pouch'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/925.png',
    learnset: ['population_bomb', 'super_fang', 'follow_me', 'taunt', 'protect', 'tidy_up', 'feint', 'helping_hand', 'encore', 'after_you', 'charm', 'baby_doll_eyes', 'u_turn', 'play_rough', 'crunch', 'low_kick', 'bullet_seed', 'thunder_wave', 'hyper_voice', 'chilling_water', 'substitute']
  },
  // 78. Ceruledge
  {
    id: 'ceruledge',
    name: 'Ceruledge',
    types: ['Fire', 'Ghost'],
    baseStats: { hp: 75, attack: 125, defense: 80, spAtk: 60, spDef: 100, speed: 85 },
    abilities: ['Flash Fire', 'Weak Armor'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/937.png',
    learnset: ['bitter_blade', 'poltergeist', 'shadow_sneak', 'swords_dance', 'bulk_up', 'protect', 'flare_blitz', 'close_combat', 'shadow_claw', 'psycho_cut', 'solar_blade', 'iron_head', 'poison_jab', 'x_scissor', 'brick_break', 'flame_charge', 'will_o_wisp', 'taunt', 'destiny_bond', 'clear_smog', 'lava_plume', 'shadow_ball', 'hex', 'substitute']
  },
  // 79. Tsareena
  {
    id: 'tsareena',
    name: 'Tsareena',
    types: ['Grass'],
    baseStats: { hp: 72, attack: 120, defense: 98, spAtk: 50, spDef: 98, speed: 72 },
    abilities: ['Queenly Majesty', 'Leaf Guard', 'Sweet Veil'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/763.png',
    learnset: ['power_whip', 'trop_kick', 'high_jump_kick', 'triple_axel', 'protect', 'leaf_blade', 'seed_bomb', 'bullet_seed', 'trailblaze', 'low_kick', 'u_turn', 'knock_off', 'play_rough', 'zen_headbutt', 'acrobatics', 'rapid_spin', 'taunt', 'helping_hand', 'synthesis', 'charm', 'grassy_terrain', 'substitute']
  },
  // 80. Talonflame
  {
    id: 'talonflame',
    name: 'Talonflame',
    types: ['Fire', 'Flying'],
    baseStats: { hp: 78, attack: 81, defense: 71, spAtk: 74, spDef: 69, speed: 126 },
    abilities: ['Gale Wings', 'Flame Body'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/663.png',
    learnset: ['brave_bird', 'flare_blitz', 'tailwind', 'will_o_wisp', 'u_turn', 'dual_wingbeat', 'taunt', 'protect', 'acrobatics', 'air_slash', 'hurricane', 'heat_wave', 'flamethrower', 'overheat', 'temper_flare', 'flame_charge', 'roost', 'defog', 'quick_guard', 'feint', 'feather_dance', 'swords_dance', 'bulk_up', 'sunny_day', 'substitute']
  },
  // 81. Amoonguss
  {
    id: 'amoonguss',
    name: 'Amoonguss',
    types: ['Grass', 'Poison'],
    baseStats: { hp: 114, attack: 85, defense: 70, spAtk: 85, spDef: 80, speed: 30 },
    abilities: ['Regenerator', 'Effect Spore'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/591.png',
    learnset: ['spore', 'rage_powder', 'sludge_bomb', 'giga_drain', 'protect', 'pollen_puff', 'clear_smog', 'foul_play', 'leaf_storm', 'energy_ball', 'synthesis', 'toxic', 'stun_spore', 'hex', 'stomping_tantrum', 'seed_bomb', 'grass_knot', 'sludge_wave', 'venoshock', 'substitute']
  },
  // 82. Clefable
  {
    id: 'clefable',
    name: 'Clefable',
    types: ['Fairy'],
    baseStats: { hp: 95, attack: 70, defense: 73, spAtk: 95, spDef: 90, speed: 60 },
    abilities: ['Magic Guard', 'Unaware'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/36.png',
    learnset: ['moonblast', 'dazzling_gleam', 'follow_me', 'helping_hand', 'calm_mind', 'wish', 'flamethrower', 'thunder_wave', 'protect', 'soft_boiled', 'moonlight', 'stealth_rock', 'encore', 'icy_wind', 'ice_beam', 'blizzard', 'thunderbolt', 'thunder', 'fire_blast', 'shadow_ball', 'psychic_move', 'psyshock', 'stored_power', 'cosmic_power', 'mystical_fire', 'alluring_voice', 'draining_kiss', 'life_dew', 'after_you', 'heal_pulse', 'knock_off', 'trick', 'substitute']
  },
  // 83. Chandelure / Mega Chandelure
  {
    id: 'chandelure',
    name: 'Chandelure',
    types: ['Ghost', 'Fire'],
    baseStats: { hp: 60, attack: 55, defense: 90, spAtk: 145, spDef: 90, speed: 80 },
    abilities: ['Flash Fire', 'Flame Body', 'Infiltrator'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/609.png',
    learnset: ['heat_wave', 'shadow_ball', 'overheat', 'flamethrower', 'trick_room', 'will_o_wisp', 'imprison', 'protect', 'fire_blast', 'mystical_fire', 'energy_ball', 'psychic_move', 'hex', 'clear_smog', 'acid_spray', 'dark_pulse', 'calm_mind', 'taunt', 'trick', 'haze', 'pain_split', 'memento', 'night_shade', 'burning_jealousy', 'sunny_day', 'substitute'],
    megaForm: {
      megaName: 'Mega Chandelure',
      megaStoneId: 'chandelurite',
      megaBaseStats: { hp: 60, attack: 75, defense: 110, spAtk: 175, spDef: 110, speed: 90 },
      megaAbility: 'Infiltrator',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/609.png'
    }
  },
  // 84. Hawlucha / Mega Hawlucha
  {
    id: 'hawlucha',
    name: 'Hawlucha',
    types: ['Fighting', 'Flying'],
    baseStats: { hp: 78, attack: 92, defense: 75, spAtk: 74, spDef: 63, speed: 118 },
    abilities: ['Unburden', 'Limber', 'Mold Breaker'],
    spriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/701.png',
    learnset: ['close_combat', 'brave_bird', 'dual_wingbeat', 'swords_dance', 'high_jump_kick', 'taunt', 'encore', 'protect', 'acrobatics', 'flying_press', 'detect', 'quick_guard', 'u_turn', 'throat_chop', 'iron_head', 'rock_slide', 'stone_edge', 'drain_punch', 'roost', 'coaching', 'feint', 'helping_hand', 'brick_break', 'x_scissor', 'poison_jab', 'defog', 'tailwind', 'bulk_up', 'substitute'],
    megaForm: {
      megaName: 'Mega Hawlucha',
      megaStoneId: 'hawluchanite',
      megaBaseStats: { hp: 78, attack: 137, defense: 100, spAtk: 74, spDef: 93, speed: 118 },
      megaAbility: 'No Guard',
      megaSpriteUrl: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/701.png'
    }
  }
];
