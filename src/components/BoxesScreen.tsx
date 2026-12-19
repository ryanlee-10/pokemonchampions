import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon, MegaForm, PlayerTeam, PokemonSpecies, PokemonType, StatBlock } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';
import { HELD_ITEMS } from '../data/items';
import { getTypeEffectiveness } from '../data/typeChart';
import { TYPE_COLORS } from '../data/typeColors';
import { getNatureMultiplier } from '../data/natures';
import { calculateAllStats } from '../engine/statCalc';
import { DRAWER_PANEL, GLIDE_EASE, INSTANT_TRANSITION, MODAL_BACKDROP, MODAL_PANEL, SNAP_SPRING } from '../motion/presets';
import { useAppStore } from '../app/store';
import '../styles/teambuilder.css';

import {
  Activity,
  ArrowDownUp,
  Plus,
  Trash2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Edit2,
  Gauge,
  Search,
  X,
  Download,
  Upload,
  Copy,
  Check,
  CheckCircle2,
  FileText,
  AlertTriangle,
  Dumbbell,
  Sparkles,
  Wind,
  XCircle
} from 'lucide-react';
import { ItemSelect } from './ItemSelect';
import { TypeBadge } from '../intro/TypeRing';
import { exportTeamToShowdown, parseShowdownText, validateRegMCTeam } from '../utils/showdownParser';

