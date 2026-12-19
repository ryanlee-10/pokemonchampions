import React, { useState, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { BattleFormat, CustomPokemon, Move, PokemonSpecies, ActivePokemonState, StatBlock } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { MOVES_DATABASE } from '../data/moves';
import { HELD_ITEMS, isItemLockedInRegMC } from '../data/items';
import { NATURES } from '../data/natures';
import { TYPE_COLORS } from '../data/typeColors';
import { calculateAllStats } from '../engine/statCalc';
import { calculateDamageSpread, type CalcFieldConditions, type DamageSpreadResult } from '../engine/damageCalc';
import { GLIDE_EASE, INSTANT_TRANSITION, PUNCH_SPRING, SNAP_SPRING } from '../motion/presets';
import { AnimatedNumber } from '../motion/useAnimatedNumber';
import { useAppStore } from '../app/store';
import '../styles/calculator.css';
import {
  Calculator,
  Swords,
  Shield,
  Users,
  Search,
  Check,
  Plus,
  ArrowLeftRight,
  Zap
} from 'lucide-react';


interface BattleCalculatorProps {
  playerTeam?: CustomPokemon[];
  onBack: () => void;
}

const META_DEFENDER_IDS = [
  'incineroar',
  'kingambit',
  'archaludon',
  'rillaboom',
  'garchomp',
  'basculegion',
  'dragonite',
  'gholdengo',
  'sneasler',
  'volcarona',
  'tyranitar',
  'maushold'
];

type StatKey = keyof StatBlock;

const STAT_DISPLAY_NAMES: Record<StatKey, string> = {
  hp: 'HP',
  attack: 'Atk',
  defense: 'Def',
  spAtk: 'SpA',
  spDef: 'SpD',
  speed: 'Spe'
};

export const BattleCalculator: React.FC<BattleCalculatorProps> = ({ playerTeam = [] }) => {
  const [calcMode, setCalcMode] = useState<'1v1' | 'MULTI'>('1v1');
  const [format, setFormat] = useState<BattleFormat>('Doubles');

  // Attacker state
  const [attackerSpeciesId, setAttackerSpeciesId] = useState<string>(
    playerTeam[0]?.speciesId || 'garchomp'
  );
  const [attackerItem, setAttackerItem] = useState<string>(
    playerTeam[0]?.item && !isItemLockedInRegMC(playerTeam[0].item) ? playerTeam[0].item : 'none'
  );
  const [attackerNature, setAttackerNature] = useState<string>(
    playerTeam[0]?.nature || 'Adamant'
  );
  const [attackerAbility, setAttackerAbility] = useState<string>('Rough Skin');
  const [attackerAtkStage, setAttackerAtkStage] = useState<number>(0);
  const [attackerDefStage, setAttackerDefStage] = useState<number>(0);
  const [attackerSpAtkStage, setAttackerSpAtkStage] = useState<number>(0);
  const [attackerSpDefStage, setAttackerSpDefStage] = useState<number>(0);
  const [attackerStatus, setAttackerStatus] = useState<string>('None');
  const [attackerEvs, setAttackerEvs] = useState<StatBlock>({
    hp: 2,
    attack: 32,
    defense: 0,
    spAtk: 0,
    spDef: 0,
    speed: 32
  });
  const [attackerIvs, setAttackerIvs] = useState<StatBlock>({
    hp: 31,
    attack: 31,
    defense: 31,
    spAtk: 31,
    spDef: 31,
    speed: 31
  });
  const [selectedMoveId, setSelectedMoveId] = useState<string>('earthquake');
  const [customMoveSearch, setCustomMoveSearch] = useState<string>('');
  const [showCustomMovePicker, setShowCustomMovePicker] = useState<boolean>(false);

  // Defender state (1v1)
  const [defenderSpeciesId, setDefenderSpeciesId] = useState<string>('incineroar');
  const [defenderItem, setDefenderItem] = useState<string>('none');
  const [defenderNature, setDefenderNature] = useState<string>('Careful');
  const [defenderAbility, setDefenderAbility] = useState<string>('Intimidate');
  const [defenderAtkStage, setDefenderAtkStage] = useState<number>(0);
  const [defenderDefStage, setDefenderDefStage] = useState<number>(0);
  const [defenderSpAtkStage, setDefenderSpAtkStage] = useState<number>(0);
  const [defenderSpDefStage, setDefenderSpDefStage] = useState<number>(0);
  const [defenderStatus, setDefenderStatus] = useState<string>('None');
  const [defenderEvs, setDefenderEvs] = useState<StatBlock>({
    hp: 32,
    attack: 0,
    defense: 18,
    spAtk: 0,
    spDef: 16,
    speed: 0
  });
  const [defenderIvs, setDefenderIvs] = useState<StatBlock>({
    hp: 31,
    attack: 31,
    defense: 31,
    spAtk: 31,
    spDef: 31,
    speed: 31
  });
  const [swapCount, setSwapCount] = useState<number>(0);

  const prefersReducedMotion = useReducedMotion();
  const settingReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const reducedMotion = Boolean(prefersReducedMotion || settingReducedMotion);

  // Multi-defender selection state
  const [multiDefenderIds, setMultiDefenderIds] = useState<string[]>(META_DEFENDER_IDS);
  const [searchTargetQuery, setSearchTargetQuery] = useState<string>('');
  const [showTargetPicker, setShowTargetPicker] = useState<boolean>(false);

  // Field conditions
  const [field, setField] = useState<CalcFieldConditions>({
    weather: undefined,
    terrain: undefined,
    reflect: false,
    lightScreen: false,
    auroraVeil: false
  });

  // Resolve attacker species and active state
  const attackerSpecies = useMemo(() => {
    return POKEMON_ROSTER.find((s) => s.id === attackerSpeciesId) || POKEMON_ROSTER[0];
  }, [attackerSpeciesId]);

  const defenderSpecies = useMemo(() => {
    return POKEMON_ROSTER.find((s) => s.id === defenderSpeciesId) || POKEMON_ROSTER[1];
  }, [defenderSpeciesId]);

  // Total EVs tally
  const totalAttackerEvs = useMemo(() => {
    return Object.values(attackerEvs).reduce((a, b) => a + b, 0);
  }, [attackerEvs]);

  const totalDefenderEvs = useMemo(() => {
    return Object.values(defenderEvs).reduce((a, b) => a + b, 0);
  }, [defenderEvs]);

  // Construct active attacker
  const attackerActiveState = useMemo<ActivePokemonState>(() => {
    const dummy: CustomPokemon = {
      id: 'attacker_calc',
      speciesId: attackerSpecies.id,
      nickname: attackerSpecies.name,
      level: 50,
      item: attackerItem,
      ability: attackerAbility || attackerSpecies.abilities[0],
      nature: attackerNature,
      evs: attackerEvs,
      moves: attackerSpecies.learnset.slice(0, 4)
    };
    const maxStats = calculateAllStats(dummy, attackerSpecies, attackerIvs);
    return {
      instanceId: 'attacker_calc',
      species: attackerSpecies,
      nickname: attackerSpecies.name,
      level: 50,
      item: attackerItem,
      ability: attackerAbility || attackerSpecies.abilities[0],
      maxStats,
      currentHp: maxStats.hp,
      status: attackerStatus === 'Burn' ? 'Burn' : attackerStatus === 'Paralysis' ? 'Paralysis' : undefined,
      statStages: {
        attack: attackerAtkStage,
        defense: attackerDefStage,
        spAtk: attackerSpAtkStage,
        spDef: attackerSpDefStage,
        speed: 0,
        accuracy: 0,
        evasion: 0
      },
      moves: [],
      isFainted: false
    };
  }, [attackerSpecies, attackerItem, attackerNature, attackerAbility, attackerAtkStage, attackerDefStage, attackerSpAtkStage, attackerSpDefStage, attackerStatus, attackerEvs, attackerIvs]);

  // Construct active defender
  const defenderActiveState = useMemo<ActivePokemonState>(() => {
    const dummy: CustomPokemon = {
      id: `def_${defenderSpecies.id}`,
      speciesId: defenderSpecies.id,
      nickname: defenderSpecies.name,
      level: 50,
      item: defenderItem,
      ability: defenderAbility || defenderSpecies.abilities[0],
      nature: defenderNature,
      evs: defenderEvs,
      moves: defenderSpecies.learnset.slice(0, 4)
    };
    const maxStats = calculateAllStats(dummy, defenderSpecies, defenderIvs);
    return {
      instanceId: `def_${defenderSpecies.id}`,
      species: defenderSpecies,
      nickname: defenderSpecies.name,
      level: 50,
      item: defenderItem,
      ability: defenderAbility || defenderSpecies.abilities[0],
      maxStats,
      currentHp: maxStats.hp,
      status: defenderStatus === 'Burn' ? 'Burn' : defenderStatus === 'Paralysis' ? 'Paralysis' : undefined,
      statStages: {
        attack: defenderAtkStage,
        defense: defenderDefStage,
        spAtk: defenderSpAtkStage,
        spDef: defenderSpDefStage,
        speed: 0,
        accuracy: 0,
        evasion: 0
      },
      moves: [],
      isFainted: false
    };
  }, [defenderSpecies, defenderItem, defenderNature, defenderAbility, defenderAtkStage, defenderDefStage, defenderSpAtkStage, defenderSpDefStage, defenderStatus, defenderEvs, defenderIvs]);

  // Active Move
  const activeMove = useMemo<Move>(() => {
    return MOVES_DATABASE[selectedMoveId] || MOVES_DATABASE['earthquake'];
  }, [selectedMoveId]);

  // 1v1 Result
  const singleCalcResult = useMemo<DamageSpreadResult>(() => {
    return calculateDamageSpread(attackerActiveState, defenderActiveState, activeMove, format, field);
  }, [attackerActiveState, defenderActiveState, activeMove, format, field]);

  // Moveset results for 1v1
  const attackerMovesetResults = useMemo(() => {
    const movesToCalc = Array.from(new Set([...attackerSpecies.learnset, selectedMoveId]));
    return movesToCalc.map((mId) => {
      const mObj = MOVES_DATABASE[mId];
      if (!mObj) return null;
      const res = calculateDamageSpread(attackerActiveState, defenderActiveState, mObj, format, field);
      return { move: mObj, result: res };
    }).filter(Boolean) as { move: Move; result: DamageSpreadResult }[];
  }, [attackerActiveState, defenderActiveState, attackerSpecies, selectedMoveId, format, field]);

  // Multi-defender benchmark results (testing attacker against multiple defenders)
  const multiBenchmarkResults = useMemo(() => {
    return multiDefenderIds.map((specId) => {
      const spec = POKEMON_ROSTER.find((s) => s.id === specId);
      if (!spec) return null;
      // Build standard defender
      const dummy: CustomPokemon = {
        id: `bench_${spec.id}`,
        speciesId: spec.id,
        nickname: spec.name,
        level: 50,
        item: 'none',
        ability: spec.abilities[0],
        nature: 'Careful',
        evs: { hp: 32, attack: 0, defense: 17, spAtk: 0, spDef: 17, speed: 0 },
        moves: spec.learnset.slice(0, 4)
      };
      const maxStats = calculateAllStats(dummy, spec);
      const defState: ActivePokemonState = {
        instanceId: `bench_${spec.id}`,
        species: spec,
        nickname: spec.name,
        level: 50,
        item: 'none',
        ability: spec.abilities[0],
        maxStats,
        currentHp: maxStats.hp,
        statStages: { attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0, accuracy: 0, evasion: 0 },
        moves: [],
        isFainted: false
      };
      const res = calculateDamageSpread(attackerActiveState, defState, activeMove, format, field);
      return {
        species: spec,
        defenderState: defState,
        result: res
      };
    }).filter(Boolean) as { species: PokemonSpecies; defenderState: ActivePokemonState; result: DamageSpreadResult }[];
  }, [multiDefenderIds, attackerActiveState, activeMove, format, field]);

  const filteredMultiResults = useMemo(() => {
    if (!searchTargetQuery.trim()) return multiBenchmarkResults;
    const q = searchTargetQuery.toLowerCase();
    return multiBenchmarkResults.filter((r) => r.species.name.toLowerCase().includes(q));
  }, [multiBenchmarkResults, searchTargetQuery]);

  // SP handlers (0-32 per stat, max 66 total)
  const handleSetAttackerEv = (stat: StatKey, value: number) => {
    const clamped = Math.min(32, Math.max(0, Math.round(value)));
    setAttackerEvs((prev) => {
      const others = Object.entries(prev).reduce((sum, [k, v]) => (k === stat ? sum : sum + v), 0);
      const allowed = Math.min(clamped, Math.max(0, 66 - others));
      return { ...prev, [stat]: allowed };
    });
  };

  const handleSetDefenderEv = (stat: StatKey, value: number) => {
    const clamped = Math.min(32, Math.max(0, Math.round(value)));
    setDefenderEvs((prev) => {
      const others = Object.entries(prev).reduce((sum, [k, v]) => (k === stat ? sum : sum + v), 0);
      const allowed = Math.min(clamped, Math.max(0, 66 - others));
      return { ...prev, [stat]: allowed };
    });
  };

  // Swap attacker and defender (species, item, ability, nature, EVs/SP, IVs, status, and stat boosts)
  const handleSwapPokemon = () => {
    const prevAttackerId = attackerSpeciesId;
    const prevAttackerItem = attackerItem;
    const prevAttackerNature = attackerNature;
    const prevAttackerAbility = attackerAbility;
    const prevAttackerEvs = attackerEvs;
    const prevAttackerIvs = attackerIvs;
    const prevAttackerStatus = attackerStatus;
    const prevAttackerAtkStage = attackerAtkStage;
    const prevAttackerDefStage = attackerDefStage;
    const prevAttackerSpAtkStage = attackerSpAtkStage;
    const prevAttackerSpDefStage = attackerSpDefStage;

    setAttackerSpeciesId(defenderSpeciesId);
    setAttackerItem(defenderItem);
    setAttackerNature(defenderNature);
    setAttackerAbility(defenderAbility);
    setAttackerEvs(defenderEvs);
    setAttackerIvs(defenderIvs);
    setAttackerStatus(defenderStatus);
    setAttackerAtkStage(defenderAtkStage);
    setAttackerDefStage(defenderDefStage);
    setAttackerSpAtkStage(defenderSpAtkStage);
    setAttackerSpDefStage(defenderSpDefStage);

    setDefenderSpeciesId(prevAttackerId);
    setDefenderItem(prevAttackerItem);
    setDefenderNature(prevAttackerNature);
    setDefenderAbility(prevAttackerAbility);
    setDefenderEvs(prevAttackerEvs);
    setDefenderIvs(prevAttackerIvs);
    setDefenderStatus(prevAttackerStatus);
    setDefenderAtkStage(prevAttackerAtkStage);
    setDefenderDefStage(prevAttackerDefStage);
    setDefenderSpAtkStage(prevAttackerSpAtkStage);
    setDefenderSpDefStage(prevAttackerSpDefStage);

    setSwapCount((c) => c + 1);

    const newSpec = POKEMON_ROSTER.find((s) => s.id === defenderSpeciesId);
    if (newSpec && newSpec.learnset.length > 0) {
      setSelectedMoveId(newSpec.learnset[0]);
    }
  };

  const getVerdictTier = (verdict: string): 'ohko' | 'chance' | '2hko' | '3hko' | 'immune' | 'chip' => {
    if (verdict.includes('Guaranteed OHKO')) return 'ohko';
    if (verdict.includes('chance to OHKO')) return 'chance';
    if (verdict.includes('2HKO')) return '2hko';
    if (verdict.includes('3HKO')) return '3hko';
    if (verdict.includes('Immune') || verdict.includes('0%')) return 'immune';
    return 'chip';
  };

  // Remaining HP after damage & 16-Roll Damage Gauge metrics
  const defMaxHp = defenderActiveState.maxStats.hp;
  const remMinHp = Math.max(0, defMaxHp - singleCalcResult.maxDamage);
  const remMaxHp = Math.max(0, defMaxHp - singleCalcResult.minDamage);
  const remMinPct = Number(((remMinHp / defMaxHp) * 100).toFixed(1));
  const remMaxPct = Number(((remMaxHp / defMaxHp) * 100).toFixed(1));

  const minDamagePctClamped = Math.max(0, Math.min(100, singleCalcResult.minPercent));
  const maxDamagePctClamped = Math.max(0, Math.min(100, singleCalcResult.maxPercent));
  const damageSpreadWidthPct = Math.max(0, maxDamagePctClamped - minDamagePctClamped);
  const koRollCount = singleCalcResult.rolls.filter((r) => r >= defMaxHp).length;
  const gaugeTransition = reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING;
  const hpBarTransition = reducedMotion
    ? INSTANT_TRANSITION
    : { duration: 0.28, ease: GLIDE_EASE };

  const gaugeTone: 'ohko' | '2hko' | 'safe' =
    singleCalcResult.maxPercent >= 100 ? 'ohko' : singleCalcResult.maxPercent >= 50 ? '2hko' : 'safe';
  const gaugeTierLabel =
    gaugeTone === 'ohko'
      ? koRollCount === 16
        ? 'OHKO Guaranteed (16/16)'
        : `OHKO Range (${koRollCount}/16)`
      : gaugeTone === '2hko'
        ? singleCalcResult.minPercent >= 50
          ? '2HKO Guaranteed'
          : '2HKO Threshold'
        : singleCalcResult.maxDamage === 0
          ? 'No Damage'
          : '3HKO+ Range';

  const verdictTier = getVerdictTier(singleCalcResult.koVerdict);
  const isGuaranteedOhko = singleCalcResult.koVerdict === 'Guaranteed OHKO';
  const hpRemBand = remMaxPct <= 0 ? 'zero' : remMaxPct < 25 ? 'low' : remMaxPct < 50 ? 'mid' : 'ok';

  return (
    <div className="calc-root">
      {/* Top Header */}
      <div className="calc-topbar">
        <div className="calc-title-group">
          <Calculator size={20} className="calc-title-icon" />
          <h2 className="calc-title">Regulation M-C Damage Calculator</h2>
        </div>

        <div className="calc-topbar-controls">
          <div className="calc-mode-tabs">
            {(
              [
                { id: '1v1' as const, label: '1v1 SP Matchup Lab', icon: <Swords size={14} /> },
                { id: 'MULTI' as const, label: 'Multi-Target Benchmark', icon: <Users size={14} /> },
              ] as const
            ).map((modeTab) => {
              const active = calcMode === modeTab.id;
              return (
                <button
                  key={modeTab.id}
                  type="button"
                  onClick={() => setCalcMode(modeTab.id)}
                  className={`calc-mode-tab ${active ? 'active' : ''}`}
                >
                  {active && (
                    <motion.span
                      layoutId={reducedMotion ? undefined : 'calc-mode-pill'}
                      transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
                      className="calc-mode-pill"
                    />
                  )}
                  <span className="calc-mode-tab-inner">
                    {modeTab.icon}
                    <span>{modeTab.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="calc-action-btn is-swap"
            onClick={handleSwapPokemon}
            title="Swap species, item, ability, nature, SP, IVs, status, and stat boosts between Attacker and Defender"
          >
            <motion.span
              animate={{ rotate: swapCount * 180 }}
              transition={reducedMotion ? INSTANT_TRANSITION : SNAP_SPRING}
              className="calc-swap-icon"
            >
              <ArrowLeftRight size={14} />
            </motion.span>
            Swap Attacker ↔ Defender
          </button>

          <button
            type="button"
            className="calc-action-btn tnum"
            onClick={() => setFormat(format === 'Doubles' ? 'Singles' : 'Doubles')}
          >
            {format} ({format === 'Doubles' ? 'Spread 0.75x' : '1.0x'})
          </button>
        </div>
      </div>

      {/* Main 1v1 View */}
      {calcMode === '1v1' && (
        <div className="calc-workspace">
          {/* STICKY BROADCAST VERDICT BAR */}
          <div className={`calc-sticky-verdict ${isGuaranteedOhko ? 'is-ohko' : ''}`}>
            <div className="calc-verdict-top">
              <div className="calc-matchup-meta">
                <span className="calc-eyebrow">Damage Calculation · {format}</span>
                <h3 className="calc-matchup-headline">
                  {attackerSpecies.name}’s {activeMove.name}
                </h3>
                <p className="calc-matchup-sub tnum">
                  vs. {defenderSpecies.name} ({defenderEvs.hp} HP / {defenderEvs.defense} Def / {defenderEvs.spDef} SpD SP)
                </p>
              </div>

              <div className="calc-readout-group">
                <div className="calc-readout-numbers tnum">
                  <div className="calc-dmg-range">
                    <AnimatedNumber value={singleCalcResult.minDamage} /> – <AnimatedNumber value={singleCalcResult.maxDamage} />
                  </div>
                  <div className="calc-pct-range">
                    (<AnimatedNumber value={singleCalcResult.minPercent} decimals={1} suffix="%" /> – <AnimatedNumber value={singleCalcResult.maxPercent} decimals={1} suffix="%" />)
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  <motion.span
                    key={singleCalcResult.koVerdict}
                    className={`calc-verdict-pill tier-${verdictTier}`}
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                    transition={reducedMotion ? INSTANT_TRANSITION : PUNCH_SPRING}
                  >
                    {singleCalcResult.koVerdict}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>

            {/* Live Animated 16-Roll Damage Gauge */}
            <div className="calc-gauge-box">
              <div className="calc-gauge-head">
                <div className="calc-gauge-labels">
                  <span className="calc-gauge-title">16-Roll Damage Gauge</span>
                  <span className={`calc-tier-pill tone-${gaugeTone} tnum`}>
                    {gaugeTierLabel}
                  </span>
                </div>
                <span className={`calc-gauge-pct-summary tone-${gaugeTone} tnum`}>
                  {singleCalcResult.minPercent.toFixed(1)}% – {singleCalcResult.maxPercent.toFixed(1)}%
                </span>
              </div>

              <div className="calc-gauge-track">
                <div className="calc-gauge-tick" aria-hidden="true" />
                <motion.div
                  initial={false}
                  animate={{ width: `${minDamagePctClamped}%` }}
                  transition={gaugeTransition}
                  className={`calc-gauge-fill tone-${gaugeTone}`}
                />
                <motion.div
                  initial={false}
                  animate={{
                    left: `${minDamagePctClamped}%`,
                    width: `${damageSpreadWidthPct}%`,
                  }}
                  transition={gaugeTransition}
                  className={`calc-gauge-spread tone-${gaugeTone} ${damageSpreadWidthPct > 0.5 ? 'has-band' : ''}`}
                />
              </div>

              <div className="calc-gauge-scale tnum">
                <span>0%</span>
                <span>50% (2HKO)</span>
                <span>100% (OHKO)</span>
              </div>
            </div>
          </div>

          {/* TELEMETRY GRID: HP Impact & Rolls + Conditions & Learnset */}
          <div className="calc-telemetry-grid">
            <div className="calc-panel">
              {/* Defender HP Interactive Bar Gauge */}
              <div className="calc-subcard">
                <div className="calc-row-between">
                  <span className="calc-section-label">Defender HP Impact</span>
                  <span className="calc-mono-muted tnum">{defMaxHp} Max HP</span>
                </div>

                <div className="calc-hp-track">
                  <motion.div
                    initial={false}
                    animate={{ width: `${Math.max(0, Math.min(100, remMaxPct))}%` }}
                    transition={hpBarTransition}
                    className={`calc-hp-rem ${hpRemBand}`}
                  />
                  <motion.div
                    initial={false}
                    animate={{
                      left: `${Math.max(0, Math.min(100, remMinPct))}%`,
                      width: `${Math.max(0, Math.min(100, remMaxPct - remMinPct))}%`,
                    }}
                    transition={hpBarTransition}
                    className="calc-hp-chunk"
                  />
                </div>

                <div className="calc-row-between">
                  <span className="calc-mono-muted">Remaining after hit:</span>
                  <span className="calc-mono-gold tnum">
                    {remMinHp} – {remMaxHp} HP ({remMinPct}% – {remMaxPct}%)
                  </span>
                </div>
              </div>

              {/* 16 Discrete Damage Rolls */}
              <div className="calc-subcard">
                <div className="calc-row-between">
                  <span className="calc-section-label">16 Discrete Damage Rolls</span>
                  <span className="calc-ko-hint">Emerald = KOs Target</span>
                </div>
                <div className="calc-rolls-grid">
                  {singleCalcResult.rolls.map((roll, idx) => {
                    const isKo = roll >= defMaxHp;
                    return (
                      <div key={idx} className={`calc-roll-cell tnum ${isKo ? 'is-ko' : ''}`}>
                        {roll}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="calc-panel">
              {/* Environmental / Field Conditions */}
              <div className="calc-subcard">
                <span className="calc-section-label">Battle Conditions &amp; Weather</span>
                <div className="calc-cond-row">
                  {(['None', 'Sun', 'Rain', 'Sandstorm', 'Snow'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setField({ ...field, weather: w === 'None' ? undefined : w })}
                      className={`calc-cond-btn ${
                        field.weather === w || (!field.weather && w === 'None') ? 'active-signal' : ''
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>

                <div className="calc-cond-row">
                  {(['None', 'Electric', 'Grassy', 'Psychic', 'Misty'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setField({ ...field, terrain: t === 'None' ? undefined : t })}
                      className={`calc-cond-btn ${
                        field.terrain === t || (!field.terrain && t === 'None') ? 'active-emerald' : ''
                      }`}
                    >
                      {t} Terrain
                    </button>
                  ))}
                </div>

                <div className="calc-cond-row">
                  <button
                    type="button"
                    onClick={() => setField({ ...field, reflect: !field.reflect })}
                    className={`calc-cond-btn flex-one ${field.reflect ? 'active-gold' : ''}`}
                  >
                    Reflect
                  </button>
                  <button
                    type="button"
                    onClick={() => setField({ ...field, lightScreen: !field.lightScreen })}
                    className={`calc-cond-btn flex-one ${field.lightScreen ? 'active-signal' : ''}`}
                  >
                    Light Screen
                  </button>
                  <button
                    type="button"
                    onClick={() => setField({ ...field, auroraVeil: !field.auroraVeil })}
                    className={`calc-cond-btn flex-one ${field.auroraVeil ? 'active-signal' : ''}`}
                  >
                    Aurora Veil
                  </button>
                </div>
              </div>

              {/* Other moves comparison */}
              <div className="calc-subcard">
                <span className="calc-section-label">All Learnset Attacks vs. this Spread</span>
                <div className="calc-learnset-list">
                  {attackerMovesetResults.map(({ move, result }) => (
                    <button
                      key={move.id}
                      type="button"
                      onClick={() => setSelectedMoveId(move.id)}
                      className={`calc-learnset-item ${selectedMoveId === move.id ? 'active' : ''}`}
                    >
                      <div>
                        <div className="calc-learnset-name">{move.name}</div>
                        <div className="calc-learnset-meta">{move.type} · {move.category}</div>
                      </div>
                      <div>
                        <div className="calc-learnset-pct tnum">
                          {result.minPercent}% – {result.maxPercent}%
                        </div>
                        <div className={`calc-verdict-text tier-${getVerdictTier(result.koVerdict)}`}>
                          {result.koVerdict}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ATTACKER & DEFENDER BUILDERS */}
          <div className="calc-builders-grid">
            {/* LEFT: Attacker Column */}
            <div className="calc-side-card">
              <div className="calc-side-head">
                <h3 className="calc-side-title offense">
                  <Swords size={16} /> Attacker (Offense)
                </h3>
                {playerTeam.length > 0 && (
                  <select
                    className="calc-team-select"
                    onChange={(e) => {
                      const picked = playerTeam.find((p) => p.id === e.target.value);
                      if (picked) {
                        setAttackerSpeciesId(picked.speciesId);
                        setAttackerItem(isItemLockedInRegMC(picked.item) ? 'none' : picked.item);
                        setAttackerNature(picked.nature);
                        setAttackerAbility(picked.ability);
                        setAttackerEvs({
                          hp: picked.evs.hp > 32 ? Math.round((picked.evs.hp / 252) * 32) : picked.evs.hp,
                          attack: picked.evs.attack > 32 ? Math.round((picked.evs.attack / 252) * 32) : picked.evs.attack,
                          defense: picked.evs.defense > 32 ? Math.round((picked.evs.defense / 252) * 32) : picked.evs.defense,
                          spAtk: picked.evs.spAtk > 32 ? Math.round((picked.evs.spAtk / 252) * 32) : picked.evs.spAtk,
                          spDef: picked.evs.spDef > 32 ? Math.round((picked.evs.spDef / 252) * 32) : picked.evs.spDef,
                          speed: picked.evs.speed > 32 ? Math.round((picked.evs.speed / 252) * 32) : picked.evs.speed
                        });
                      }
                    }}
                  >
                    <option value="">Load from Team...</option>
                    {playerTeam.map((p) => (
                      <option key={p.id} value={p.id}>{p.nickname}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Species Select & Types */}
              <div className="calc-species-row">
                <img src={attackerSpecies.spriteUrl} alt={attackerSpecies.name} className="calc-species-sprite" />
                <div className="calc-species-meta">
                  <select
                    className="calc-select"
                    value={attackerSpeciesId}
                    onChange={(e) => {
                      setAttackerSpeciesId(e.target.value);
                      const spec = POKEMON_ROSTER.find((s) => s.id === e.target.value);
                      if (spec) {
                        setAttackerAbility(spec.abilities[0]);
                        if (spec.learnset.length > 0) setSelectedMoveId(spec.learnset[0]);
                      }
                    }}
                  >
                    {POKEMON_ROSTER.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <div className="calc-type-row">
                    {attackerSpecies.types.map((t) => (
                      <span key={t} className={`type-tag type-${t.toLowerCase()} calc-compact-type`}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Nature, Ability, Item, Status */}
              <div className="calc-field-grid">
                <div>
                  <label className="calc-field-label">Held Item</label>
                  <select
                    className="calc-select-sm"
                    value={attackerItem}
                    onChange={(e) => {
                      if (!isItemLockedInRegMC(e.target.value)) {
                        setAttackerItem(e.target.value);
                      }
                    }}
                  >
                    {HELD_ITEMS.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        disabled={Boolean(item.lockedInRegMC)}
                      >
                        {item.lockedInRegMC ? `${item.name} (Locked · Reg M-C)` : item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Nature</label>
                  <select
                    className="calc-select-sm"
                    value={attackerNature}
                    onChange={(e) => setAttackerNature(e.target.value)}
                  >
                    {NATURES.map((n) => (
                      <option key={n.name} value={n.name}>
                        {n.name} {n.plus && n.minus ? `(+${STAT_DISPLAY_NAMES[n.plus]}, -${STAT_DISPLAY_NAMES[n.minus]})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Ability</label>
                  <select
                    className="calc-select-sm"
                    value={attackerAbility}
                    onChange={(e) => setAttackerAbility(e.target.value)}
                  >
                    {attackerSpecies.abilities.map((ab) => (
                      <option key={ab} value={ab}>{ab}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Status</label>
                  <select
                    className="calc-select-sm"
                    value={attackerStatus}
                    onChange={(e) => setAttackerStatus(e.target.value)}
                  >
                    <option value="None">Healthy</option>
                    <option value="Burn">Burned (0.5x Phys Atk)</option>
                    <option value="Paralysis">Paralyzed (0.5x Spe)</option>
                  </select>
                </div>
              </div>

              {/* Stat Stage Boosts */}
              <div className="calc-subcard">
                <span className="calc-section-label">Attacker Stat Boosts</span>
                <div className="calc-boost-grid">
                  {(
                    [
                      { label: 'Atk Stage', val: attackerAtkStage, set: setAttackerAtkStage },
                      { label: 'SpA Stage', val: attackerSpAtkStage, set: setAttackerSpAtkStage },
                      { label: 'Def Stage', val: attackerDefStage, set: setAttackerDefStage },
                      { label: 'SpD Stage', val: attackerSpDefStage, set: setAttackerSpDefStage },
                    ] as const
                  ).map((stage) => (
                    <div key={stage.label}>
                      <div className="calc-boost-head">
                        <span>{stage.label}</span>
                        <span className={`calc-boost-val tnum ${stage.val > 0 ? 'pos' : stage.val < 0 ? 'neg' : 'zero'}`}>
                          {stage.val > 0 ? `+${stage.val}` : stage.val}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        value={stage.val}
                        onChange={(e) => stage.set(Number(e.target.value))}
                        className="calc-range"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 6-STAT SP SLIDERS */}
              <div className="calc-sp-section">
                <div className="calc-row-between">
                  <span className="calc-sp-title offense">
                    <Zap size={14} /> Stat Points (0–32 SP)
                  </span>
                  <span className={`calc-sp-cap tnum ${totalAttackerEvs > 66 ? 'over' : ''}`}>
                    {totalAttackerEvs}/66 SP
                  </span>
                </div>

                <div className="calc-presets">
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setAttackerEvs({ hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 })}
                  >
                    32 Atk / Spe
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setAttackerEvs({ hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 })}
                  >
                    32 SpA / Spe
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setAttackerEvs({ hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 })}
                  >
                    32 HP / Atk
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setAttackerEvs({ hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 })}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className={`calc-preset-btn ${attackerIvs.speed === 0 ? 'active' : ''}`}
                    onClick={() => setAttackerIvs((prev) => ({ ...prev, speed: prev.speed === 0 ? 31 : 0 }))}
                    title="Toggle 0 Speed IV for Trick Room"
                  >
                    {attackerIvs.speed === 0 ? '0 Spe IV' : '31 Spe IV'}
                  </button>
                  <button
                    type="button"
                    className={`calc-preset-btn ${attackerIvs.attack === 0 ? 'active' : ''}`}
                    onClick={() => setAttackerIvs((prev) => ({ ...prev, attack: prev.attack === 0 ? 31 : 0 }))}
                    title="Toggle 0 Atk IV for Foul Play / confusion"
                  >
                    {attackerIvs.attack === 0 ? '0 Atk IV' : '31 Atk IV'}
                  </button>
                </div>

                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatKey[]).map((stat) => (
                  <div key={stat} className="calc-sp-slider-row">
                    <span className="calc-sp-stat-label">{STAT_DISPLAY_NAMES[stat]}</span>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      step={1}
                      value={attackerEvs[stat]}
                      onChange={(e) => handleSetAttackerEv(stat, Number(e.target.value))}
                      className="calc-range"
                    />
                    <input
                      type="number"
                      min={0}
                      max={32}
                      step={1}
                      value={attackerEvs[stat]}
                      onChange={(e) => handleSetAttackerEv(stat, Number(e.target.value))}
                      className="calc-sp-num"
                    />
                    <div className="calc-stat-final offense tnum">
                      {attackerActiveState.maxStats[stat]}
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Stat Readout */}
              <div className="calc-stat-strip">
                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatKey[]).map((stat) => (
                  <div key={stat} className="calc-stat-chip">
                    <span className="calc-stat-chip-name">{STAT_DISPLAY_NAMES[stat]}</span>
                    <span className="calc-stat-chip-val tnum">{attackerActiveState.maxStats[stat]}</span>
                  </div>
                ))}
              </div>

              {/* Attack Selection */}
              <div className="calc-attack-section">
                <div className="calc-row-between">
                  <span className="calc-section-label">Select Attack</span>
                  <button
                    type="button"
                    className="calc-link-btn"
                    onClick={() => setShowCustomMovePicker(!showCustomMovePicker)}
                  >
                    {showCustomMovePicker ? 'Show Learnset' : 'Search All Moves'}
                  </button>
                </div>

                {showCustomMovePicker ? (
                  <div className="calc-move-search-box">
                    <input
                      type="text"
                      placeholder="Search 194 moves database..."
                      value={customMoveSearch}
                      onChange={(e) => setCustomMoveSearch(e.target.value)}
                      className="calc-select-sm"
                    />
                    <div className="calc-move-search-list">
                      {Object.values(MOVES_DATABASE)
                        .filter((m) => m.name.toLowerCase().includes(customMoveSearch.toLowerCase()))
                        .slice(0, 15)
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedMoveId(m.id);
                              setShowCustomMovePicker(false);
                            }}
                            className={`calc-move-search-btn ${selectedMoveId === m.id ? 'active' : ''}`}
                          >
                            <span className="calc-learnset-name">{m.name}</span>
                            <span className="calc-learnset-meta tnum">{m.type} · {m.power || 0} BP</span>
                          </button>
                        ))}
                    </div>
                  </div>
                ) : (
                  <div className="calc-move-grid">
                    {attackerSpecies.learnset.map((mId) => {
                      const mObj = MOVES_DATABASE[mId];
                      if (!mObj) return null;
                      const isSelected = selectedMoveId === mId;
                      return (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => setSelectedMoveId(mId)}
                          className={`calc-move-btn ${isSelected ? 'selected' : ''}`}
                          style={{ ['--tc' as string]: TYPE_COLORS[mObj.type] || '#38bdf8' }}
                        >
                          <div className="calc-move-name">{mObj.name}</div>
                          <div className="calc-move-meta tnum">
                            <span className={`type-tag type-${mObj.type.toLowerCase()} calc-compact-type`}>
                              {mObj.type}
                            </span>
                            <span>{mObj.power ? `${mObj.power} BP` : 'Status'}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Defender Column */}
            <div className="calc-side-card">
              <div className="calc-side-head">
                <h3 className="calc-side-title defense">
                  <Shield size={16} /> Defender (Target)
                </h3>
                <div className="calc-quick-targets">
                  {(['incineroar', 'archaludon', 'kingambit'] as const).map((quickId) => (
                    <button
                      key={quickId}
                      type="button"
                      className="calc-mini-chip"
                      onClick={() => {
                        setDefenderSpeciesId(quickId);
                        const s = POKEMON_ROSTER.find(p => p.id === quickId);
                        if (s) setDefenderAbility(s.abilities[0]);
                      }}
                    >
                      {quickId}
                    </button>
                  ))}
                </div>
              </div>

              {/* Defender Species Select & Types */}
              <div className="calc-species-row">
                <img src={defenderSpecies.spriteUrl} alt={defenderSpecies.name} className="calc-species-sprite" />
                <div className="calc-species-meta">
                  <select
                    className="calc-select"
                    value={defenderSpeciesId}
                    onChange={(e) => {
                      setDefenderSpeciesId(e.target.value);
                      const spec = POKEMON_ROSTER.find((s) => s.id === e.target.value);
                      if (spec) setDefenderAbility(spec.abilities[0]);
                    }}
                  >
                    {POKEMON_ROSTER.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <div className="calc-type-row">
                    {defenderSpecies.types.map((t) => (
                      <span key={t} className={`type-tag type-${t.toLowerCase()} calc-compact-type`}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Defender Config: Nature, Ability, Item, Status */}
              <div className="calc-field-grid">
                <div>
                  <label className="calc-field-label">Held Item</label>
                  <select
                    className="calc-select-sm"
                    value={defenderItem}
                    onChange={(e) => {
                      if (!isItemLockedInRegMC(e.target.value)) {
                        setDefenderItem(e.target.value);
                      }
                    }}
                  >
                    {HELD_ITEMS.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        disabled={Boolean(item.lockedInRegMC)}
                      >
                        {item.lockedInRegMC ? `${item.name} (Locked · Reg M-C)` : item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Nature</label>
                  <select
                    className="calc-select-sm"
                    value={defenderNature}
                    onChange={(e) => setDefenderNature(e.target.value)}
                  >
                    {NATURES.map((n) => (
                      <option key={n.name} value={n.name}>
                        {n.name} {n.plus && n.minus ? `(+${STAT_DISPLAY_NAMES[n.plus]}, -${STAT_DISPLAY_NAMES[n.minus]})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Ability</label>
                  <select
                    className="calc-select-sm"
                    value={defenderAbility}
                    onChange={(e) => setDefenderAbility(e.target.value)}
                  >
                    {defenderSpecies.abilities.map((ab) => (
                      <option key={ab} value={ab}>{ab}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="calc-field-label">Status</label>
                  <select
                    className="calc-select-sm"
                    value={defenderStatus}
                    onChange={(e) => setDefenderStatus(e.target.value)}
                  >
                    <option value="None">Healthy</option>
                    <option value="Burn">Burned</option>
                    <option value="Paralysis">Paralyzed</option>
                  </select>
                </div>
              </div>

              {/* Defender Stat Stages */}
              <div className="calc-subcard">
                <span className="calc-section-label">Defender Stat Boosts</span>
                <div className="calc-boost-grid">
                  {(
                    [
                      { label: 'Atk Stage', val: defenderAtkStage, set: setDefenderAtkStage },
                      { label: 'SpA Stage', val: defenderSpAtkStage, set: setDefenderSpAtkStage },
                      { label: 'Def Stage', val: defenderDefStage, set: setDefenderDefStage },
                      { label: 'SpD Stage', val: defenderSpDefStage, set: setDefenderSpDefStage },
                    ] as const
                  ).map((stage) => (
                    <div key={stage.label}>
                      <div className="calc-boost-head">
                        <span>{stage.label}</span>
                        <span className={`calc-boost-val tnum ${stage.val > 0 ? 'pos' : stage.val < 0 ? 'neg' : 'zero'}`}>
                          {stage.val > 0 ? `+${stage.val}` : stage.val}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        value={stage.val}
                        onChange={(e) => stage.set(Number(e.target.value))}
                        className="calc-range"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 6-STAT DEFENDER SP SLIDERS */}
              <div className="calc-sp-section">
                <div className="calc-row-between">
                  <span className="calc-sp-title defense">
                    <Zap size={14} /> Defender Stat Points (0–32 SP)
                  </span>
                  <span className={`calc-sp-cap tnum ${totalDefenderEvs > 66 ? 'over' : ''}`}>
                    {totalDefenderEvs}/66 SP
                  </span>
                </div>

                <div className="calc-presets">
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setDefenderEvs({ hp: 32, attack: 0, defense: 32, spAtk: 0, spDef: 2, speed: 0 })}
                  >
                    32 HP / Def
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setDefenderEvs({ hp: 32, attack: 0, defense: 2, spAtk: 0, spDef: 32, speed: 0 })}
                  >
                    32 HP / SpD
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setDefenderEvs({ hp: 32, attack: 0, defense: 17, spAtk: 0, spDef: 17, speed: 0 })}
                  >
                    Balanced Bulk
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setDefenderEvs({ hp: 2, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 32 })}
                  >
                    Uninvested (2 HP)
                  </button>
                  <button
                    type="button"
                    className="calc-preset-btn"
                    onClick={() => setDefenderEvs({ hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 })}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className={`calc-preset-btn ${defenderIvs.speed === 0 ? 'active' : ''}`}
                    onClick={() => setDefenderIvs((prev) => ({ ...prev, speed: prev.speed === 0 ? 31 : 0 }))}
                    title="Toggle 0 Speed IV for Trick Room"
                  >
                    {defenderIvs.speed === 0 ? '0 Spe IV' : '31 Spe IV'}
                  </button>
                </div>

                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatKey[]).map((stat) => (
                  <div key={stat} className="calc-sp-slider-row">
                    <span className="calc-sp-stat-label">{STAT_DISPLAY_NAMES[stat]}</span>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      step={1}
                      value={defenderEvs[stat]}
                      onChange={(e) => handleSetDefenderEv(stat, Number(e.target.value))}
                      className="calc-range"
                    />
                    <input
                      type="number"
                      min={0}
                      max={32}
                      step={1}
                      value={defenderEvs[stat]}
                      onChange={(e) => handleSetDefenderEv(stat, Number(e.target.value))}
                      className="calc-sp-num"
                    />
                    <div className="calc-stat-final tnum">
                      {defenderActiveState.maxStats[stat]}
                    </div>
                  </div>
                ))}
              </div>

              {/* Defender Live Stat Readout */}
              <div className="calc-stat-strip">
                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatKey[]).map((stat) => (
                  <div key={stat} className="calc-stat-chip">
                    <span className="calc-stat-chip-name">{STAT_DISPLAY_NAMES[stat]}</span>
                    <span className="calc-stat-chip-val tnum">{defenderActiveState.maxStats[stat]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MULTI-TARGET BENCHMARK MODE */}
      {calcMode === 'MULTI' && (
        <div className="calc-multi-card">
          <div className="calc-multi-head">
            <div>
              <h3 className="calc-multi-title">
                <Users size={18} /> Multi-Target Benchmark
              </h3>
              <p className="calc-multi-sub">
                Benchmarking <strong>{attackerSpecies.name}</strong> ({attackerEvs.attack} Atk / {attackerEvs.spAtk} SpA) with <strong>{activeMove.name}</strong> ({activeMove.power} BP) against {filteredMultiResults.length} targets:
              </p>
            </div>

            <div className="calc-multi-actions">
              <button
                type="button"
                className="calc-mini-chip"
                onClick={() => setShowTargetPicker(!showTargetPicker)}
              >
                <Plus size={12} /> Pick Targets ({multiDefenderIds.length})
              </button>
              <button
                type="button"
                className="calc-mini-chip"
                onClick={() => setMultiDefenderIds(META_DEFENDER_IDS)}
              >
                Top Meta (12)
              </button>
              <button
                type="button"
                className="calc-mini-chip"
                onClick={() => setMultiDefenderIds(POKEMON_ROSTER.map((p) => p.id))}
              >
                All Roster ({POKEMON_ROSTER.length})
              </button>
              <button
                type="button"
                className="calc-mini-chip"
                onClick={() => setMultiDefenderIds([])}
              >
                Clear
              </button>
            </div>
          </div>

          <div className="calc-search-wrap">
            <Search size={14} className="calc-search-icon" />
            <input
              type="text"
              placeholder="Search benchmark targets..."
              value={searchTargetQuery}
              onChange={(e) => setSearchTargetQuery(e.target.value)}
              className="calc-search-input"
            />
          </div>

          {showTargetPicker && (
            <div className="calc-target-drawer">
              {POKEMON_ROSTER.map((p) => {
                const isChecked = multiDefenderIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (isChecked) {
                        setMultiDefenderIds(multiDefenderIds.filter((id) => id !== p.id));
                      } else {
                        setMultiDefenderIds([...multiDefenderIds, p.id]);
                      }
                    }}
                    className={`calc-target-toggle ${isChecked ? 'checked' : ''}`}
                  >
                    {isChecked ? <Check size={12} className="calc-target-check-icon" /> : <div className="calc-target-spacer" />}
                    <span className="calc-target-name">{p.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="calc-table-wrap">
            <table className="calc-multi-table">
              <thead>
                <tr>
                  <th>Target Pokémon</th>
                  <th>Typing</th>
                  <th>Bulk (HP/Def/SpD)</th>
                  <th>Damage Range</th>
                  <th>OHKO / 2HKO Verdict</th>
                </tr>
              </thead>
              <tbody>
                {filteredMultiResults.map(({ species: spec, defenderState, result }) => {
                  const rowTier = getVerdictTier(result.koVerdict);
                  const miniBand = result.maxPercent >= 100 ? 'high' : result.maxPercent >= 50 ? 'mid' : 'low';
                  return (
                    <tr
                      key={spec.id}
                      className="calc-multi-row"
                      onClick={() => {
                        setDefenderSpeciesId(spec.id);
                        setCalcMode('1v1');
                      }}
                      title="Click to inspect in 1v1 SP Matchup Lab"
                    >
                      <td>
                        <div className="calc-multi-target-cell">
                          <img src={spec.spriteUrl} alt={spec.name} className="calc-multi-sprite" />
                          <div>
                            <div className="calc-multi-name">{spec.name}</div>
                            <div className="calc-multi-hint">Click to test SP →</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="calc-type-row">
                          {spec.types.map((t) => (
                            <span key={t} className={`type-tag type-${t.toLowerCase()} calc-compact-type`}>
                              {t}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="calc-multi-bulk tnum">
                        {defenderState.maxStats.hp} / {defenderState.maxStats.defense} / {defenderState.maxStats.spDef}
                      </td>
                      <td>
                        <div className="calc-multi-hp tnum">
                          {result.minDamage} – {result.maxDamage} HP
                        </div>
                        <div className="calc-multi-pct tnum">
                          ({result.minPercent}% – {result.maxPercent}%)
                        </div>
                        <div className="calc-mini-track">
                          <div
                            className={`calc-mini-fill ${miniBand}`}
                            style={{ width: `${Math.min(100, result.maxPercent)}%` }}
                          />
                        </div>
                      </td>
                      <td>
                        <span className={`calc-verdict-pill compact tier-${rowTier}`}>
                          {result.koVerdict}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
