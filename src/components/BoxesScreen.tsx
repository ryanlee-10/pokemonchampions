import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon, MegaForm, PlayerTeam, PokemonSpecies, PokemonType, StatBlock } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';
import { HELD_ITEMS } from '../data/items';
import { getTypeEffectiveness } from '../data/typeChart';
import { TYPE_COLORS } from '../data/typeColors';
import { getNatureMultiplier } from '../data/natures';
import { calculateAllStats } from '../engine/statCalc';
import { GLIDE_EASE, INSTANT_TRANSITION, MODAL_BACKDROP, SNAP_SPRING } from '../motion/presets';
import { useAppStore } from '../app/store';

import {
  Activity,
  ArrowDownUp,
  Package,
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
  ChevronDown,
  FileText,
  AlertTriangle,
  Dumbbell,
  Sparkles,
  Wind,
  XCircle
} from 'lucide-react';
import { ItemSelect } from './ItemSelect';
import { exportTeamToShowdown, parseShowdownText, validateRegMCTeam } from '../utils/showdownParser';

function createPokemonInstanceId(): string {
  return `pkmn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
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
  const [editingTeamNameIdx, setEditingTeamNameIdx] = useState<number | null>(null);
  const [newTeamNameInput, setNewTeamNameInput] = useState<string>('');
  const [showLegalityPopover, setShowLegalityPopover] = useState<boolean>(false);
  const [showAnalyzerDrawer, setShowAnalyzerDrawer] = useState<boolean>(false);
  const [analyzerTab, setAnalyzerTab] = useState<'synergy' | 'speed'>('synergy');
  const [hoveredType, setHoveredType] = useState<PokemonType | null>(null);
  const [pinnedType, setPinnedType] = useState<PokemonType | null>(null);
  const [useMegaTyping, setUseMegaTyping] = useState<boolean>(false);
  const [tailwindActive, setTailwindActive] = useState<boolean>(false);
  const [trickRoomActive, setTrickRoomActive] = useState<boolean>(false);
  const legalityRef = useRef<HTMLDivElement | null>(null);

  const prefersReducedMotion = useReducedMotion();
  const settingReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const reducedMotion = Boolean(prefersReducedMotion || settingReducedMotion);

  useEffect(() => {
    if (!showLegalityPopover) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (legalityRef.current && !legalityRef.current.contains(event.target as Node)) {
        setShowLegalityPopover(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowLegalityPopover(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showLegalityPopover]);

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

  return (
    <div className="boxes-scene animate-in">
      <div className="boxes-header">
        <h2 className="boxes-title">
          <Package size={28} /> Box & Team Manager
        </h2>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn-ghost flex items-center gap-2 border border-white/10"
            onClick={handleQuickExportPokepaste}
            disabled={currentTeamPokemon.length === 0}
            title="Copy active team as Showdown Pokepaste"
          >
            {quickCopied ? <Check size={16} color="#34d399" /> : <Copy size={16} />}
            {quickCopied ? 'Copied!' : 'Export Pokepaste'}
          </button>
          <button 
            className="btn-ghost flex items-center gap-2 border border-white/10"
            onClick={() => {
              setShowdownTab('import');
              setImportStatus(null);
              setCopiedExport(false);
              setShowShowdownModal(true);
            }}
          >
            <FileText size={16} /> Showdown Import / Export
          </button>
          <button className="btn-primary" onClick={() => setShowAddModal(true)}>
            <Plus size={18} /> Add to PC Box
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
                    <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                      <input
                        type="text"
                        value={newTeamNameInput}
                        onChange={(e) => setNewTeamNameInput(e.target.value)}
                        className="input-base text-xs py-1 px-2"
                        autoFocus
                      />
                      <button className="text-accent-emerald font-bold text-xs" onClick={() => handleRenameTeam(idx)}>Save</button>
                    </div>
                  ) : (
                    <>
                      <Shield size={14} />
                      {team.name}
                      <button className="btn-ghost" onClick={(e) => { e.stopPropagation(); setEditingTeamNameIdx(idx); setNewTeamNameInput(team.name); }}>
                        <Edit2 size={12} />
                      </button>
                      {battleTeams.length > 1 && (
                        <button className="btn-ghost" onClick={(e) => { e.stopPropagation(); handleDeleteTeam(idx); }}>
                          <Trash2 size={12} color="#f43f5e" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            <button className="btn-ghost text-xs" onClick={handleCreateNewTeam}>
              <Plus size={14} /> New Team
            </button>
          </div>

          {/* Squad Status & Interactive Reg M-C Legality Checklist Banner */}
          <div
            ref={legalityRef}
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              padding: '8px 12px',
              borderRadius: '10px',
              background: 'rgba(15, 23, 42, 0.65)',
              border: '1px solid rgba(255,255,255,0.08)',
              marginBottom: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#cbd5e1', letterSpacing: '0.04em', fontVariantNumeric: 'tabular-nums' }}>
                SQUAD ({currentTeamPokemon.length}/6)
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {megaCapableCount > 0 && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 800, background: 'rgba(232, 121, 249, 0.14)', border: '1px solid rgba(232, 121, 249, 0.4)', color: '#f0abfc' }}>
                    <Sparkles size={11} /> {megaCapableCount} Mega ({megaCapableCount > 1 ? '1/Battle' : 'Ready'})
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowAnalyzerDrawer(false);
                    setShowLegalityPopover((open) => !open);
                  }}
                  aria-expanded={showLegalityPopover}
                  aria-haspopup="dialog"
                  title="Inspect Regulation M-C Legality Checklist"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    fontSize: '10px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: regValidation.valid
                      ? regValidation.warnings.length > 0
                        ? 'rgba(245, 158, 11, 0.16)'
                        : 'rgba(16, 185, 129, 0.16)'
                      : 'rgba(244, 63, 94, 0.18)',
                    border: `1px solid ${
                      regValidation.valid
                        ? regValidation.warnings.length > 0
                          ? 'rgba(245, 158, 11, 0.45)'
                          : 'rgba(16, 185, 129, 0.45)'
                        : 'rgba(244, 63, 94, 0.5)'
                    }`,
                    color: regValidation.valid
                      ? regValidation.warnings.length > 0
                        ? '#fcd34d'
                        : '#34d399'
                      : '#fda4af',
                    boxShadow: showLegalityPopover ? '0 0 0 2px rgba(56, 189, 248, 0.28)' : 'none',
                    transition: 'box-shadow 0.16s ease, filter 0.16s ease',
                  }}
                >
                  {regValidation.valid ? (
                    regValidation.warnings.length > 0 ? <AlertTriangle size={11} /> : <Check size={11} />
                  ) : (
                    <AlertTriangle size={11} />
                  )}
                  {regValidation.valid
                    ? regValidation.warnings.length > 0
                      ? `Reg M-C Legal (${regValidation.warnings.length} Note${regValidation.warnings.length > 1 ? 's' : ''})`
                      : 'Reg M-C Legal'
                    : `Reg M-C: ${regValidation.errors.length} Issue${regValidation.errors.length > 1 ? 's' : ''}`}
                  <ChevronDown
                    size={11}
                    style={{
                      transform: showLegalityPopover ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: reducedMotion ? 'none' : 'transform 0.18s ease',
                    }}
                  />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowLegalityPopover(false);
                setShowAnalyzerDrawer((open) => !open);
              }}
              aria-expanded={showAnalyzerDrawer}
              aria-haspopup="dialog"
              title="Open 18-Type Defensive Synergy Heatmap & Lv. 50 Speed-Tier Ladder"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                width: '100%',
                padding: '6px 10px',
                borderRadius: '8px',
                fontSize: '11px',
                fontWeight: 800,
                cursor: 'pointer',
                background: showAnalyzerDrawer
                  ? 'linear-gradient(90deg, rgba(99, 102, 241, 0.28) 0%, rgba(34, 211, 238, 0.24) 100%)'
                  : 'linear-gradient(90deg, rgba(99, 102, 241, 0.15) 0%, rgba(34, 211, 238, 0.12) 100%)',
                border: `1px solid ${showAnalyzerDrawer ? 'rgba(56, 189, 248, 0.6)' : 'rgba(99, 102, 241, 0.36)'}`,
                color: '#e0f2fe',
                boxShadow: showAnalyzerDrawer ? '0 0 0 2px rgba(56, 189, 248, 0.22)' : 'none',
                transition: 'border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Activity size={13} color="#38bdf8" />
                Team Synergy &amp; Speed Tiers
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                {synergyAnalysis.criticalTypes.length > 0 ? (
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: '999px',
                      fontSize: '9.5px',
                      fontWeight: 800,
                      background: 'rgba(244, 63, 94, 0.2)',
                      border: '1px solid rgba(244, 63, 94, 0.45)',
                      color: '#fda4af',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {synergyAnalysis.criticalTypes.length} Risk{synergyAnalysis.criticalTypes.length > 1 ? 's' : ''}
                  </span>
                ) : currentTeamPokemon.length > 0 ? (
                  <span
                    style={{
                      padding: '1px 6px',
                      borderRadius: '999px',
                      fontSize: '9.5px',
                      fontWeight: 800,
                      background: 'rgba(16, 185, 129, 0.18)',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      color: '#6ee7b7',
                    }}
                  >
                    Covered
                  </span>
                ) : null}
                <Gauge size={12} color="#a5b4fc" />
              </span>
            </button>

            <AnimatePresence>
              {showLegalityPopover && (
                <motion.div
                  role="dialog"
                  aria-label="Regulation M-C Legality Checklist"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                  transition={
                    reducedMotion
                      ? { duration: 0.01 }
                      : { type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }
                  }
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    right: 0,
                    zIndex: 60,
                    maxHeight: 'min(440px, 65vh)',
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    padding: '12px',
                    borderRadius: '14px',
                    background: 'rgba(11, 15, 32, 0.96)',
                    border: '1px solid rgba(148, 163, 184, 0.24)',
                    backdropFilter: 'blur(18px)',
                    WebkitBackdropFilter: 'blur(18px)',
                    boxShadow: '0 20px 44px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(56, 189, 248, 0.12)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', paddingBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#e2e8f0' }}>
                      Reg M-C Legality Checklist
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLegalityPopover(false)}
                      aria-label="Close legality checklist"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: '2px',
                        borderRadius: '6px',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    {legalityChecklist.map((item) => {
                      const iconColor =
                        item.status === 'pass' ? '#34d399' : item.status === 'warn' ? '#fbbf24' : '#fb7185';
                      const rowBg =
                        item.status === 'pass'
                          ? 'rgba(16, 185, 129, 0.08)'
                          : item.status === 'warn'
                            ? 'rgba(245, 158, 11, 0.1)'
                            : 'rgba(244, 63, 94, 0.12)';
                      const rowBorder =
                        item.status === 'pass'
                          ? 'rgba(16, 185, 129, 0.24)'
                          : item.status === 'warn'
                            ? 'rgba(245, 158, 11, 0.3)'
                            : 'rgba(244, 63, 94, 0.34)';

                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '8px',
                            padding: '7px 9px',
                            borderRadius: '9px',
                            background: rowBg,
                            border: `1px solid ${rowBorder}`,
                          }}
                        >
                          <span style={{ color: iconColor, flexShrink: 0, marginTop: '1px', display: 'inline-flex' }}>
                            {item.status === 'pass' ? (
                              <CheckCircle2 size={14} />
                            ) : item.status === 'warn' ? (
                              <AlertTriangle size={14} />
                            ) : (
                              <XCircle size={14} />
                            )}
                          </span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '11px', fontWeight: 800, color: '#f1f5f9', lineHeight: 1.25 }}>
                              {item.label}
                            </div>
                            {item.detailLines && item.detailLines.length > 0 ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '3px' }}>
                                {item.detailLines.map((line, lineIdx) => (
                                  <div
                                    key={`${item.id}-line-${lineIdx}`}
                                    style={{
                                      fontSize: '10.5px',
                                      color: '#fecdd3',
                                      lineHeight: 1.35,
                                      overflowWrap: 'anywhere',
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {line}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div
                                style={{
                                  fontSize: '10.5px',
                                  color: '#cbd5e1',
                                  lineHeight: 1.35,
                                  marginTop: '2px',
                                  overflowWrap: 'anywhere',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {item.detail}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {(regValidation.errors.length > 0 || regValidation.warnings.length > 0) && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '5px', flexWrap: 'wrap' }}>
                {regValidation.errors.map((err, idx) => (
                  <span
                    key={`err-${idx}`}
                    title={err}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'flex-start',
                      gap: '5px',
                      maxWidth: '100%',
                      padding: '3px 8px',
                      borderRadius: '10px',
                      fontSize: '10px',
                      fontWeight: 700,
                      lineHeight: 1.35,
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                      background: 'rgba(244, 63, 94, 0.14)',
                      border: '1px solid rgba(244, 63, 94, 0.35)',
                      color: '#fda4af',
                    }}
                  >
                    <AlertTriangle size={10} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{err}</span>
                  </span>
                ))}
                {regValidation.warnings.map((warn, idx) => (
                  <span
                    key={`warn-${idx}`}
                    title={warn}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'flex-start',
                      gap: '5px',
                      maxWidth: '100%',
                      padding: '3px 8px',
                      borderRadius: '10px',
                      fontSize: '10px',
                      fontWeight: 700,
                      lineHeight: 1.35,
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                      background: 'rgba(245, 158, 11, 0.14)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#fcd34d',
                    }}
                  >
                    <AlertTriangle size={10} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{warn}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card team-slots-container">
            {[0, 1, 2, 3, 4, 5].map(slotIdx => {
              const pkmn = currentTeamPokemon[slotIdx];
              const spec = pkmn ? POKEMON_ROSTER.find(s => s.id === pkmn.speciesId) : null;
              const isSelected = selectedSlot?.location === 'TEAM' && selectedSlot.index === slotIdx;
              const isDragging = draggedSlot?.location === 'TEAM' && draggedSlot.index === slotIdx;
              const slotMotionTransition = reducedMotion
                ? { duration: 0.01 }
                : {
                    layout: { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.8 },
                    opacity: { duration: 0.18 },
                    y: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
                    scale: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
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
                      className={`team-slot ${isSelected ? 'selected' : ''} ${isDragging ? 'opacity-50' : ''}`}
                      onClick={() => handleSlotClick('TEAM', slotIdx, pkmn.id)}
                      draggable
                      onDragStart={(e) => handleDragStart(e, 'TEAM', slotIdx, pkmn.id)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, 'TEAM', slotIdx, pkmn.id)}
                      onDragEnd={handleDragEnd}
                    >
                      <img src={spec.spriteUrl} alt={spec.name} className="slot-sprite" draggable={false} />
                      <div className="slot-info" style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                          <div className="slot-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {pkmn.nickname || spec.name}
                          </div>
                          {onTrainPokemon && (
                            <button
                              type="button"
                              title="Train SP & Moves"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTrainPokemon(pkmn.id);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '2px 7px',
                                borderRadius: '6px',
                                fontSize: '10px',
                                fontWeight: 700,
                                background: 'rgba(56, 189, 248, 0.14)',
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                color: '#38bdf8',
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              <Dumbbell size={11} /> Train
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                          {pkmn.ability} · {pkmn.nature}
                        </div>
                        <div className="slot-item" onClick={(e) => e.stopPropagation()}>
                          <ItemSelect
                            value={pkmn.item}
                            onChange={(itemId) => handleItemChange(pkmn.id, 'TEAM', itemId)}
                            takenItemMap={currentTeamPokemon.reduce((acc, teammate) => {
                              if (teammate.id !== pkmn.id && teammate.item && teammate.item !== 'none') {
                                const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                                acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                              }
                              return acc;
                            }, {} as Record<string, string>)}
                            enforceItemClause={true}
                          />
                        </div>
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
                      <span>Empty Slot {slotIdx + 1}</span>
                    </div>
                  </motion.div>
                );
              }
            })}
          </div>
        </div>

        {/* BOX PANE */}
        <div className="box-pane">
          <div className="glass-card flex-1 flex flex-col gap-4">
            <div className="box-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 className="font-bold text-lg">PC Storage ({pcBox.length})</h3>
                <p className="text-xs text-muted">Select or Drag a Pokémon to a team slot to swap.</p>
              </div>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search PC Box..."
                  value={boxSearchQuery}
                  onChange={e => setBoxSearchQuery(e.target.value)}
                  className="input-base"
                  style={{ paddingLeft: '1.75rem', fontSize: '0.75rem', width: '200px' }}
                />
              </div>
            </div>
            
            <div className="box-grid">
              {pcBox.filter(pkmn => {
                if (!boxSearchQuery.trim()) return true;
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const q = boxSearchQuery.toLowerCase();
                return (
                  (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
                  (spec && spec.name.toLowerCase().includes(q)) ||
                  (spec && spec.types.some(t => t.toLowerCase().includes(q)))
                );
              }).map(pkmn => {
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const isSelected = selectedSlot?.location === 'BOX' && selectedSlot.id === pkmn.id;
                const isDragging = draggedSlot?.location === 'BOX' && draggedSlot.id === pkmn.id;

                return (
                  <div 
                    key={pkmn.id} 
                    className={`box-mon ${isSelected ? 'selected' : ''} ${isDragging ? 'opacity-50 scale-95' : ''}`} 
                    onClick={() => handleSlotClick('BOX', undefined, pkmn.id)}
                    draggable
                    onDragStart={(e) => handleDragStart(e, 'BOX', undefined, pkmn.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, 'BOX', undefined, pkmn.id)}
                    onDragEnd={handleDragEnd}
                  >
                    <img src={spec?.spriteUrl} alt={spec?.name} className="box-mon-sprite" draggable={false} />
                    <span className="box-mon-name">{pkmn.nickname || spec?.name}</span>
                    {pkmn.item !== 'none' && <div className="box-mon-item-indicator">•</div>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Action Bar / Inspector */}
          <div className="action-bar glass-panel" style={{ flexWrap: 'wrap', gap: '12px' }}>
            {selectedObject && selectedSpecies ? (
              <>
                <div className="selected-mon-preview" style={{ gap: '12px' }}>
                  <img src={selectedSpecies.spriteUrl} alt={selectedSpecies.name} className="w-12 h-12 object-contain" />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="font-bold">{selectedObject.nickname || selectedSpecies.name}</span>
                      <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: selectedSlot?.location === 'TEAM' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.16)', color: selectedSlot?.location === 'TEAM' ? '#38bdf8' : '#cbd5e1' }}>
                        {selectedSlot?.location === 'TEAM' ? 'In Squad' : 'PC Box'}
                      </span>
                    </div>
                    <div className="text-xs text-muted" style={{ marginTop: '2px' }}>
                      {selectedObject.ability} · {selectedObject.nature} · {(selectedObject.moves || []).slice(0, 4).map((m) => MOVES_DATABASE[m]?.name || m).join(' / ')}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-3" style={{ flexWrap: 'wrap' }}>
                  <div style={{ width: '190px' }}>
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
                      className="btn-primary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', fontSize: '12px' }}
                      onClick={() => onTrainPokemon(selectedObject.id)}
                    >
                      <Dumbbell size={15} /> Train SP & Moves
                    </button>
                  )}
                  
                  {selectedSlot?.location === 'BOX' && (
                    <button className="btn-danger" onClick={() => handleDeleteFromBox(selectedObject.id)}>
                      <Trash2 size={16} /> Delete
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="text-sm text-muted px-2 w-full text-center">
                Select a Pokémon to inspect moves, change held item, or jump to SP & Move Training.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Roster Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            key="boxes-add-modal"
            className="modal-overlay"
            style={{ animation: 'none' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              className="modal-content"
              style={{ animation: 'none' }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 420, damping: 32, mass: 0.85 }
              }
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 className="font-bold text-xl">Add to PC Box — Regulation M-C Roster ({POKEMON_ROSTER.length})</h3>
                    <p className="text-sm text-muted">Select a Pokémon from the official Regulation M-C Dex</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="relative">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                      <input
                        type="text"
                        placeholder="Search name or type..."
                        value={rosterSearchQuery}
                        onChange={e => setRosterSearchQuery(e.target.value)}
                        className="input-base pl-9 w-64"
                      />
                    </div>
                    <button className="btn-ghost" onClick={() => setShowAddModal(false)}>
                      <X size={24} />
                    </button>
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {ROSTER_FILTERS.map((f) => {
                    const active = rosterFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setRosterFilter(f)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 800,
                          background: active ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255,255,255,0.06)',
                          border: `1px solid ${active ? '#38bdf8' : 'rgba(255,255,255,0.12)'}`,
                          color: active ? '#e0f2fe' : '#94a3b8',
                          cursor: 'pointer',
                        }}
                      >
                        {f === 'ALL' ? 'All' : f === 'MEGA' ? '✦ Mega Capable' : f}
                      </button>
                    );
                  })}
                </div>
              </div>
              
              <div className="modal-body box-grid p-2">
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
                    <div className="flex gap-1 mt-1 justify-center w-full">
                      {spec.types.slice(0, 2).map(t => (
                        <span key={t} className={`type-badge type-${t.toLowerCase()} text-[8px] px-1 py-0.5`}>{t}</span>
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
            className="modal-overlay"
            style={{ animation: 'none' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
            onClick={() => setShowShowdownModal(false)}
          >
            <motion.div
              className="modal-content max-w-2xl w-full"
              style={{ animation: 'none' }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
              transition={
                reducedMotion
                  ? { duration: 0.01 }
                  : { type: 'spring', stiffness: 420, damping: 32, mass: 0.85 }
              }
              onClick={(e) => e.stopPropagation()}
            >
            <div className="modal-header">
              <div className="flex items-center gap-3">
                <FileText size={22} className="text-primary" />
                <div>
                  <h3 className="font-bold text-xl">Pokémon Showdown Integration</h3>
                  <p className="text-xs text-muted">Import PokéPastes or export your battle team to Showdown format</p>
                </div>
              </div>
              <button className="btn-ghost" onClick={() => setShowShowdownModal(false)}>
                <X size={24} />
              </button>
            </div>

            {/* Tab switchers */}
            <div className="flex border-b border-white/10 px-6 pt-2 gap-4">
              <button
                className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
                  showdownTab === 'import'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-white'
                }`}
                onClick={() => { setShowdownTab('import'); setImportStatus(null); }}
              >
                <Upload size={16} /> Import Paste
              </button>
              <button
                className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
                  showdownTab === 'export'
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted hover:text-white'
                }`}
                onClick={() => { setShowdownTab('export'); setCopiedExport(false); }}
              >
                <Download size={16} /> Export Team ({currentTeam.name})
              </button>
            </div>

            <div className="modal-body p-6 flex flex-col gap-4">
              {showdownTab === 'import' ? (
                <>
                  <p className="text-xs text-muted">
                    Paste standard Pokémon Showdown export text or PokéPaste below. 
                    EVs will automatically scale to the 0–32 system, moves will be validated, and species outside the 74-mon Regulation M-C roster will be reported.
                  </p>
                  
                  <textarea
                    rows={10}
                    value={showdownPasteInput}
                    onChange={(e) => setShowdownPasteInput(e.target.value)}
                    placeholder={`Rillaboom @ Miracle Seed\nAbility: Grassy Surge\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 Def\nAdamant Nature\n- Grassy Glide\n- Wood Hammer\n- Fake Out\n- Protect\n\nKingambit @ Leftovers\nAbility: Supreme Overlord\nLevel: 50\nEVs: 252 HP / 252 Atk / 4 SpD\nAdamant Nature\n- Sucker Punch\n- Kowtow Cleave\n- Iron Head\n- Swords Dance`}
                    className="input-base font-mono text-xs p-3 leading-relaxed w-full resize-none bg-black/40 border border-white/10 rounded-lg text-slate-200"
                  />

                  {/* Feedback / status banner */}
                  {importStatus && (
                    <div className="flex flex-col gap-2 p-3 rounded-lg text-xs bg-black/30 border border-white/10">
                      {importStatus.successCount !== undefined && importStatus.successCount > 0 && (
                        <div className="text-emerald-400 font-bold flex items-center gap-2">
                          <Check size={16} /> Successfully parsed and imported {importStatus.successCount} Pokémon!
                        </div>
                      )}
                      {importStatus.error && (
                        <div className="text-rose-400 font-bold flex items-center gap-2">
                          <AlertTriangle size={16} /> {importStatus.error}
                        </div>
                      )}
                      {importStatus.skipped && importStatus.skipped.length > 0 && (
                        <div className="text-amber-400 flex flex-col gap-1">
                          <span className="font-bold">Skipped (Not in Regulation M-C Roster):</span>
                          <ul className="list-disc pl-5 text-slate-300">
                            {importStatus.skipped.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {importStatus.warnings && importStatus.warnings.length > 0 && (
                        <div className="text-blue-300 flex flex-col gap-1">
                          <span className="font-bold">Adjustments:</span>
                          <ul className="list-disc pl-5 text-slate-300">
                            {importStatus.warnings.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      className="btn-ghost"
                      onClick={() => setShowShowdownModal(false)}
                    >
                      Close
                    </button>
                    <button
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
                  <p className="text-xs text-muted">
                    This text can be pasted directly into Pokémon Showdown's teambuilder or PokéPaste.
                  </p>

                  <textarea
                    rows={12}
                    readOnly
                    value={exportTeamToShowdown(currentTeamPokemon) || '// No Pokémon in the active team to export.'}
                    className="input-base font-mono text-xs p-3 leading-relaxed w-full resize-none bg-black/40 border border-white/10 rounded-lg text-slate-200"
                  />

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-xs text-muted">
                      {currentTeamPokemon.length} Pokémon exported from "{currentTeam.name}"
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        className="btn-ghost"
                        onClick={() => setShowShowdownModal(false)}
                      >
                        Close
                      </button>
                      <button
                        className="btn-primary flex items-center gap-2"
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
                        {copiedExport ? <Check size={16} /> : <Copy size={16} />}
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

      {/* Track C: Team Synergy & Lv. 50 Speed-Tier Analyzer Slide-Over Drawer */}
      <AnimatePresence>
        {showAnalyzerDrawer && (() => {
          const activeInspectType: PokemonType =
            hoveredType ?? pinnedType ?? synergyAnalysis.defaultInspectType;
          const activeInspectRow =
            synergyAnalysis.rows.find((r) => r.type === activeInspectType) ??
            synergyAnalysis.rows[0];
          const inspectColor = TYPE_COLORS[activeInspectRow.type] || '#94a3b8';

          return (
            <motion.div
              key="team-analyzer-backdrop"
              variants={reducedMotion ? undefined : MODAL_BACKDROP}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={() => setShowAnalyzerDrawer(false)}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1000,
                display: 'flex',
                justifyContent: 'flex-end',
                background: 'rgba(4, 7, 18, 0.72)',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              <motion.aside
                role="dialog"
                aria-modal="true"
                aria-label="Team Synergy and Speed Tiers Analyzer"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: '100%' }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: '100%' }}
                transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: 'min(760px, calc(100vw - 20px))',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  background:
                    'linear-gradient(180deg, rgba(13, 18, 38, 0.96) 0%, rgba(9, 13, 28, 0.98) 100%)',
                  borderLeft: '1px solid rgba(148, 163, 184, 0.24)',
                  boxShadow: '-24px 0 80px rgba(0, 0, 0, 0.78)',
                  backdropFilter: 'blur(24px)',
                  WebkitBackdropFilter: 'blur(24px)',
                  overflow: 'hidden',
                }}
              >
                {/* Drawer Header */}
                <div
                  style={{
                    padding: '18px 22px 14px',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                    background: 'rgba(255, 255, 255, 0.02)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background:
                            'linear-gradient(135deg, rgba(99, 102, 241, 0.28) 0%, rgba(34, 211, 238, 0.22) 100%)',
                          border: '1px solid rgba(56, 189, 248, 0.4)',
                          color: '#38bdf8',
                          flexShrink: 0,
                        }}
                      >
                        <Activity size={18} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3
                          style={{
                            margin: 0,
                            fontSize: '17px',
                            fontWeight: 800,
                            color: '#f8fafc',
                            lineHeight: 1.2,
                          }}
                        >
                          Team Synergy &amp; Speed Tiers
                        </h3>
                        <p
                          style={{
                            margin: '2px 0 0',
                            fontSize: '11.5px',
                            color: '#94a3b8',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {currentTeam.name} · {currentTeamPokemon.length}/6 Active Squad · Regulation Set M-C (Lv. 50)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAnalyzerDrawer(false)}
                      aria-label="Close Team Synergy and Speed Tiers Analyzer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Two-Tab Switcher */}
                  <div
                    role="tablist"
                    aria-label="Team Analyzer Sections"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '6px',
                      padding: '4px',
                      borderRadius: '11px',
                      background: 'rgba(2, 6, 23, 0.55)',
                      border: '1px solid rgba(148, 163, 184, 0.16)',
                    }}
                  >
                    {(
                      [
                        {
                          id: 'synergy' as const,
                          label: '18-Type Defensive Heatmap',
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
                        },
                        {
                          id: 'speed' as const,
                          label: 'Lv. 50 Speed-Tier Ladder',
                          icon: <Gauge size={14} />,
                          badge:
                            speedLadder.fastestSquad !== null ? `${speedLadder.fastestSquad}` : null,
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
                          onClick={() => setAnalyzerTab(tab.id)}
                          style={{
                            position: 'relative',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '7px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: active ? '#f8fafc' : '#94a3b8',
                            fontSize: '12px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            overflow: 'hidden',
                            transition: 'color 0.15s ease',
                          }}
                        >
                          {active && (
                            <motion.span
                              layoutId={reducedMotion ? undefined : 'analyzer-tab-indicator'}
                              transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
                              style={{
                                position: 'absolute',
                                inset: 0,
                                borderRadius: '8px',
                                background:
                                  'linear-gradient(90deg, rgba(99, 102, 241, 0.34) 0%, rgba(34, 211, 238, 0.24) 100%)',
                                border: '1px solid rgba(56, 189, 248, 0.45)',
                              }}
                            />
                          )}
                          <span style={{ position: 'relative', zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            {tab.icon}
                            <span>{tab.label}</span>
                            {tab.badge && (
                              <span
                                style={{
                                  padding: '1px 6px',
                                  borderRadius: '999px',
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  fontVariantNumeric: 'tabular-nums',
                                  background:
                                    tab.id === 'synergy'
                                      ? 'rgba(244, 63, 94, 0.24)'
                                      : 'rgba(56, 189, 248, 0.2)',
                                  color: tab.id === 'synergy' ? '#fda4af' : '#7dd3fc',
                                  border:
                                    tab.id === 'synergy'
                                      ? '1px solid rgba(244, 63, 94, 0.45)'
                                      : '1px solid rgba(56, 189, 248, 0.38)',
                                }}
                              >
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
                <div style={{ flex: 1, overflowY: 'auto', padding: '16px 22px 20px' }}>
                  {analyzerTab === 'synergy' ? (
                    <motion.div
                      key="analyzer-tab-synergy"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.18, ease: GLIDE_EASE }
                      }
                      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
                    >
                      {currentTeamPokemon.length === 0 ? (
                        <div
                          style={{
                            padding: '28px 20px',
                            borderRadius: '14px',
                            background: 'rgba(15, 23, 42, 0.65)',
                            border: '1px dashed rgba(148, 163, 184, 0.28)',
                            textAlign: 'center',
                            color: '#94a3b8',
                            fontSize: '13px',
                          }}
                        >
                          Add Pokémon to your Active Squad to analyze defensive type weaknesses, ability immunities, and coverage gaps.
                        </div>
                      ) : (
                        <>
                          {/* Summary KPI Row + Optional Mega Form Toggle */}
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                              gap: '8px',
                            }}
                          >
                            <div
                              style={{
                                padding: '9px 11px',
                                borderRadius: '10px',
                                background:
                                  synergyAnalysis.criticalTypes.length > 0
                                    ? 'rgba(244, 63, 94, 0.12)'
                                    : 'rgba(16, 185, 129, 0.1)',
                                border: `1px solid ${
                                  synergyAnalysis.criticalTypes.length > 0
                                    ? 'rgba(244, 63, 94, 0.36)'
                                    : 'rgba(16, 185, 129, 0.3)'
                                }`,
                              }}
                            >
                              <div style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                3+ Weak Alerts
                              </div>
                              <div
                                style={{
                                  fontSize: '18px',
                                  fontWeight: 900,
                                  fontVariantNumeric: 'tabular-nums',
                                  color:
                                    synergyAnalysis.criticalTypes.length > 0
                                      ? '#fda4af'
                                      : '#34d399',
                                  marginTop: '2px',
                                }}
                              >
                                {synergyAnalysis.criticalTypes.length}
                              </div>
                            </div>
                            <div
                              style={{
                                padding: '9px 11px',
                                borderRadius: '10px',
                                background: 'rgba(16, 185, 129, 0.1)',
                                border: '1px solid rgba(16, 185, 129, 0.28)',
                              }}
                            >
                              <div style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Well-Covered
                              </div>
                              <div
                                style={{
                                  fontSize: '18px',
                                  fontWeight: 900,
                                  fontVariantNumeric: 'tabular-nums',
                                  color: '#6ee7b7',
                                  marginTop: '2px',
                                }}
                              >
                                {synergyAnalysis.coveredCount} / 18
                              </div>
                            </div>
                            <div
                              style={{
                                padding: '9px 11px',
                                borderRadius: '10px',
                                background:
                                  synergyAnalysis.unresistedAlertCount > 0
                                    ? 'rgba(244, 63, 94, 0.16)'
                                    : 'rgba(15, 23, 42, 0.6)',
                                border: `1px solid ${
                                  synergyAnalysis.unresistedAlertCount > 0
                                    ? 'rgba(244, 63, 94, 0.48)'
                                    : 'rgba(148, 163, 184, 0.2)'
                                }`,
                              }}
                            >
                              <div style={{ fontSize: '10px', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                0-Resist Exposure
                              </div>
                              <div
                                style={{
                                  fontSize: '18px',
                                  fontWeight: 900,
                                  fontVariantNumeric: 'tabular-nums',
                                  color:
                                    synergyAnalysis.unresistedAlertCount > 0
                                      ? '#fb7185'
                                      : '#cbd5e1',
                                  marginTop: '2px',
                                }}
                              >
                                {synergyAnalysis.unresistedAlertCount}
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <span style={{ fontSize: '11px', color: '#94a3b8' }}>
                              Includes defensive ability immunities &amp; modifiers (Levitate, Flash Fire, Thick Fat, Purifying Salt, etc.). Hover or click any type to inspect.
                            </span>
                            {synergyAnalysis.hasMegaCapableInSquad && (
                              <button
                                type="button"
                                onClick={() => setUseMegaTyping((v) => !v)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '4px 10px',
                                  borderRadius: '999px',
                                  fontSize: '10.5px',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  background: useMegaTyping
                                    ? 'rgba(217, 70, 239, 0.24)'
                                    : 'rgba(255, 255, 255, 0.05)',
                                  border: `1px solid ${
                                    useMegaTyping
                                      ? 'rgba(232, 121, 249, 0.6)'
                                      : 'rgba(148, 163, 184, 0.25)'
                                  }`,
                                  color: useMegaTyping ? '#f5d0fe' : '#cbd5e1',
                                }}
                              >
                                <Sparkles size={11} />
                                {useMegaTyping ? 'Mega Typing Active' : 'Preview Mega Typing'}
                              </button>
                            )}
                          </div>

                          {/* 18-Type Heatmap Grid */}
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                              gap: '9px',
                            }}
                          >
                            {synergyAnalysis.rows.map((row) => {
                              const typeHex = TYPE_COLORS[row.type] || '#64748b';
                              const isSelected = activeInspectRow.type === row.type;
                              const isPinned = pinnedType === row.type;

                              const cardBg =
                                row.risk === 'critical'
                                  ? row.isUnresistedCritical
                                    ? 'rgba(244, 63, 94, 0.16)'
                                    : 'rgba(244, 63, 94, 0.1)'
                                  : row.risk === 'covered'
                                    ? 'rgba(16, 185, 129, 0.09)'
                                    : 'rgba(15, 23, 42, 0.58)';
                              const cardBorder = isSelected
                                ? 'rgba(56, 189, 248, 0.72)'
                                : row.risk === 'critical'
                                  ? row.isUnresistedCritical
                                    ? 'rgba(244, 63, 94, 0.62)'
                                    : 'rgba(244, 63, 94, 0.42)'
                                  : row.risk === 'covered'
                                    ? 'rgba(16, 185, 129, 0.34)'
                                    : 'rgba(148, 163, 184, 0.18)';

                              const riskPillStyle: React.CSSProperties =
                                row.risk === 'critical'
                                  ? {
                                      background: 'rgba(244, 63, 94, 0.24)',
                                      border: '1px solid rgba(244, 63, 94, 0.55)',
                                      color: '#fecdd3',
                                    }
                                  : row.risk === 'covered'
                                    ? {
                                        background: 'rgba(16, 185, 129, 0.2)',
                                        border: '1px solid rgba(16, 185, 129, 0.45)',
                                        color: '#6ee7b7',
                                      }
                                    : {
                                        background: 'rgba(148, 163, 184, 0.14)',
                                        border: '1px solid rgba(148, 163, 184, 0.28)',
                                        color: '#cbd5e1',
                                      };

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
                                  style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '7px',
                                    padding: '9px 10px',
                                    borderRadius: '11px',
                                    background: cardBg,
                                    border: `1px solid ${cardBorder}`,
                                    boxShadow: isSelected
                                      ? '0 0 0 2px rgba(56, 189, 248, 0.22)'
                                      : 'none',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    transition:
                                      'border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '6px',
                                      width: '100%',
                                    }}
                                  >
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '2px 7px',
                                        borderRadius: '6px',
                                        fontSize: '10.5px',
                                        fontWeight: 800,
                                        letterSpacing: '0.03em',
                                        background: `${typeHex}2b`,
                                        border: `1px solid ${typeHex}88`,
                                        color: '#f8fafc',
                                      }}
                                    >
                                      <span
                                        style={{
                                          width: '6px',
                                          height: '6px',
                                          borderRadius: '999px',
                                          background: typeHex,
                                        }}
                                      />
                                      {row.type}
                                    </span>
                                    <span
                                      style={{
                                        ...riskPillStyle,
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        fontSize: '9.5px',
                                        fontWeight: 800,
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {row.riskLabel}
                                    </span>
                                  </div>

                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '6px',
                                      fontSize: '11px',
                                      fontVariantNumeric: 'tabular-nums',
                                      width: '100%',
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontWeight: 800,
                                        color: row.weakCount > 0 ? '#fda4af' : '#64748b',
                                      }}
                                    >
                                      Weak: {row.weakCount}
                                      {row.quadWeakCount > 0 ? ` (${row.quadWeakCount}×4×)` : ''}
                                    </span>
                                    <span
                                      style={{
                                        fontWeight: 800,
                                        color: row.resistImmuneCount > 0 ? '#6ee7b7' : '#64748b',
                                      }}
                                    >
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
                  ) : (
                    /* Tab 2: Lv. 50 Speed-Tier Ladder */
                    <motion.div
                      key="analyzer-tab-speed"
                      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reducedMotion
                          ? INSTANT_TRANSITION
                          : { duration: 0.18, ease: GLIDE_EASE }
                      }
                      style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
                    >
                      {/* Interactive Speed Condition Controls */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: 'rgba(15, 23, 42, 0.65)',
                          border: '1px solid rgba(148, 163, 184, 0.18)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setTailwindActive((v) => !v)}
                            aria-pressed={tailwindActive}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '6px 11px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: tailwindActive
                                ? 'rgba(56, 189, 248, 0.24)'
                                : 'rgba(255, 255, 255, 0.05)',
                              border: `1px solid ${
                                tailwindActive
                                  ? 'rgba(56, 189, 248, 0.65)'
                                  : 'rgba(148, 163, 184, 0.24)'
                              }`,
                              color: tailwindActive ? '#e0f2fe' : '#cbd5e1',
                              boxShadow: tailwindActive
                                ? '0 0 16px rgba(56, 189, 248, 0.25)'
                                : 'none',
                              transition:
                                'background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
                            }}
                          >
                            <Wind size={13} color={tailwindActive ? '#38bdf8' : '#94a3b8'} />
                            Tailwind (2×)
                          </button>

                          <button
                            type="button"
                            onClick={() => setTrickRoomActive((v) => !v)}
                            aria-pressed={trickRoomActive}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '6px 11px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 800,
                              cursor: 'pointer',
                              background: trickRoomActive
                                ? 'rgba(168, 85, 247, 0.26)'
                                : 'rgba(255, 255, 255, 0.05)',
                              border: `1px solid ${
                                trickRoomActive
                                  ? 'rgba(192, 132, 252, 0.65)'
                                  : 'rgba(148, 163, 184, 0.24)'
                              }`,
                              color: trickRoomActive ? '#f3e8ff' : '#cbd5e1',
                              boxShadow: trickRoomActive
                                ? '0 0 16px rgba(168, 85, 247, 0.25)'
                                : 'none',
                              transition:
                                'background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
                            }}
                          >
                            <ArrowDownUp size={13} color={trickRoomActive ? '#c084fc' : '#94a3b8'} />
                            Trick Room (Invert)
                          </button>
                        </div>

                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#94a3b8',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {speedLadder.fastestSquad !== null && speedLadder.slowestSquad !== null
                            ? `Squad Range: ${speedLadder.slowestSquad} – ${speedLadder.fastestSquad}`
                            : 'Add Pokémon to compare'}
                        </div>
                      </div>

                      {/* Mode Banner & Legend */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          flexWrap: 'wrap',
                          fontSize: '11px',
                          color: '#94a3b8',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                width: '12px',
                                height: '6px',
                                borderRadius: '999px',
                                background: 'linear-gradient(90deg, #6366f1 0%, #22d3ee 100%)',
                              }}
                            />
                            Your Active Squad (Lv. 50)
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                width: '12px',
                                height: '6px',
                                borderRadius: '999px',
                                background: 'rgba(148, 163, 184, 0.36)',
                              }}
                            />
                            Reg M-C Meta Benchmarks
                          </span>
                        </div>
                        <span style={{ fontWeight: 700, color: trickRoomActive ? '#d8b4fe' : '#7dd3fc' }}>
                          {trickRoomActive ? 'Order: Slowest Moves First' : 'Order: Fastest Moves First'}
                        </span>
                      </div>

                      {/* Horizontal Animated Speed-Tier Ladder */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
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
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '30px 34px minmax(0, 1fr) 54px',
                                alignItems: 'center',
                                gap: '10px',
                                padding: entry.isSquad ? '8px 11px' : '6px 11px',
                                borderRadius: '11px',
                                background: entry.isSquad
                                  ? 'linear-gradient(90deg, rgba(99, 102, 241, 0.16) 0%, rgba(34, 211, 238, 0.09) 100%)'
                                  : 'rgba(15, 23, 42, 0.45)',
                                border: entry.isSquad
                                  ? '1px solid rgba(56, 189, 248, 0.42)'
                                  : '1px solid rgba(148, 163, 184, 0.12)',
                              }}
                            >
                              {/* Rank */}
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 800,
                                  fontVariantNumeric: 'tabular-nums',
                                  color: entry.isSquad ? '#7dd3fc' : '#64748b',
                                  textAlign: 'center',
                                }}
                              >
                                #{rankIdx + 1}
                              </span>

                              {/* Sprite */}
                              {entry.spriteUrl ? (
                                <img
                                  src={entry.spriteUrl}
                                  alt={entry.name}
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    objectFit: 'contain',
                                    opacity: entry.isSquad ? 1 : 0.78,
                                    filter: entry.isSquad
                                      ? 'drop-shadow(0 2px 6px rgba(56, 189, 248, 0.35))'
                                      : 'none',
                                  }}
                                />
                              ) : (
                                <div style={{ width: '32px', height: '32px' }} />
                              )}

                              {/* Name, Badges & Bar */}
                              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontSize: '12px',
                                      fontWeight: entry.isSquad ? 800 : 700,
                                      color: entry.isSquad ? '#f8fafc' : '#cbd5e1',
                                    }}
                                  >
                                    {entry.name}
                                  </span>
                                  {entry.isSquad ? (
                                    <span
                                      style={{
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        fontSize: '9px',
                                        fontWeight: 800,
                                        letterSpacing: '0.04em',
                                        background: 'rgba(56, 189, 248, 0.2)',
                                        border: '1px solid rgba(56, 189, 248, 0.4)',
                                        color: '#7dd3fc',
                                      }}
                                    >
                                      SQUAD
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        fontSize: '9px',
                                        fontWeight: 700,
                                        letterSpacing: '0.04em',
                                        background: 'rgba(148, 163, 184, 0.12)',
                                        color: '#94a3b8',
                                      }}
                                    >
                                      META
                                    </span>
                                  )}
                                  {entry.megaBadge && (
                                    <span
                                      style={{
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        fontSize: '9.5px',
                                        fontWeight: 800,
                                        fontVariantNumeric: 'tabular-nums',
                                        background: 'rgba(217, 70, 239, 0.18)',
                                        border: '1px solid rgba(232, 121, 249, 0.45)',
                                        color: '#f5d0fe',
                                      }}
                                    >
                                      {entry.megaBadge}
                                    </span>
                                  )}
                                  {entry.hasChoiceScarf && (
                                    <span
                                      style={{
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        fontSize: '9.5px',
                                        fontWeight: 800,
                                        background: 'rgba(245, 158, 11, 0.2)',
                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                        color: '#fcd34d',
                                      }}
                                    >
                                      Choice Scarf 1.5×
                                    </span>
                                  )}
                                  {entry.tailwindApplied && (
                                    <span
                                      style={{
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        fontSize: '9.5px',
                                        fontWeight: 800,
                                        background: 'rgba(56, 189, 248, 0.2)',
                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                        color: '#bae6fd',
                                      }}
                                    >
                                      TW 2×
                                    </span>
                                  )}
                                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>
                                    {entry.subtitle}
                                  </span>
                                </div>

                                {/* Animated Speed Bar Track */}
                                <div
                                  style={{
                                    width: '100%',
                                    height: entry.isSquad ? '8px' : '6px',
                                    borderRadius: '999px',
                                    background: 'rgba(2, 6, 23, 0.65)',
                                    overflow: 'hidden',
                                  }}
                                >
                                  <motion.div
                                    initial={reducedMotion ? false : { scaleX: 0 }}
                                    animate={{ scaleX: barScale }}
                                    transition={
                                      reducedMotion
                                        ? INSTANT_TRANSITION
                                        : { duration: 0.3, ease: GLIDE_EASE }
                                    }
                                    style={{
                                      width: '100%',
                                      height: '100%',
                                      borderRadius: '999px',
                                      transformOrigin: 'left center',
                                      background: entry.isSquad
                                        ? 'linear-gradient(90deg, #6366f1 0%, #38bdf8 60%, #22d3ee 100%)'
                                        : 'rgba(148, 163, 184, 0.34)',
                                    }}
                                  />
                                </div>
                              </div>

                              {/* Speed Value */}
                              <div
                                style={{
                                  textAlign: 'right',
                                  fontSize: entry.isSquad ? '16px' : '13.5px',
                                  fontWeight: 900,
                                  fontVariantNumeric: 'tabular-nums',
                                  color: entry.isSquad ? '#38bdf8' : '#94a3b8',
                                }}
                              >
                                {entry.effectiveSpeed}
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Sticky Type Matchup Inspector Tray (Tab 1) */}
                {analyzerTab === 'synergy' && currentTeamPokemon.length > 0 && (
                  <div
                    style={{
                      flexShrink: 0,
                      padding: '13px 22px 16px',
                      borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                      background: 'rgba(7, 11, 24, 0.96)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 800,
                            background: `${inspectColor}33`,
                            border: `1px solid ${inspectColor}aa`,
                            color: '#f8fafc',
                          }}
                        >
                          {activeInspectRow.type} Attacks
                        </span>
                        <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 700 }}>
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
                          style={{
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '10px',
                            fontWeight: 700,
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(148, 163, 184, 0.28)',
                            color: '#cbd5e1',
                            cursor: 'pointer',
                          }}
                        >
                          Unpin
                        </button>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                        gap: '8px',
                      }}
                    >
                      {(
                        [
                          {
                            label: 'Weak',
                            items: activeInspectRow.weak,
                            color: '#fda4af',
                            bg: 'rgba(244, 63, 94, 0.1)',
                            border: 'rgba(244, 63, 94, 0.28)',
                            emptyText: 'No weaknesses',
                          },
                          {
                            label: 'Resistant',
                            items: activeInspectRow.resist,
                            color: '#6ee7b7',
                            bg: 'rgba(16, 185, 129, 0.1)',
                            border: 'rgba(16, 185, 129, 0.28)',
                            emptyText: 'No resists',
                          },
                          {
                            label: 'Immune',
                            items: activeInspectRow.immune,
                            color: '#7dd3fc',
                            bg: 'rgba(56, 189, 248, 0.1)',
                            border: 'rgba(56, 189, 248, 0.28)',
                            emptyText: 'No immunities',
                          },
                        ] as const
                      ).map((bucket) => (
                        <div
                          key={bucket.label}
                          style={{
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: bucket.bg,
                            border: `1px solid ${bucket.border}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px',
                          }}
                        >
                          <div
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em',
                              color: bucket.color,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {bucket.label} ({bucket.items.length})
                          </div>
                          {bucket.items.length === 0 ? (
                            <span style={{ fontSize: '10.5px', color: '#64748b' }}>
                              {bucket.emptyText}
                            </span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                              {bucket.items.map((mon) => (
                                <span
                                  key={`${bucket.label}-${mon.id}`}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '2px 7px 2px 4px',
                                    borderRadius: '999px',
                                    background: 'rgba(2, 6, 23, 0.55)',
                                    border: '1px solid rgba(255, 255, 255, 0.1)',
                                    fontSize: '10.5px',
                                    fontWeight: 700,
                                    color: '#f1f5f9',
                                  }}
                                >
                                  <img
                                    src={mon.spriteUrl}
                                    alt={mon.name}
                                    style={{ width: '18px', height: '18px', objectFit: 'contain' }}
                                  />
                                  <span>{mon.name}</span>
                                  <span
                                    style={{
                                      fontSize: '9.5px',
                                      fontWeight: 800,
                                      color: bucket.color,
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    {formatMultiplier(mon.multiplier)}
                                  </span>
                                  {mon.modifierNote && (
                                    <span style={{ fontSize: '9px', color: '#94a3b8' }}>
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