function createPokemonInstanceId(): string {
  return `pkmn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

function getItemDisplayName(itemId?: string): string {
  if (!itemId || itemId === 'none') return 'No item';
  const itemObj = HELD_ITEMS.find((i) => i.id === itemId);
  return itemObj?.name || itemId.replace(/_/g, ' ');
}

const ALL_POKEMON_TYPES: PokemonType[] = [
  'Normal', 'Fire', 'Water', 'Grass', 'Electric', 'Ice',
  'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug',
  'Rock', 'Ghost', 'Dragon', 'Steel', 'Dark', 'Fairy',
];

interface MetaSpeedBenchmark {
  id: string;
  name: string;
  speed: number;
  note: string;
  speciesId: string;
  megaStoneId?: string;
}

const META_SPEED_BENCHMARKS: MetaSpeedBenchmark[] = [
  { id: 'bench_mega_garchomp_z', name: 'Mega Garchomp Z', speed: 223, note: 'Max +Spe (Base 151)', speciesId: 'garchomp', megaStoneId: 'garchompite_z' },
  { id: 'bench_dragapult', name: 'Dragapult', speed: 213, note: 'Max +Spe (Base 142)', speciesId: 'dragapult' },
  { id: 'bench_mega_gengar', name: 'Mega Gengar', speed: 200, note: 'Max +Spe (Base 130)', speciesId: 'gengar', megaStoneId: 'gengarite' },
  { id: 'bench_sneasler', name: 'Sneasler', speed: 189, note: 'Max +Spe (Base 120)', speciesId: 'sneasler' },
  { id: 'bench_garchomp', name: 'Garchomp', speed: 169, note: 'Max +Spe (Base 102)', speciesId: 'garchomp' },
  { id: 'bench_charizard', name: 'Charizard / Mega Zard Y', speed: 167, note: 'Max +Spe (Base 100)', speciesId: 'charizard', megaStoneId: 'charizardite_y' },
  { id: 'bench_rillaboom', name: 'Rillaboom', speed: 150, note: 'Max +Spe (Base 85)', speciesId: 'rillaboom' },
  { id: 'bench_incineroar', name: 'Incineroar', speed: 123, note: 'Max +Spe (Base 60)', speciesId: 'incineroar' },
  { id: 'bench_torkoal', name: 'Torkoal (Min)', speed: 22, note: '0 IV / 0 SP -Spe (Base 20)', speciesId: 'torkoal' },
];

function getMatchingMegaForm(pkmn: CustomPokemon, spec: PokemonSpecies): MegaForm | null {
  if (!spec.megaForm || !pkmn.item || pkmn.item === 'none') return null;
  const forms = Array.isArray(spec.megaForm) ? spec.megaForm : [spec.megaForm];
  return forms.find((f) => f.megaStoneId === pkmn.item) ?? null;
}

function getBenchmarkSprite(benchmark: MetaSpeedBenchmark): string | undefined {
  const spec = POKEMON_ROSTER.find((s) => s.id === benchmark.speciesId);
  if (!spec) return undefined;
  if (benchmark.megaStoneId && spec.megaForm) {
    const forms = Array.isArray(spec.megaForm) ? spec.megaForm : [spec.megaForm];
    const matched = forms.find((f) => f.megaStoneId === benchmark.megaStoneId);
    if (matched?.megaSpriteUrl) return matched.megaSpriteUrl;
  }
  return spec.spriteUrl;
}

function evaluateDefensiveEffectiveness(
  attackingType: PokemonType,
  defenderTypes: PokemonType[],
  abilityName: string,
  itemId: string
): { multiplier: number; modifierNote?: string } {
  let multiplier = getTypeEffectiveness(attackingType, defenderTypes);
  let modifierNote: string | undefined;
  const ability = abilityName.trim().toLowerCase();

  if ((ability === 'levitate' || ability === 'earth eater') && attackingType === 'Ground') {
    multiplier = 0;
    modifierNote = abilityName.trim();
  } else if ((ability === 'flash fire' || ability === 'well-baked body') && attackingType === 'Fire') {
    multiplier = 0;
    modifierNote = abilityName.trim();
  } else if ((ability === 'water absorb' || ability === 'storm drain') && attackingType === 'Water') {
    multiplier = 0;
    modifierNote = abilityName.trim();
  } else if (ability === 'dry skin') {
    if (attackingType === 'Water') {
      multiplier = 0;
      modifierNote = 'Dry Skin';
    } else if (attackingType === 'Fire' && multiplier > 0) {
      multiplier *= 1.25;
      modifierNote = 'Dry Skin';
    }
  } else if (
    (ability === 'volt absorb' || ability === 'lightning rod' || ability === 'motor drive') &&
    attackingType === 'Electric'
  ) {
    multiplier = 0;
    modifierNote = abilityName.trim();
  } else if (ability === 'sap sipper' && attackingType === 'Grass') {
    multiplier = 0;
    modifierNote = 'Sap Sipper';
  } else if (ability === 'thick fat' && (attackingType === 'Fire' || attackingType === 'Ice') && multiplier > 0) {
    multiplier *= 0.5;
    modifierNote = 'Thick Fat';
  } else if (ability === 'heatproof' && attackingType === 'Fire' && multiplier > 0) {
    multiplier *= 0.5;
    modifierNote = 'Heatproof';
  } else if (ability === 'wonder guard' && multiplier < 2) {
    multiplier = 0;
    modifierNote = 'Wonder Guard';
  } else if (ability === 'purifying salt' && attackingType === 'Ghost' && multiplier > 0) {
    multiplier *= 0.5;
    modifierNote = 'Purifying Salt';
  }

  if (itemId === 'air_balloon' && attackingType === 'Ground' && multiplier > 0) {
    multiplier = 0;
    modifierNote = 'Air Balloon';
  }

  return { multiplier, modifierNote };
}

function formatMultiplier(multiplier: number): string {
  if (multiplier === 0) return '0×';
  if (multiplier === 0.25) return '0.25×';
  if (multiplier === 0.5) return '0.5×';
  if (multiplier === 1) return '1×';
  if (multiplier === 2) return '2×';
  if (multiplier === 4) return '4×';
  return `${Number(multiplier.toFixed(2))}×`;
}

interface MemberTypeMatchup {
  id: string;
  name: string;
  spriteUrl: string;
  multiplier: number;
  modifierNote?: string;
}

interface TypeSynergyRow {
  type: PokemonType;
  weak: MemberTypeMatchup[];
  resist: MemberTypeMatchup[];
  immune: MemberTypeMatchup[];
  neutral: MemberTypeMatchup[];
  weakCount: number;
  quadWeakCount: number;
  resistImmuneCount: number;
  risk: 'critical' | 'covered' | 'neutral';
  riskLabel: string;
  isUnresistedCritical: boolean;
}

interface SpeedLadderEntry {
  id: string;
  name: string;
  subtitle: string;
  spriteUrl?: string;
  effectiveSpeed: number;
  baseSpeed: number;
  isSquad: boolean;
  isMega?: boolean;
  megaBadge?: string;
  hasChoiceScarf?: boolean;
  tailwindApplied?: boolean;
}


interface BoxesScreenProps {
  activeTeam: CustomPokemon[];
  pcBox: CustomPokemon[];
  teams?: PlayerTeam[];
  onUpdateTeam: (team: CustomPokemon[]) => void;
  onUpdatePcBox: (box: CustomPokemon[]) => void;
  onUpdateTeams?: (teams: PlayerTeam[]) => void;
  onBackToMenu: () => void;
  onTrainPokemon?: (pokemonId: string) => void;
}

const ROSTER_FILTERS = ['ALL', 'MEGA', 'Dragon', 'Fairy', 'Steel', 'Fire', 'Water', 'Electric', 'Grass', 'Fighting', 'Ghost', 'Psychic', 'Dark', 'Ground', 'Flying', 'Ice'];

export const BoxesScreen: React.FC<BoxesScreenProps> = ({
  activeTeam,
  pcBox,
  teams: initialTeams,
  onUpdateTeam,
  onUpdatePcBox,
  onUpdateTeams,
  onTrainPokemon,
}) => {
  const [battleTeams, setBattleTeams] = useState<PlayerTeam[]>(() => {
    if (initialTeams && initialTeams.length > 0) return initialTeams;
    return [{ playerId: 'player', name: 'Team 1 (Active)', pokemon: activeTeam }];
  });

  const [activeTeamIdx, setActiveTeamIdx] = useState<number>(0);
  const [selectedSlot, setSelectedSlot] = useState<{ id?: string, index?: number, location: 'TEAM' | 'BOX' } | null>(null);
  
  // Drag and drop state
  const [draggedSlot, setDraggedSlot] = useState<{ id?: string, index?: number, location: 'TEAM' | 'BOX' } | null>(null);

  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showShowdownModal, setShowShowdownModal] = useState<boolean>(false);
  const [showdownTab, setShowdownTab] = useState<'import' | 'export'>('import');
  const [showdownPasteInput, setShowdownPasteInput] = useState<string>('');
  const [importStatus, setImportStatus] = useState<{
    successCount?: number;
    warnings?: string[];
    skipped?: string[];
    error?: string;
  } | null>(null);
  const [copiedExport, setCopiedExport] = useState<boolean>(false);
  const [quickCopied, setQuickCopied] = useState<boolean>(false);

  const [rosterSearchQuery, setRosterSearchQuery] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<string>('ALL');
  const [boxSearchQuery, setBoxSearchQuery] = useState<string>('');
  const [boxTypeFilter, setBoxTypeFilter] = useState<'ALL' | 'MEGA' | PokemonType>('ALL');
  const [editingTeamNameIdx, setEditingTeamNameIdx] = useState<number | null>(null);
  const [newTeamNameInput, setNewTeamNameInput] = useState<string>('');
  const [showAnalyzerDrawer, setShowAnalyzerDrawer] = useState<boolean>(false);
  const [analyzerTab, setAnalyzerTab] = useState<'synergy' | 'speed' | 'legality'>('synergy');
  const [hoveredType, setHoveredType] = useState<PokemonType | null>(null);
  const [pinnedType, setPinnedType] = useState<PokemonType | null>(null);
  const [useMegaTyping, setUseMegaTyping] = useState<boolean>(false);
  const [tailwindActive, setTailwindActive] = useState<boolean>(false);
  const [trickRoomActive, setTrickRoomActive] = useState<boolean>(false);

  const prefersReducedMotion = useReducedMotion();
  const settingReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const reducedMotion = Boolean(prefersReducedMotion || settingReducedMotion);

  useEffect(() => {
    if (!showAddModal && !showShowdownModal && !showAnalyzerDrawer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowAddModal(false);
        setShowShowdownModal(false);
        setShowAnalyzerDrawer(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAddModal, showShowdownModal, showAnalyzerDrawer]);

  const currentTeam = battleTeams[activeTeamIdx] || battleTeams[0];
  const currentTeamPokemon = useMemo(
    () => (currentTeam ? currentTeam.pokemon : []),
    [currentTeam]
  );

  // Reg M-C Legality validation & detailed checklist breakdown for active team
  const regValidation = validateRegMCTeam(currentTeamPokemon);
  let megaCapableCount = 0;
  const speciesCounts = new Map<string, number>();
  const itemCounts = new Map<string, number>();
  const spViolations: string[] = [];
  const lockedItemViolations: string[] = [];
  const statKeys: (keyof StatBlock)[] = ['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'];

  currentTeamPokemon.forEach((p) => {
    const spec = POKEMON_ROSTER.find((s) => s.id === p.speciesId);
    const label = p.nickname?.trim() || spec?.name || p.speciesId;
    speciesCounts.set(p.speciesId, (speciesCounts.get(p.speciesId) || 0) + 1);

    if (p.item && p.item !== 'none') {
      itemCounts.set(p.item, (itemCounts.get(p.item) || 0) + 1);
      const itemObj = HELD_ITEMS.find((i) => i.id === p.item);
      if (itemObj?.lockedInRegMC) {
        lockedItemViolations.push(
          `${label}: ${itemObj.name} (${itemObj.lockReason || 'Locked out in Reg M-C'})`
        );
      }
      const matchesSpeciesMega = spec?.megaForm
        ? (Array.isArray(spec.megaForm) ? spec.megaForm : [spec.megaForm]).some(
            (f) => f.megaStoneId === p.item
          )
        : false;
      if (itemObj?.isMegaStone || matchesSpeciesMega) megaCapableCount++;
    }

    const evs = p.evs || { hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 };
    let totalSp = 0;
    let statOutOfRange = false;
    for (const k of statKeys) {
      const val = evs[k] ?? 0;
      if (!Number.isFinite(val) || val < 0 || val > 32) statOutOfRange = true;
      totalSp += Number.isFinite(val) ? val : 0;
    }
    if (statOutOfRange) {
      spViolations.push(`${label} (stat > 32 SP)`);
    } else if (totalSp > 66) {
      spViolations.push(`${label} (${totalSp}/66 SP)`);
    }
  });

  // Capture any locked-item or extra Reg M-C errors emitted directly by validateRegMCTeam
  const lockedItemValidatorErrors = regValidation.errors.filter(
    (err) =>
      !/^(Team Size|Species Clause|Item Clause|SP Cap):/i.test(err) ||
      /locked|banned|not allowed|disallowed|assault vest|choice band|choice specs/i.test(err)
  );
  const lockedItemDetails =
    lockedItemValidatorErrors.length > 0 ? lockedItemValidatorErrors : lockedItemViolations;

  const duplicateSpeciesNames: string[] = [];
  for (const [speciesId, count] of speciesCounts.entries()) {
    if (count > 1) {
      const specName = POKEMON_ROSTER.find((s) => s.id === speciesId)?.name || speciesId;
      duplicateSpeciesNames.push(`${specName} (${count}×)`);
    }
  }

  const duplicateItemNames: string[] = [];
  for (const [itemId, count] of itemCounts.entries()) {
    if (count > 1) {
      const itemName = HELD_ITEMS.find((i) => i.id === itemId)?.name || itemId;
      duplicateItemNames.push(`${itemName} (${count}×)`);
    }
  }

  const teamLen = currentTeamPokemon.length;
  const legalityChecklist: Array<{
    id: string;
    label: string;
    status: 'pass' | 'warn' | 'fail';
    detail: string;
    detailLines?: string[];
  }> = [
    {
      id: 'team-size',
      label: 'Team Size',
      status: teamLen >= 4 && teamLen <= 6 ? 'pass' : teamLen === 3 ? 'warn' : 'fail',
      detail:
        teamLen > 6
          ? `${teamLen}/6 Pokémon — maximum 6 allowed`
          : teamLen >= 4
            ? `${teamLen}/6 Pokémon — Legal for Singles & Doubles`
            : teamLen === 3
              ? '3/6 Pokémon — Singles only (Doubles needs 4–6)'
              : `${teamLen}/6 Pokémon — Need 3+ (Singles) or 4+ (Doubles)`,
    },
    {
      id: 'species-clause',
      label: 'Species Clause',
      status: duplicateSpeciesNames.length === 0 ? 'pass' : 'fail',
      detail:
        duplicateSpeciesNames.length === 0
          ? teamLen > 0
            ? `All ${teamLen} species unique`
            : 'No duplicate species'
          : `Duplicate: ${duplicateSpeciesNames.join(', ')}`,
    },
    {
      id: 'item-clause',
      label: 'Item Clause',
      status: duplicateItemNames.length === 0 ? 'pass' : 'fail',
      detail:
        duplicateItemNames.length === 0
          ? 'No duplicate held items'
          : `Duplicate: ${duplicateItemNames.join(', ')}`,
    },
    {
      id: 'reg-mc-item-lockout',
      label: 'Reg M-C Allowed Items',
      status: lockedItemDetails.length === 0 ? 'pass' : 'fail',
      detail:
        lockedItemDetails.length === 0
          ? 'No locked-out items equipped'
          : lockedItemDetails[0],
      detailLines: lockedItemDetails.length > 0 ? lockedItemDetails : undefined,
    },
    {
      id: 'sp-cap',
      label: '66-SP Cap',
      status: spViolations.length === 0 ? 'pass' : 'fail',
      detail:
        spViolations.length === 0
          ? 'All members within 0–32/stat & ≤66 SP'
          : spViolations.join('; '),
    },
    {
      id: 'mega-stones',
      label: 'Mega Stone Count',
      status: megaCapableCount > 1 ? 'warn' : 'pass',
      detail:
        megaCapableCount === 0
          ? '0 equipped (optional)'
          : megaCapableCount === 1
            ? '1 Mega Stone ready'
            : `${megaCapableCount} equipped — 1 Mega Evolution per battle`,
    },
  ];

  // Track C: 18-Type Defensive Synergy Heatmap analysis
  const synergyAnalysis = useMemo(() => {
    const squadEvaluators = currentTeamPokemon
      .map((pkmn) => {
        const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
        if (!spec) return null;
        const matchedMega = getMatchingMegaForm(pkmn, spec);
        const activeTypes = useMegaTyping && matchedMega?.megaTypes ? matchedMega.megaTypes : spec.types;
        const activeAbility =
          useMegaTyping && matchedMega ? matchedMega.megaAbility : pkmn.ability || spec.abilities[0] || '';
        const activeSprite =
          useMegaTyping && matchedMega?.megaSpriteUrl ? matchedMega.megaSpriteUrl : spec.spriteUrl;
        const activeName =
          useMegaTyping && matchedMega
            ? matchedMega.megaName
            : pkmn.nickname?.trim() || spec.name;
        return {
          id: pkmn.id,
          name: activeName,
          spriteUrl: activeSprite,
          types: activeTypes,
          ability: activeAbility,
          item: pkmn.item || 'none',
          hasMega: Boolean(matchedMega),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const hasMegaCapableInSquad = squadEvaluators.some((entry) => entry.hasMega);

    const rows: TypeSynergyRow[] = ALL_POKEMON_TYPES.map((attackingType) => {
      const weak: MemberTypeMatchup[] = [];
      const resist: MemberTypeMatchup[] = [];
      const immune: MemberTypeMatchup[] = [];
      const neutral: MemberTypeMatchup[] = [];
      let quadWeakCount = 0;

      for (const mon of squadEvaluators) {
        const { multiplier, modifierNote } = evaluateDefensiveEffectiveness(
          attackingType,
          mon.types,
          mon.ability,
          mon.item
        );
        const item: MemberTypeMatchup = {
          id: mon.id,
          name: mon.name,
          spriteUrl: mon.spriteUrl,
          multiplier,
          modifierNote,
        };
        if (multiplier === 0) {
          immune.push(item);
        } else if (multiplier < 1) {
          resist.push(item);
        } else if (multiplier > 1) {
          weak.push(item);
          if (multiplier >= 4) quadWeakCount++;
        } else {
          neutral.push(item);
        }
      }

      const weakCount = weak.length;
      const resistImmuneCount = resist.length + immune.length;
      const isUnresistedCritical = weakCount >= 3 && resistImmuneCount === 0;

      let risk: 'critical' | 'covered' | 'neutral' = 'neutral';
      let riskLabel = squadEvaluators.length === 0 ? 'Empty' : 'Balanced';
      if (weakCount >= 3) {
        risk = 'critical';
        riskLabel = isUnresistedCritical ? 'Exposed' : '3+ Weak';
      } else if (
        squadEvaluators.length > 0 &&
        ((resistImmuneCount >= 2 && weakCount <= 1) || (resistImmuneCount >= 1 && weakCount === 0))
      ) {
        risk = 'covered';
        riskLabel = 'Covered';
      }

      return {
        type: attackingType,
        weak,
        resist,
        immune,
        neutral,
        weakCount,
        quadWeakCount,
        resistImmuneCount,
        risk,
        riskLabel,
        isUnresistedCritical,
      };
    });

    const criticalTypes = rows.filter((r) => r.risk === 'critical');
    const coveredCount = rows.filter((r) => r.risk === 'covered').length;
    const unresistedAlertCount = rows.filter((r) => r.isUnresistedCritical).length;
    const defaultInspectRow =
      rows.reduce<TypeSynergyRow | null>((best, curr) => {
        if (!best) return curr;
        if (curr.weakCount !== best.weakCount) return curr.weakCount > best.weakCount ? curr : best;
        if (curr.resistImmuneCount !== best.resistImmuneCount) {
          return curr.resistImmuneCount < best.resistImmuneCount ? curr : best;
        }
        return best;
      }, null) ?? rows[0];

    return {
      rows,
      criticalTypes,
      coveredCount,
      unresistedAlertCount,
      hasMegaCapableInSquad,
      defaultInspectType: defaultInspectRow.type,
    };
  }, [currentTeamPokemon, useMegaTyping]);

  // Track C: Lv. 50 Speed-Tier Ladder computation
  const speedLadder = useMemo(() => {
    const squadEntries: SpeedLadderEntry[] = [];
    for (const pkmn of currentTeamPokemon) {
      const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
      if (!spec) continue;

      const lv50Pkmn: CustomPokemon = { ...pkmn, level: 50 };
      const baseStats = calculateAllStats(lv50Pkmn, spec);
      const matchedMega = getMatchingMegaForm(pkmn, spec);

      let preBoostSpeed = baseStats.speed;
      let megaBadge: string | undefined;
      let spriteUrl = spec.spriteUrl;
      let displayName = pkmn.nickname?.trim() || spec.name;

      if (matchedMega) {
        const megaStats = calculateAllStats(lv50Pkmn, {
          ...spec,
          baseStats: matchedMega.megaBaseStats,
        });
        preBoostSpeed = megaStats.speed;
        megaBadge =
          megaStats.speed !== baseStats.speed
            ? `Mega ${baseStats.speed}→${megaStats.speed}`
            : `Mega ${megaStats.speed}`;
        if (matchedMega.megaSpriteUrl) spriteUrl = matchedMega.megaSpriteUrl;
        displayName = matchedMega.megaName;
      }

      const hasChoiceScarf = pkmn.item === 'choice_scarf';
      const scarfSpeed = hasChoiceScarf ? Math.floor(preBoostSpeed * 1.5) : preBoostSpeed;
      const effectiveSpeed = tailwindActive ? scarfSpeed * 2 : scarfSpeed;

      const speedSp = pkmn.evs?.speed ?? 0;
      const natureName = pkmn.nature || 'Hardy';
      const natureMult = getNatureMultiplier(natureName, 'speed');
      const natureTag = natureMult > 1 ? '+Spe' : natureMult < 1 ? '-Spe' : 'Neutral';

      squadEntries.push({
        id: `squad_${pkmn.id}`,
        name: displayName,
        subtitle: `${speedSp} Spe SP · ${natureName} (${natureTag})`,
        spriteUrl,
        effectiveSpeed,
        baseSpeed: baseStats.speed,
        isSquad: true,
        isMega: Boolean(matchedMega),
        megaBadge,
        hasChoiceScarf,
        tailwindApplied: tailwindActive,
      });
    }

    const benchmarkEntries: SpeedLadderEntry[] = META_SPEED_BENCHMARKS.map((bench) => ({
      id: bench.id,
      name: bench.name,
      subtitle: bench.note,
      spriteUrl: getBenchmarkSprite(bench),
      effectiveSpeed: bench.speed,
      baseSpeed: bench.speed,
      isSquad: false,
    }));

    const combined = [...squadEntries, ...benchmarkEntries].sort((a, b) => {
      const diff = trickRoomActive
        ? a.effectiveSpeed - b.effectiveSpeed
        : b.effectiveSpeed - a.effectiveSpeed;
      if (diff !== 0) return diff;
      if (a.isSquad !== b.isSquad) return a.isSquad ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const maxSpeed = Math.max(240, ...combined.map((e) => e.effectiveSpeed));
    const fastestSquad =
      squadEntries.length > 0
        ? Math.max(...squadEntries.map((e) => e.effectiveSpeed))
        : null;
    const slowestSquad =
      squadEntries.length > 0
        ? Math.min(...squadEntries.map((e) => e.effectiveSpeed))
        : null;

    return {
      entries: combined,
      squadCount: squadEntries.length,
      maxSpeed,
      fastestSquad,
      slowestSquad,
    };
  }, [currentTeamPokemon, tailwindActive, trickRoomActive]);

  const handleQuickExportPokepaste = async () => {
    const text = exportTeamToShowdown(currentTeamPokemon);
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setQuickCopied(true);
        window.setTimeout(() => setQuickCopied(false), 2200);
        return;
      }
    } catch {
      // Fall back to opening the export modal with textarea
    }
    setShowdownTab('export');
    setCopiedExport(false);
    setShowShowdownModal(true);
  };

  // Sync state upward
  const syncTeamState = (newTeamPkmn: CustomPokemon[], newTeamsState?: PlayerTeam[]) => {
    onUpdateTeam(newTeamPkmn);
    const updatedTeams = newTeamsState || battleTeams.map((t, idx) => (idx === activeTeamIdx ? { ...t, pokemon: newTeamPkmn } : t));
    setBattleTeams(updatedTeams);
    if (onUpdateTeams) onUpdateTeams(updatedTeams);
  };

  const handleCreateNewTeam = () => {
    const newTeam: PlayerTeam = {
      playerId: 'player',
      name: `Team ${battleTeams.length + 1}`,
      pokemon: []
    };
    const nextTeams = [...battleTeams, newTeam];
    setBattleTeams(nextTeams);
    setActiveTeamIdx(nextTeams.length - 1);
    syncTeamState([], nextTeams);
  };

  const handleSelectTeam = (idx: number) => {
    setActiveTeamIdx(idx);
    setSelectedSlot(null);
    onUpdateTeam(battleTeams[idx]?.pokemon || []);
  };

  const handleDeleteTeam = (idx: number) => {
    if (battleTeams.length <= 1) return;
    const teamToDelete = battleTeams[idx];
    if (teamToDelete.pokemon.length > 0) {
      onUpdatePcBox([...pcBox, ...teamToDelete.pokemon]);
    }
    const nextTeams = battleTeams.filter((_, i) => i !== idx);
    const nextActiveIdx = Math.max(0, activeTeamIdx >= nextTeams.length ? nextTeams.length - 1 : activeTeamIdx);
    setBattleTeams(nextTeams);
    setActiveTeamIdx(nextActiveIdx);
    syncTeamState(nextTeams[nextActiveIdx].pokemon, nextTeams);
  };

  const handleRenameTeam = (idx: number) => {
    if (!newTeamNameInput.trim()) return;
    const nextTeams = battleTeams.map((t, i) => (i === idx ? { ...t, name: newTeamNameInput.trim() } : t));
    setBattleTeams(nextTeams);
    if (onUpdateTeams) onUpdateTeams(nextTeams);
    setEditingTeamNameIdx(null);
  };

  const performSwap = (source: { id?: string, index?: number, location: 'TEAM' | 'BOX' }, target: { id?: string, index?: number, location: 'TEAM' | 'BOX' }) => {
    if (source.location === target.location && source.index === target.index && source.id === target.id) {
      return;
    }

    if (source.location === 'TEAM' && target.location === 'TEAM') {
      if (source.index !== undefined && target.index !== undefined) {
        const nextTeam = [...currentTeamPokemon];
        const temp = nextTeam[source.index];
        nextTeam[source.index] = nextTeam[target.index];
        nextTeam[target.index] = temp;
        syncTeamState(nextTeam.filter(Boolean));
      }
      return;
    }

    if (source.location === 'BOX' && target.location === 'BOX') {
      return;
    }

    const teamIndex = target.location === 'TEAM' ? target.index : source.index;
    const boxId = target.location === 'BOX' ? target.id : source.id;
    
    if (teamIndex === undefined) return;

    const newTeam = [...currentTeamPokemon];
    let newBox = [...pcBox];

    const teamMon = currentTeamPokemon[teamIndex];
    const boxMonIdx = pcBox.findIndex(p => p.id === boxId);
    const boxMon = boxMonIdx >= 0 ? pcBox[boxMonIdx] : null;

    if (boxMon) {
      newTeam[teamIndex] = boxMon;
      newBox.splice(boxMonIdx, 1);
      if (teamMon) newBox.push(teamMon);
    } else if (teamMon && !boxMon) {
      newTeam.splice(teamIndex, 1);
      newBox.push(teamMon);
    }

    syncTeamState(newTeam.filter(Boolean));
    onUpdatePcBox(newBox);
  };

  const handleSlotClick = (location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    if (!selectedSlot) {
      setSelectedSlot({ location, index, id: pkmnId });
      return;
    }

    if (selectedSlot.location === location && selectedSlot.index === index && selectedSlot.id === pkmnId) {
      setSelectedSlot(null);
      return;
    }

    performSwap(selectedSlot, { location, index, id: pkmnId });
    setSelectedSlot(null);
  };

  // Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    setDraggedSlot({ location, index, id: pkmnId });
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); // Necessary to allow dropping
  };

  const handleDrop = (e: React.DragEvent, location: 'TEAM' | 'BOX', index?: number, pkmnId?: string) => {
    e.preventDefault();
    if (!draggedSlot) return;
    performSwap(draggedSlot, { location, index, id: pkmnId });
    setDraggedSlot(null);
  };

  const handleDragEnd = () => {
    setDraggedSlot(null);
  };

  const handleItemChange = (pkmnId: string, location: 'TEAM' | 'BOX', itemId: string) => {
    if (location === 'TEAM') {
      const nextTeam = currentTeamPokemon.map((p) => (p.id === pkmnId ? { ...p, item: itemId } : p));
      syncTeamState(nextTeam);
    } else {
      const nextBox = pcBox.map((p) => (p.id === pkmnId ? { ...p, item: itemId } : p));
      onUpdatePcBox(nextBox);
    }
  };

  const handleDeleteFromBox = (pkmnId: string) => {
    onUpdatePcBox(pcBox.filter((p) => p.id !== pkmnId));
    if (selectedSlot?.id === pkmnId) setSelectedSlot(null);
  };

  const handleAddFromRoster = (speciesId: string) => {
    const spec = POKEMON_ROSTER.find((s) => s.id === speciesId);
    if (!spec) return;

    const newPkmn: CustomPokemon = {
      id: createPokemonInstanceId(),
      speciesId: spec.id,
      nickname: spec.name,
      level: 50,
      item: spec.megaForm ? (Array.isArray(spec.megaForm) ? spec.megaForm[0].megaStoneId : spec.megaForm.megaStoneId) : 'none',
      ability: spec.abilities[0] || 'Overgrow',
      nature: 'Adamant',
      evs: { hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 },
      moves: Array.from(new Set(spec.learnset)).slice(0, 4)
    };

    onUpdatePcBox([...pcBox, newPkmn]);
    setShowAddModal(false);
  };

  const selectedObject = selectedSlot?.id 
    ? (selectedSlot.location === 'TEAM' 
        ? currentTeamPokemon.find(p => p.id === selectedSlot.id) 
        : pcBox.find(p => p.id === selectedSlot.id))
    : null;
    
  const selectedSpecies = selectedObject ? POKEMON_ROSTER.find(s => s.id === selectedObject.speciesId) : null;

  const filteredPcBox = pcBox.filter(pkmn => {
    const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
    if (boxTypeFilter === 'MEGA' && !spec?.megaForm) return false;
    if (boxTypeFilter !== 'ALL' && boxTypeFilter !== 'MEGA' && !(spec?.types || []).includes(boxTypeFilter)) {
      return false;
    }
    if (!boxSearchQuery.trim()) return true;
    const q = boxSearchQuery.toLowerCase();
    return (
      (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
      (spec && spec.name.toLowerCase().includes(q)) ||
      (spec && spec.types.some(t => t.toLowerCase().includes(q)))
    );
  });

  return (
    <div className="boxes-scene">
      <div className="boxes-header">
        <h2 className="boxes-title">Boxes</h2>
        <div className="boxes-header-actions">
          <button
            type="button"
            className={`boxes-hdr-btn ${quickCopied ? 'is-copied' : ''}`}
            onClick={handleQuickExportPokepaste}
            disabled={currentTeamPokemon.length === 0}
            title="Copy active team as Showdown Pokepaste"
          >
            {quickCopied ? <Check size={14} /> : <Copy size={14} />}
            {quickCopied ? 'Copied' : 'Export Pokepaste'}
          </button>
          <button
            type="button"
            className="boxes-hdr-btn"
            onClick={() => {
              setShowdownTab('import');
              setImportStatus(null);
              setCopiedExport(false);
              setShowShowdownModal(true);
            }}
          >
            <FileText size={14} /> Import / Export
          </button>
          <button
            type="button"
            className="boxes-hdr-btn primary"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={15} /> Add Pokémon
          </button>
        </div>
      </div>

      <div className="boxes-workspace">
        {/* TEAM PANE */}
        <div className="team-pane">
          <div className="team-tabs">
            {battleTeams.map((team, idx) => {
              const isActive = idx === activeTeamIdx;
              const isEditing = editingTeamNameIdx === idx;
              return (
                <div key={idx} className={`team-tab ${isActive ? 'active' : ''}`} onClick={() => handleSelectTeam(idx)}>
                  {isEditing ? (
                    <div className="team-tab-edit-row" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={newTeamNameInput}
                        onChange={(e) => setNewTeamNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameTeam(idx);
                          if (e.key === 'Escape') setEditingTeamNameIdx(null);
                        }}
                        className="team-tab-edit-input"
                        autoFocus
                      />
                      <button type="button" className="team-tab-save" onClick={() => handleRenameTeam(idx)}>
                        Save
                      </button>
                    </div>
                  ) : (
                    <>
                      <Shield size={13} />
                      <span className="team-tab-name">{team.name}</span>
                      <span className="team-tab-actions">
                        <button
                          type="button"
                          className="team-tab-icon-btn"
                          title="Rename Team"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTeamNameIdx(idx);
                            setNewTeamNameInput(team.name);
                          }}
                        >
                          <Edit2 size={12} />
                        </button>
                        {battleTeams.length > 1 && (
                          <button
                            type="button"
                            className="team-tab-icon-btn danger"
                            title="Delete Team"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTeam(idx);
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
            <button type="button" className="team-new-btn" onClick={handleCreateNewTeam}>
              <Plus size={13} /> New Team
            </button>
          </div>

          {/* Quiet single-line status strip */}
          <div className="squad-status-bar">
            <div className="squad-status-top">
              <div className="squad-status-summary">
                <span className="squad-count-label tnum">Party · {currentTeamPokemon.length}/6</span>
                <span className="squad-dot-sep" aria-hidden>·</span>
                <button
                  type="button"
                  onClick={() => {
                    setAnalyzerTab('legality');
                    setShowAnalyzerDrawer(true);
                  }}
                  aria-expanded={showAnalyzerDrawer && analyzerTab === 'legality'}
                  aria-haspopup="dialog"
                  title="Inspect Regulation M-C Legality Checklist"
                  className={`legality-link-btn ${
                    regValidation.valid
                      ? regValidation.warnings.length > 0
                        ? 'warn'
                        : 'pass'
                      : 'fail'
                  }`}
                >
                  {regValidation.valid
                    ? regValidation.warnings.length > 0
                      ? `Legal (${regValidation.warnings.length} note${regValidation.warnings.length > 1 ? 's' : ''})`
                      : 'Legal'
                    : `${regValidation.errors.length} issue${regValidation.errors.length > 1 ? 's' : ''}`}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setAnalyzerTab('synergy');
                  setShowAnalyzerDrawer(true);
                }}
                aria-expanded={showAnalyzerDrawer}
                aria-haspopup="dialog"
                title="Open Defensive Synergy, Speed Tiers & Legality Drawer"
                className={`analyzer-link-btn ${showAnalyzerDrawer ? 'is-open' : ''}`}
              >
                <span>Synergy</span>
                {synergyAnalysis.criticalTypes.length > 0 && (
                  <span className="analyzer-risk-dot tnum">
                    {synergyAnalysis.criticalTypes.length}
                  </span>
                )}
              </button>
            </div>

            {regValidation.errors.length > 0 && (
              <button
                type="button"
                className="legality-alert-strip"
                title={regValidation.errors.join('\n')}
                onClick={() => {
                  setAnalyzerTab('legality');
                  setShowAnalyzerDrawer(true);
                }}
              >
                <span className="legality-alert-text">
                  <AlertTriangle size={12} />
                  <span>{regValidation.errors[0]}</span>
                </span>
                {regValidation.errors.length > 1 && (
                  <span className="legality-alert-more tnum">+{regValidation.errors.length - 1} more</span>
                )}
              </button>
            )}
          </div>

          <div className="team-slots-container">
            {[0, 1, 2, 3, 4, 5].map(slotIdx => {
              const pkmn = currentTeamPokemon[slotIdx];
              const spec = pkmn ? POKEMON_ROSTER.find(s => s.id === pkmn.speciesId) : null;
              const isSelected = selectedSlot?.location === 'TEAM' && selectedSlot.index === slotIdx;
              const isDragging = draggedSlot?.location === 'TEAM' && draggedSlot.index === slotIdx;
              const itemName = pkmn ? getItemDisplayName(pkmn.item) : 'No item';
              const hasItem = Boolean(pkmn?.item && pkmn.item !== 'none');
              const slotMotionTransition = reducedMotion
                ? INSTANT_TRANSITION
                : {
                    layout: SNAP_SPRING,
                    opacity: { duration: 0.18 },
                    y: { duration: 0.2, ease: GLIDE_EASE },
                    scale: { duration: 0.2, ease: GLIDE_EASE },
                  };

              if (pkmn && spec) {
                return (
                  <motion.div
                    key={pkmn.id}
                    layout={reducedMotion ? false : 'position'}
                    initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={slotMotionTransition}
                  >
                    <div
                      className={`team-slot ${isSelected ? 'selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
                      onClick={() => handleSlotClick('TEAM', slotIdx, pkmn.id)}
                      draggable
                      onDragStart={(e) => handleDragStart(e, 'TEAM', slotIdx, pkmn.id)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, 'TEAM', slotIdx, pkmn.id)}
                      onDragEnd={handleDragEnd}
                    >
                      <img src={spec.spriteUrl} alt={spec.name} className="slot-sprite" draggable={false} />
                      <div className="slot-info">
                        <div className="slot-name">{pkmn.nickname || spec.name}</div>
                        <div className={`slot-meta-sub ${!hasItem ? 'is-empty-item' : ''}`}>
                          {itemName} · {pkmn.ability}
                        </div>
                      </div>
                      <div className="slot-types">
                        {spec.types.slice(0, 2).map((t) => (
                          <TypeBadge key={t} type={t} size={16} />
                        ))}
                      </div>
                    </div>
                  </motion.div>
                );
              } else {
                return (
                  <motion.div
                    key={`empty_${slotIdx}`}
                    layout={reducedMotion ? false : 'position'}
                    initial={reducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={slotMotionTransition}
                  >
                    <div
                      className={`team-slot empty ${isSelected ? 'selected' : ''}`}
                      onClick={() => handleSlotClick('TEAM', slotIdx)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, 'TEAM', slotIdx)}
                    >
                      <span>Empty slot {slotIdx + 1}</span>
                    </div>
                  </motion.div>
                );
              }
            })}
          </div>
        </div>

        {/* BOX PANE */}
        <div className="box-pane">
          <div className="box-storage-card">
            <div className="box-header">
              <div>
                <h3>
                  PC Storage <span className="box-count-muted tnum">({filteredPcBox.length})</span>
                </h3>
                <p>Click two Pokémon or drag to swap.</p>
              </div>
              <div className="box-filter-controls">
                <div className="box-search-wrap">
                  <Search size={14} className="box-search-icon" />
                  <input
                    type="text"
                    placeholder="Search Pokémon..."
                    value={boxSearchQuery}
                    onChange={e => setBoxSearchQuery(e.target.value)}
                    className="box-search-input"
                  />
                </div>
                <select
                  className="box-type-select"
                  value={boxTypeFilter}
                  aria-label="Filter PC box by type"
                  onChange={(e) => setBoxTypeFilter(e.target.value as 'ALL' | 'MEGA' | PokemonType)}
                >
                  <option value="ALL">All types</option>
                  <option value="MEGA">Mega capable</option>
                  {ALL_POKEMON_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            {filteredPcBox.length > 0 ? (
              <div className="box-grid">
                {filteredPcBox.map(pkmn => {
                  const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                  const isSelected = selectedSlot?.location === 'BOX' && selectedSlot.id === pkmn.id;
                  const isDragging = draggedSlot?.location === 'BOX' && draggedSlot.id === pkmn.id;

                  return (
                    <motion.div
                      key={pkmn.id}
                      layout={reducedMotion ? false : 'position'}
                      transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
                    >
                      <div
                        className={`box-mon ${isSelected ? 'selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
                        title={`${pkmn.nickname || spec?.name || pkmn.speciesId} · ${getItemDisplayName(pkmn.item)}`}
                        onClick={() => handleSlotClick('BOX', undefined, pkmn.id)}
                        draggable
                        onDragStart={(e) => handleDragStart(e, 'BOX', undefined, pkmn.id)}
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, 'BOX', undefined, pkmn.id)}
                        onDragEnd={handleDragEnd}
                      >
                        <img src={spec?.spriteUrl} alt={spec?.name} className="box-mon-sprite" draggable={false} />
                        <span className="box-mon-name">{pkmn.nickname || spec?.name}</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            ) : (
              <div className="box-empty-state">
                <p>No Pokémon match your search or filter.</p>
                <button
                  type="button"
                  className="boxes-hdr-btn"
                  onClick={() => {
                    setBoxSearchQuery('');
                    setBoxTypeFilter('ALL');
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>

          {/* Contextual Live Inspector Tray */}
          <AnimatePresence>
            {selectedObject && selectedSpecies && (
              <motion.div
                key={`inspector-${selectedObject.id}`}
                className="action-bar"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.18, ease: GLIDE_EASE }}
              >
                <div className="selected-mon-preview">
                  <img src={selectedSpecies.spriteUrl} alt={selectedSpecies.name} className="selected-mon-sprite" />
                  <div className="selected-mon-body">
                    <div className="selected-mon-head">
                      <span className="selected-mon-name">{selectedObject.nickname || selectedSpecies.name}</span>
                      <div className="selected-mon-types">
                        {selectedSpecies.types.slice(0, 2).map((t) => (
                          <TypeBadge key={t} type={t} size={15} />
                        ))}
                      </div>
                      <span className={`selected-loc-pill ${selectedSlot?.location === 'TEAM' ? 'in-team' : ''}`}>
                        {selectedSlot?.location === 'TEAM' ? 'In Party' : 'PC Box'}
                      </span>
                    </div>
                    <div className="selected-mon-meta">
                      <span>{selectedObject.ability} · {selectedObject.nature}</span>
                      <div className="selected-mon-move-tags">
                        {(selectedObject.moves || []).slice(0, 4).map((m) => (
                          <span key={m} className="selected-move-tag">
                            {MOVES_DATABASE[m]?.name || m}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="action-bar-controls">
                  <div className="action-bar-item-wrap">
                    <ItemSelect
                      value={selectedObject.item}
                      onChange={(itemId) => handleItemChange(selectedObject.id, selectedSlot!.location, itemId)}
                      takenItemMap={selectedSlot?.location === 'TEAM' ? currentTeamPokemon.reduce((acc, teammate) => {
                        if (teammate.id !== selectedObject.id && teammate.item && teammate.item !== 'none') {
                          const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                          acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                        }
                        return acc;
                      }, {} as Record<string, string>) : {}}
                      enforceItemClause={selectedSlot?.location === 'TEAM'}
                    />
                  </div>

                  {onTrainPokemon && (
                    <button
                      type="button"
                      className="btn-primary action-train-btn"
                      onClick={() => onTrainPokemon(selectedObject.id)}
                    >
                      <Dumbbell size={14} /> Train
                    </button>
                  )}

                  {selectedSlot?.location === 'BOX' && (
                    <button
                      type="button"
                      className="btn-danger action-icon-btn"
                      title="Delete from PC Box"
                      aria-label="Delete from PC Box"
                      onClick={() => handleDeleteFromBox(selectedObject.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}

                  <button
                    type="button"
                    className="inspector-close-btn"
                    onClick={() => setSelectedSlot(null)}
                    title="Deselect Pokémon"
                    aria-label="Deselect Pokémon"
                  >
                    <X size={16} />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Roster Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            key="boxes-add-modal"
            className="modal-overlay tb-motion-modal"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              className="modal-content tb-motion-modal"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header modal-head-stack">
                <div className="modal-head-row">
                  <div>
                    <h3 className="modal-title">Add to PC Box — Regulation M-C Roster (<span className="tnum">{POKEMON_ROSTER.length}</span>)</h3>
                    <p className="modal-subtitle">Select a Pokémon from the official Regulation M-C Dex</p>
                  </div>
                  <div className="modal-head-controls">
                    <div className="modal-search-wrap">
                      <Search size={15} className="modal-search-icon" />
                      <input
                        type="text"
                        placeholder="Search name or type..."
                        value={rosterSearchQuery}
                        onChange={e => setRosterSearchQuery(e.target.value)}
                        className="modal-search-input"
                      />
                    </div>
                    <button type="button" className="btn-ghost" onClick={() => setShowAddModal(false)}>
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div className="roster-filter-row">
                  {ROSTER_FILTERS.map((f) => {
                    const active = rosterFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setRosterFilter(f)}
                        className={`roster-filter-pill ${active ? 'active' : ''}`}
                      >
                        {f === 'ALL' ? 'All' : f === 'MEGA' ? '✦ Mega Capable' : f}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="modal-body box-grid modal-roster-grid">
                {POKEMON_ROSTER.filter(spec => {
                  if (rosterFilter === 'MEGA' && !spec.megaForm) return false;
                  if (rosterFilter !== 'ALL' && rosterFilter !== 'MEGA' && !(spec.types as string[]).includes(rosterFilter)) return false;
                  if (!rosterSearchQuery.trim()) return true;
                  const q = rosterSearchQuery.toLowerCase();
                  return spec.name.toLowerCase().includes(q) || spec.types.some(t => t.toLowerCase().includes(q));
                }).map(spec => (
                  <div key={spec.id} className="box-mon" onClick={() => handleAddFromRoster(spec.id)}>
                    <img src={spec.spriteUrl} alt={spec.name} className="box-mon-sprite" />
                    <span className="box-mon-name">{spec.name}</span>
                    <div className="roster-mon-types">
                      {spec.types.slice(0, 2).map(t => (
                        <span key={t} className={`type-badge type-${t.toLowerCase()} roster-type-pill`}>{t}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Showdown Import / Export Modal */}
      <AnimatePresence>
        {showShowdownModal && (
          <motion.div
            key="boxes-showdown-modal"
            className="modal-overlay tb-motion-modal"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            onClick={() => setShowShowdownModal(false)}
          >
            <motion.div
              className="modal-content tb-motion-modal is-compact"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div className="showdown-head-left">
                  <FileText size={20} className="showdown-head-icon" />
                  <div>
                    <h3 className="modal-title">Pokémon Showdown Integration</h3>
                    <p className="modal-subtitle">Import PokéPastes or export your battle team to Showdown format</p>
                  </div>
                </div>
                <button type="button" className="btn-ghost" onClick={() => setShowShowdownModal(false)}>
                  <X size={20} />
                </button>
              </div>

              {/* Tab switchers */}
              <div className="showdown-tabs">
                <button
                  type="button"
                  className={`showdown-tab ${showdownTab === 'import' ? 'active' : ''}`}
                  onClick={() => { setShowdownTab('import'); setImportStatus(null); }}
                >
                  <Upload size={15} /> Import Paste
                </button>
                <button
                  type="button"
                  className={`showdown-tab ${showdownTab === 'export' ? 'active' : ''}`}
                  onClick={() => { setShowdownTab('export'); setCopiedExport(false); }}
                >
                  <Download size={15} /> Export Team ({currentTeam.name})
                </button>
              </div>

              <div className="modal-body showdown-body">
                {showdownTab === 'import' ? (
                  <>
                    <p className="showdown-help">
                      Paste standard Pokémon Showdown export text or PokéPaste below.
                      EVs will automatically scale to the 0–32 system, moves will be validated, and species outside the 74-mon Regulation M-C roster will be reported.
                    </p>

                    <textarea
                      rows={10}
                      value={showdownPasteInput}
                      onChange={(e) => setShowdownPasteInput(e.target.value)}
                      placeholder={`Rillaboom @ Miracle Seed\nAbility: Grassy Surge\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 Def\nAdamant Nature\n- Grassy Glide\n- Wood Hammer\n- Fake Out\n- Protect\n\nKingambit @ Leftovers\nAbility: Supreme Overlord\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 SpD\nAdamant Nature\n- Sucker Punch\n- Kowtow Cleave\n- Iron Head\n- Swords Dance`}
                      className="showdown-textarea"
                    />

                    {/* Feedback / status banner */}
                    {importStatus && (
                      <div className="showdown-status">
                        {importStatus.successCount !== undefined && importStatus.successCount > 0 && (
                          <div className="showdown-status-row pass">
                            <Check size={15} /> Successfully parsed and imported {importStatus.successCount} Pokémon!
                          </div>
                        )}
                        {importStatus.error && (
                          <div className="showdown-status-row fail">
                            <AlertTriangle size={15} /> {importStatus.error}
                          </div>
                        )}
                        {importStatus.skipped && importStatus.skipped.length > 0 && (
                          <div className="showdown-status-group">
                            <span className="showdown-status-heading warn">Skipped (Not in Regulation M-C Roster):</span>
                            <ul className="showdown-status-list">
                              {importStatus.skipped.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {importStatus.warnings && importStatus.warnings.length > 0 && (
                          <div className="showdown-status-group">
                            <span className="showdown-status-heading info">Adjustments:</span>
                            <ul className="showdown-status-list">
                              {importStatus.warnings.map((w, idx) => (
                                <li key={idx}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="showdown-footer is-end">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => setShowShowdownModal(false)}
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setImportStatus(null);
                          if (!showdownPasteInput.trim()) {
                            setImportStatus({ error: 'Paste is empty. Please paste your Pokémon Showdown export text.' });
                            return;
                          }
                          const result = parseShowdownText(showdownPasteInput);
                          if (result.pokemon.length === 0) {
                            setImportStatus({
                              error: 'No valid Pokémon found in the paste. Note: only Pokémon in the Regulation M-C roster can be imported.',
                              skipped: result.skipped,
                              warnings: result.warnings
                            });
                            return;
                          }
                          onUpdatePcBox([...pcBox, ...result.pokemon]);
                          setImportStatus({
                            successCount: result.pokemon.length,
                            warnings: result.warnings,
                            skipped: result.skipped
                          });
                        }}
                      >
                        Import into PC Box
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          setImportStatus(null);
                          if (!showdownPasteInput.trim()) {
                            setImportStatus({ error: 'Paste is empty. Please paste your Pokémon Showdown export text.' });
                            return;
                          }
                          const result = parseShowdownText(showdownPasteInput);
                          if (result.pokemon.length === 0) {
                            setImportStatus({
                              error: 'No valid Pokémon found in the paste. Note: only Pokémon in the Regulation M-C roster can be imported.',
                              skipped: result.skipped,
                              warnings: result.warnings
                            });
                            return;
                          }
                          const teamMons = result.pokemon.slice(0, 6);
                          const excessMons = result.pokemon.slice(6);
                          const newTeam: PlayerTeam = {
                            playerId: 'player',
                            name: `Showdown Team ${battleTeams.length + 1}`,
                            pokemon: teamMons
                          };
                          const nextTeams = [...battleTeams, newTeam];
                          setBattleTeams(nextTeams);
                          setActiveTeamIdx(nextTeams.length - 1);
                          syncTeamState(teamMons, nextTeams);
                          if (excessMons.length > 0) {
                            onUpdatePcBox([...pcBox, ...excessMons]);
                          }
                          setImportStatus({
                            successCount: result.pokemon.length,
                            warnings: result.warnings,
                            skipped: result.skipped
                          });
                        }}
                      >
                        Import as New Battle Team
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="showdown-help">
                      This text can be pasted directly into Pokémon Showdown's teambuilder or PokéPaste.
                    </p>

                    <textarea
                      rows={12}
                      readOnly
                      value={exportTeamToShowdown(currentTeamPokemon) || '// No Pokémon in the active team to export.'}
                      className="showdown-textarea"
                    />

                    <div className="showdown-footer">
                      <span className="showdown-footer-meta tnum">
                        {currentTeamPokemon.length} Pokémon exported from "{currentTeam.name}"
                      </span>
                      <div className="showdown-footer-actions">
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => setShowShowdownModal(false)}
                        >
                          Close
                        </button>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={async () => {
                            const text = exportTeamToShowdown(currentTeamPokemon);
                            if (!text) return;
                            try {
                              await navigator.clipboard.writeText(text);
                              setCopiedExport(true);
                              setTimeout(() => setCopiedExport(false), 2500);
                            } catch {
                              // clipboard fallback
                            }
                          }}
                          disabled={currentTeamPokemon.length === 0}
                        >
                          {copiedExport ? <Check size={15} /> : <Copy size={15} />}
                          {copiedExport ? 'Copied to Clipboard!' : 'Copy to Clipboard'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Track C: Team Synergy, Speed Tiers & Regulation M-C Legality Drawer */}
      <AnimatePresence>
        {showAnalyzerDrawer && (() => {
          const activeInspectType: PokemonType =
            hoveredType ?? pinnedType ?? synergyAnalysis.defaultInspectType;
          const activeInspectRow =
            synergyAnalysis.rows.find((r) => r.type === activeInspectType) ??
            synergyAnalysis.rows[0];
          const inspectColor = TYPE_COLORS[activeInspectRow.type] || '#38bdf8';
          const legalityBadgeTone = !regValidation.valid
            ? 'risk'
            : regValidation.warnings.length > 0
              ? 'info'
              : 'pass';
          const legalityBadgeText = !regValidation.valid
            ? `${regValidation.errors.length}`
            : regValidation.warnings.length > 0
              ? `${regValidation.warnings.length}`
              : 'PASS';

          return (
            <motion.div
              key="team-analyzer-backdrop"
              className="tb-drawer-backdrop"
              variants={reducedMotion ? undefined : MODAL_BACKDROP}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={() => setShowAnalyzerDrawer(false)}
            >
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label="Team Synergy, Speed Tiers, and Legality Analyzer"
                className="tb-drawer-panel"
                variants={reducedMotion ? undefined : DRAWER_PANEL}
                initial={reducedMotion ? { opacity: 0 } : 'hidden'}
                animate={reducedMotion ? { opacity: 1 } : 'show'}
                exit={reducedMotion ? { opacity: 0 } : 'exit'}
                transition={reducedMotion ? INSTANT_TRANSITION : undefined}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drawer Header */}
                <div className="tb-drawer-header">
                  <div className="tb-drawer-title-row">
                    <div className="tb-drawer-title-left">
                      <div className="tb-drawer-icon">
                        <Activity size={18} />
                      </div>
                      <div>
                        <h3 className="tb-drawer-title">Squad Analyzer &amp; Legality</h3>
                        <p className="tb-drawer-sub tnum">
                          {currentTeam.name} · {currentTeamPokemon.length}/6 Active Squad · Regulation Set M-C (Lv. 50)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="tb-drawer-close"
                      onClick={() => setShowAnalyzerDrawer(false)}
                      aria-label="Close Squad Analyzer Drawer"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Three-Tab Switcher */}
                  <div role="tablist" aria-label="Team Analyzer Sections" className="tb-drawer-tabs">
                    {(
                      [
                        {
                          id: 'synergy' as const,
                          label: '18-Type Heatmap',
                          icon:
                            synergyAnalysis.criticalTypes.length > 0 ? (
                              <ShieldAlert size={14} />
                            ) : (
                              <ShieldCheck size={14} />
                            ),
                          badge:
                            synergyAnalysis.criticalTypes.length > 0
                              ? `${synergyAnalysis.criticalTypes.length}`
                              : null,
                          badgeTone: 'risk' as const,
                        },
                        {
                          id: 'speed' as const,
                          label: 'Speed Tiers',
                          icon: <Gauge size={14} />,
                          badge:
                            speedLadder.fastestSquad !== null ? `${speedLadder.fastestSquad}` : null,
                          badgeTone: 'info' as const,
                        },
                        {
                          id: 'legality' as const,
                          label: 'Reg M-C Legality',
                          icon: regValidation.valid ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />,
                          badge: legalityBadgeText,
                          badgeTone: legalityBadgeTone,
                        },
                      ] as const
                    ).map((tab) => {
                      const active = analyzerTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`tb-drawer-tab ${active ? 'active' : ''}`}
                          onClick={() => setAnalyzerTab(tab.id)}
                        >
                          {active && (
                            <motion.span
                              layoutId={reducedMotion ? undefined : 'analyzer-tab-indicator'}
                              transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
                              className="tb-drawer-tab-pill"
                            />
                          )}
                          <span className="tb-drawer-tab-inner">
                            {tab.icon}
                            <span>{tab.label}</span>
                            {tab.badge && (
                              <span className={`tb-drawer-badge ${tab.badgeTone} tnum`}>
                                {tab.badge}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Drawer Body */}
                <div className="tb-drawer-body">
                  {analyzerTab === 'synergy' ? (
                    <motion.div
                      key="analyzer-tab-synergy"
                      className="tb-drawer-stack"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.18, ease: GLIDE_EASE }
                      }
                    >
                      {currentTeamPokemon.length === 0 ? (
                        <div className="tb-empty-box">
                          Add Pokémon to your Active Squad to analyze defensive type weaknesses, ability immunities, and coverage gaps.
                        </div>
                      ) : (
                        <>
                          {/* Summary KPI Row + Optional Mega Form Toggle */}
                          <div className="synergy-kpi-grid">
                            <div className={`synergy-kpi-card ${synergyAnalysis.criticalTypes.length > 0 ? 'risk' : 'ok'}`}>
                              <div className="synergy-kpi-label">3+ Weak Alerts</div>
                              <div className={`synergy-kpi-val tnum ${synergyAnalysis.criticalTypes.length > 0 ? 'risk' : 'ok'}`}>
                                {synergyAnalysis.criticalTypes.length}
                              </div>
                            </div>
                            <div className="synergy-kpi-card ok">
                              <div className="synergy-kpi-label">Well-Covered</div>
                              <div className="synergy-kpi-val ok tnum">
                                {synergyAnalysis.coveredCount} / 18
                              </div>
                            </div>
                            <div className={`synergy-kpi-card ${synergyAnalysis.unresistedAlertCount > 0 ? 'risk' : ''}`}>
                              <div className="synergy-kpi-label">0-Resist Exposure</div>
                              <div className={`synergy-kpi-val tnum ${synergyAnalysis.unresistedAlertCount > 0 ? 'risk' : ''}`}>
                                {synergyAnalysis.unresistedAlertCount}
                              </div>
                            </div>
                          </div>

                          <div className="synergy-toolbar">
                            <span className="synergy-note">
                              Includes defensive ability immunities &amp; modifiers (Levitate, Flash Fire, Thick Fat, Purifying Salt, etc.). Hover or click any type to inspect.
                            </span>
                            {synergyAnalysis.hasMegaCapableInSquad && (
                              <button
                                type="button"
                                onClick={() => setUseMegaTyping((v) => !v)}
                                className={`synergy-mega-toggle ${useMegaTyping ? 'active' : ''}`}
                              >
                                <Sparkles size={11} />
                                {useMegaTyping ? 'Mega Typing Active' : 'Preview Mega Typing'}
                              </button>
                            )}
                          </div>

                          {/* 18-Type Heatmap Grid */}
                          <div className="synergy-heatmap-grid">
                            {synergyAnalysis.rows.map((row) => {
                              const typeHex = TYPE_COLORS[row.type] || '#64748b';
                              const isSelected = activeInspectRow.type === row.type;
                              const isPinned = pinnedType === row.type;
                              const riskClass =
                                row.risk === 'critical'
                                  ? row.isUnresistedCritical
                                    ? 'risk-unresisted'
                                    : 'risk-critical'
                                  : row.risk === 'covered'
                                    ? 'risk-covered'
                                    : '';
                              const pillTone =
                                row.risk === 'critical'
                                  ? 'critical'
                                  : row.risk === 'covered'
                                    ? 'covered'
                                    : 'neutral';

                              return (
                                <button
                                  key={row.type}
                                  type="button"
                                  onMouseEnter={() => setHoveredType(row.type)}
                                  onMouseLeave={() =>
                                    setHoveredType((prev) => (prev === row.type ? null : prev))
                                  }
                                  onClick={() =>
                                    setPinnedType((prev) => (prev === row.type ? null : row.type))
                                  }
                                  aria-pressed={isPinned}
                                  className={`synergy-cell ${riskClass} ${isSelected ? 'is-selected' : ''}`}
                                >
                                  <div className="synergy-cell-top">
                                    <span
                                      className="synergy-type-chip"
                                      style={{ ['--tc' as string]: typeHex }}
                                    >
                                      <span className="synergy-type-dot" />
                                      {row.type}
                                    </span>
                                    <span className={`synergy-risk-pill ${pillTone}`}>
                                      {row.riskLabel}
                                    </span>
                                  </div>

                                  <div className="synergy-cell-counts tnum">
                                    <span className={row.weakCount > 0 ? 'synergy-count-weak' : 'synergy-count-zero'}>
                                      Weak: {row.weakCount}
                                      {row.quadWeakCount > 0 ? ` (${row.quadWeakCount}×4×)` : ''}
                                    </span>
                                    <span className={row.resistImmuneCount > 0 ? 'synergy-count-res' : 'synergy-count-zero'}>
                                      Res/Imm: {row.resistImmuneCount}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </motion.div>
                  ) : analyzerTab === 'speed' ? (
                    /* Tab 2: Lv. 50 Speed-Tier Ladder */
                    <motion.div
                      key="analyzer-tab-speed"
                      className="tb-drawer-stack"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.18, ease: GLIDE_EASE }
                      }
                    >
                      {/* Interactive Speed Condition Controls */}
                      <div className="speed-controls-bar">
                        <div className="speed-toggles">
                          <button
                            type="button"
                            onClick={() => setTailwindActive((v) => !v)}
                            aria-pressed={tailwindActive}
                            className={`speed-toggle-btn ${tailwindActive ? 'active-tw' : ''}`}
                          >
                            <Wind size={13} />
                            Tailwind (2×)
                          </button>

                          <button
                            type="button"
                            onClick={() => setTrickRoomActive((v) => !v)}
                            aria-pressed={trickRoomActive}
                            className={`speed-toggle-btn ${trickRoomActive ? 'active-tr' : ''}`}
                          >
                            <ArrowDownUp size={13} />
                            Trick Room (Invert)
                          </button>
                        </div>

                        <div className="speed-range-note tnum">
                          {speedLadder.fastestSquad !== null && speedLadder.slowestSquad !== null
                            ? `Squad Range: ${speedLadder.slowestSquad} – ${speedLadder.fastestSquad}`
                            : 'Add Pokémon to compare'}
                        </div>
                      </div>

                      {/* Mode Banner & Legend */}
                      <div className="speed-legend-bar">
                        <div className="speed-legend-items">
                          <span>
                            <span className="speed-legend-dot squad" />
                            Your Active Squad (Lv. 50)
                          </span>
                          <span>
                            <span className="speed-legend-dot meta" />
                            Reg M-C Meta Benchmarks
                          </span>
                        </div>
                        <span className={`speed-order-label ${trickRoomActive ? 'tr' : ''}`}>
                          {trickRoomActive ? 'Order: Slowest Moves First' : 'Order: Fastest Moves First'}
                        </span>
                      </div>

                      {/* Horizontal Animated Speed-Tier Ladder */}
                      <div className="speed-ladder-list">
                        {speedLadder.entries.map((entry, rankIdx) => {
                          const barScale = Math.max(0.04, Math.min(1, entry.effectiveSpeed / speedLadder.maxSpeed));

                          return (
                            <motion.div
                              key={entry.id}
                              layout={reducedMotion ? false : 'position'}
                              transition={
                                reducedMotion
                                  ? INSTANT_TRANSITION
                                  : { layout: SNAP_SPRING }
                              }
                              className={`speed-ladder-row ${entry.isSquad ? 'is-squad' : ''}`}
                            >
                              <span className="speed-rank tnum">#{rankIdx + 1}</span>

                              {entry.spriteUrl ? (
                                <img
                                  src={entry.spriteUrl}
                                  alt={entry.name}
                                  className="speed-sprite"
                                />
                              ) : (
                                <div className="speed-sprite" />
                              )}

                              <div className="speed-row-main">
                                <div className="speed-row-tags">
                                  <span className="speed-row-name">{entry.name}</span>
                                  {entry.isSquad ? (
                                    <span className="speed-tag squad">SQUAD</span>
                                  ) : (
                                    <span className="speed-tag meta">META</span>
                                  )}
                                  {entry.megaBadge && (
                                    <span className="speed-tag mega tnum">{entry.megaBadge}</span>
                                  )}
                                  {entry.hasChoiceScarf && (
                                    <span className="speed-tag scarf">Choice Scarf 1.5×</span>
                                  )}
                                  {entry.tailwindApplied && (
                                    <span className="speed-tag tw">TW 2×</span>
                                  )}
                                  <span className="speed-subtitle">{entry.subtitle}</span>
                                </div>

                                <div className="speed-bar-track">
                                  <motion.div
                                    className="speed-bar-fill"
                                    initial={reducedMotion ? false : { scaleX: 0 }}
                                    animate={{ scaleX: barScale }}
                                    transition={
                                      reducedMotion
                                        ? INSTANT_TRANSITION
                                        : { duration: 0.3, ease: GLIDE_EASE }
                                    }
                                  />
                                </div>
                              </div>

                              <div className="speed-val tnum">{entry.effectiveSpeed}</div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </motion.div>
                  ) : (
                    /* Tab 3: Regulation M-C Legality Checklist */
                    <motion.div
                      key="analyzer-tab-legality"
                      className="tb-drawer-stack"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.18, ease: GLIDE_EASE }
                      }
                    >
                      <div className="legality-list">
                        {legalityChecklist.map((item) => (
                          <div key={item.id} className={`legality-row ${item.status}`}>
                            <span className="legality-row-icon">
                              {item.status === 'pass' ? (
                                <CheckCircle2 size={16} />
                              ) : item.status === 'warn' ? (
                                <AlertTriangle size={16} />
                              ) : (
                                <XCircle size={16} />
                              )}
                            </span>
                            <div className="legality-row-body">
                              <div className="legality-row-title">{item.label}</div>
                              {item.detailLines && item.detailLines.length > 0 ? (
                                item.detailLines.map((line, lineIdx) => (
                                  <div key={`${item.id}-line-${lineIdx}`} className="legality-row-detail">
                                    {line}
                                  </div>
                                ))
                              ) : (
                                <div className="legality-row-detail">{item.detail}</div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Sticky Type Matchup Inspector Tray (Tab 1) */}
                {analyzerTab === 'synergy' && currentTeamPokemon.length > 0 && (
                  <div className="synergy-tray">
                    <div className="synergy-tray-head">
                      <div className="synergy-tray-title">
                        <span
                          className="synergy-type-chip"
                          style={{ ['--tc' as string]: inspectColor }}
                        >
                          <span className="synergy-type-dot" />
                          {activeInspectRow.type} Attacks
                        </span>
                        <span className="synergy-tray-note">
                          {hoveredType
                            ? 'Hover Preview'
                            : pinnedType
                              ? 'Pinned Type'
                              : 'Highest Threat Focus'}
                        </span>
                      </div>
                      {pinnedType && (
                        <button
                          type="button"
                          onClick={() => setPinnedType(null)}
                          className="synergy-unpin-btn"
                        >
                          Unpin
                        </button>
                      )}
                    </div>

                    <div className="synergy-buckets-grid">
                      {(
                        [
                          {
                            tone: 'weak' as const,
                            label: 'Weak',
                            items: activeInspectRow.weak,
                            emptyText: 'No weaknesses',
                          },
                          {
                            tone: 'resist' as const,
                            label: 'Resistant',
                            items: activeInspectRow.resist,
                            emptyText: 'No resists',
                          },
                          {
                            tone: 'immune' as const,
                            label: 'Immune',
                            items: activeInspectRow.immune,
                            emptyText: 'No immunities',
                          },
                        ] as const
                      ).map((bucket) => (
                        <div key={bucket.label} className={`synergy-bucket ${bucket.tone}`}>
                          <div className="synergy-bucket-title tnum">
                            {bucket.label} ({bucket.items.length})
                          </div>
                          {bucket.items.length === 0 ? (
                            <span className="synergy-bucket-empty">
                              {bucket.emptyText}
                            </span>
                          ) : (
                            <div className="synergy-bucket-mons">
                              {bucket.items.map((mon) => (
                                <span key={`${bucket.label}-${mon.id}`} className="synergy-mon-chip">
                                  <img src={mon.spriteUrl} alt={mon.name} />
                                  <span>{mon.name}</span>
                                  <span className="synergy-mon-mult tnum">
                                    {formatMultiplier(mon.multiplier)}
                                  </span>
                                  {mon.modifierNote && (
                                    <span className="synergy-mon-note">
                                      ({mon.modifierNote})
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.aside>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
};
