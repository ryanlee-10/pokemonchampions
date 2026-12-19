import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { CustomPokemon, Move, StatBlock, StatName } from '../types/pokemon';
import { POKEMON_ROSTER } from '../data/pokemonRoster';
import { NATURES } from '../data/natures';
import { MOVES_DATABASE } from '../data/moves';
import { TYPE_COLORS } from '../data/typeColors';
import { calculateAllStats } from '../engine/statCalc';
import { useAppStore } from '../app/store';
import { ItemSelect } from './ItemSelect';
import { AnimatedNumber } from '../motion/useAnimatedNumber';
import { BROADCAST_SPRING, GLIDE_EASE, INSTANT_TRANSITION, MODAL_BACKDROP, MODAL_PANEL, STAGE_CONTAINER, STAGE_ITEM } from '../motion/presets';
import { Dumbbell, Check, Sparkles, Search, RotateCcw, Zap, LayoutGrid, X } from 'lucide-react';
import '../styles/teambuilder.css';

interface TrainingScreenProps {
  pokemonList: CustomPokemon[];
  activeTeamIds?: string[];
  initialPokemonId?: string;
  onUpdatePokemon: (updatedPkmn: CustomPokemon) => void;
  onBackToMenu: () => void;
}

const STAT_LABELS: Record<StatName, string> = {
  hp: 'HP',
  attack: 'Attack',
  defense: 'Defense',
  spAtk: 'Sp. Atk',
  spDef: 'Sp. Def',
  speed: 'Speed'
};

const STAT_SHORT: Record<StatName, string> = {
  hp: 'HP',
  attack: 'Atk',
  defense: 'Def',
  spAtk: 'SpA',
  spDef: 'SpD',
  speed: 'Spe'
};

export const TrainingScreen: React.FC<TrainingScreenProps> = ({
  pokemonList,
  activeTeamIds = [],
  initialPokemonId,
  onUpdatePokemon,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(() => {
    if (initialPokemonId) {
      const idx = pokemonList.findIndex((p) => p.id === initialPokemonId);
      if (idx >= 0) return idx;
    }
    return 0;
  });
  const [prevInitialPokemonId, setPrevInitialPokemonId] = useState<string | undefined>(initialPokemonId);
  const [saveToast, setSaveToast] = useState<boolean>(false);
  const [rosterSearchQuery, setRosterSearchQuery] = useState<string>('');
  const [moveSearchQuery, setMoveSearchQuery] = useState<string>('');
  const [movePickerSlot, setMovePickerSlot] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickerTypeFilter, setPickerTypeFilter] = useState<string>('ALL');
  const [pickerCategoryFilter, setPickerCategoryFilter] = useState<'ALL' | 'Physical' | 'Special' | 'Status'>('ALL');
  const toastTimerRef = useRef<number | null>(null);

  const prefersReducedMotion = useReducedMotion();
  const settingReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const reducedMotion = Boolean(prefersReducedMotion || settingReducedMotion);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (movePickerSlot === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMovePickerSlot(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [movePickerSlot]);

  if (initialPokemonId !== prevInitialPokemonId) {
    setPrevInitialPokemonId(initialPokemonId);
    if (initialPokemonId) {
      const idx = pokemonList.findIndex((p) => p.id === initialPokemonId);
      if (idx >= 0) setSelectedIndex(idx);
    }
  }

  const activePkmn = pokemonList[selectedIndex] || pokemonList[0];
  const isActiveInSquad = activePkmn ? activeTeamIds.includes(activePkmn.id) : false;
  const species = activePkmn ? POKEMON_ROSTER.find((s) => s.id === activePkmn.speciesId) : null;
  const calculatedStats = activePkmn && species ? calculateAllStats(activePkmn, species) : null;

  const pickerLegalMoves = useMemo<Move[]>(() => {
    if (!species) return [];
    const seen = new Set<string>();
    const moves: Move[] = [];
    for (const mId of species.learnset) {
      if (seen.has(mId)) continue;
      const moveObj = MOVES_DATABASE[mId];
      if (moveObj) {
        seen.add(mId);
        moves.push(moveObj);
      }
    }
    return moves;
  }, [species]);

  const pickerAvailableTypes = useMemo<string[]>(() => {
    const types = new Set<string>();
    pickerLegalMoves.forEach((m) => types.add(m.type));
    return Array.from(types).sort();
  }, [pickerLegalMoves]);

  const filteredPickerMoves = useMemo<Move[]>(() => {
    const q = pickerSearch.trim().toLowerCase();
    return pickerLegalMoves.filter((m) => {
      if (pickerTypeFilter !== 'ALL' && m.type !== pickerTypeFilter) return false;
      if (pickerCategoryFilter !== 'ALL' && m.category !== pickerCategoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [pickerLegalMoves, pickerSearch, pickerTypeFilter, pickerCategoryFilter]);

  const openMovePicker = (slotIdx: number) => {
    setMovePickerSlot(slotIdx);
    setPickerSearch('');
    setPickerTypeFilter('ALL');
    setPickerCategoryFilter('ALL');
  };

  const totalEvs = activePkmn
    ? Object.values(activePkmn.evs).reduce((a, b) => a + b, 0)
    : 0;

  const triggerToast = () => {
    setSaveToast(true);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSaveToast(false), 2000);
  };

  const handleEvChange = (stat: StatName, value: number) => {
    if (!activePkmn) return;
    const currentVal = activePkmn.evs[stat];
    const diff = value - currentVal;
    if (totalEvs + diff > 66) return;

    const updated = {
      ...activePkmn,
      evs: {
        ...activePkmn.evs,
        [stat]: Math.min(32, Math.max(0, value))
      }
    };
    onUpdatePokemon(updated);
    triggerToast();
  };

  const handleFieldChange = <K extends keyof CustomPokemon>(field: K, value: CustomPokemon[K]) => {
    if (!activePkmn) return;
    const updated = { ...activePkmn, [field]: value };
    onUpdatePokemon(updated);
    triggerToast();
  };

  const handleMoveChange = (moveIndex: number, moveId: string) => {
    if (!activePkmn || !species) return;
    const currentMoves = [...(activePkmn.moves || [])].slice(0, 4);
    while (currentMoves.length < 4) currentMoves.push('');

    // If moveId is chosen and already present in another slot, swap them
    const existingIndex = currentMoves.findIndex((m, i) => m === moveId && i !== moveIndex);
    if (existingIndex !== -1 && moveId) {
      currentMoves[existingIndex] = currentMoves[moveIndex] || '';
    }
    currentMoves[moveIndex] = moveId;

    // Deduplicate non-empty
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const m of currentMoves) {
      if (m && !seen.has(m) && species.learnset.includes(m)) {
        seen.add(m);
        unique.push(m);
      }
    }

    // Fill up to 4 unique moves from species learnset
    if (unique.length < 4) {
      for (const learnable of species.learnset) {
        if (!seen.has(learnable) && MOVES_DATABASE[learnable]) {
          seen.add(learnable);
          unique.push(learnable);
          if (unique.length >= 4) break;
        }
      }
    }

    handleFieldChange('moves', unique.slice(0, 4));
  };

  const applyEvPreset = (evs: StatBlock, suggestedNature?: string) => {
    if (!activePkmn) return;
    onUpdatePokemon({
      ...activePkmn,
      evs,
      nature: suggestedNature || activePkmn.nature,
    });
    triggerToast();
  };

  return (
    <motion.div
      className="sp-lab-root"
      variants={reducedMotion ? undefined : STAGE_CONTAINER}
      initial={reducedMotion ? false : 'hidden'}
      animate="show"
    >
      <div className="sp-lab-header">
        <div className="sp-lab-title-row">
          <h2>Stat Point (SP) &amp; Moveset Lab</h2>
          <span className="sp-lab-subtitle">1 SP = +1 Stat at Lv. 50 · Max 32/stat · 66 Total</span>
        </div>
        <AnimatePresence>
          {saveToast && (
            <motion.div
              key="training-save-toast"
              className="sp-save-toast"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.95 }}
              transition={reducedMotion ? INSTANT_TRANSITION : { duration: 0.18, ease: GLIDE_EASE }}
            >
              <Check size={14} /> Saved
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="sp-lab-grid">
        {/* Left Column: Select Roster Member */}
        <motion.div variants={reducedMotion ? undefined : STAGE_ITEM} className="sp-roster-sidebar">
          <h3>Select Pokémon</h3>
          <div className="sp-roster-search-wrap">
            <Search size={14} className="sp-roster-search-icon" />
            <input
              type="text"
              placeholder="Search roster..."
              value={rosterSearchQuery}
              onChange={(e) => setRosterSearchQuery(e.target.value)}
              className="input-base sp-roster-search-input"
            />
          </div>
          <div className="sp-roster-list">
            {pokemonList
              .filter((pkmn) => {
                if (!rosterSearchQuery.trim()) return true;
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const q = rosterSearchQuery.toLowerCase();
                return (
                  (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
                  (spec && spec.name.toLowerCase().includes(q)) ||
                  (spec && spec.types.some((t) => t.toLowerCase().includes(q)))
                );
              })
              .map((pkmn) => {
                const originalIdx = pokemonList.findIndex((p) => p.id === pkmn.id);
                const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
                const isActive = originalIdx === selectedIndex;
                const inSquad = activeTeamIds.includes(pkmn.id);
                return (
                  <button
                    key={pkmn.id}
                    type="button"
                    onClick={() => setSelectedIndex(originalIdx)}
                    className={`sp-roster-item ${isActive ? 'active' : ''}`}
                  >
                    <img src={spec?.spriteUrl} alt={spec?.name} draggable={false} />
                    <div className="sp-roster-meta">
                      <div className="sp-roster-top">
                        <span className="sp-roster-name">{pkmn.nickname || spec?.name}</span>
                        <span className={`sp-roster-loc ${inSquad ? 'in-squad' : ''}`}>
                          {inSquad ? 'SQUAD' : 'BOX'}
                        </span>
                      </div>
                      <span className="sp-roster-sub">
                        {pkmn.ability} · {pkmn.nature}
                      </span>
                    </div>
                  </button>
                );
              })}
          </div>
        </motion.div>

        {/* Right Column: Training Customizer */}
        {activePkmn && species ? (
          <div className="sp-customizer-stack">
            <motion.div variants={reducedMotion ? undefined : STAGE_ITEM} className="sp-panel sp-summary-card">
              <div className="sp-hero-row">
                <img src={species.spriteUrl} alt={species.name} className="sp-hero-sprite" draggable={false} />
                <div className="sp-hero-meta">
                  <input
                    type="text"
                    value={activePkmn.nickname || ''}
                    onChange={(e) => handleFieldChange('nickname', e.target.value)}
                    className="input-base sp-nickname-input"
                    placeholder="Nickname"
                  />
                  <div className="sp-hero-tags">
                    {species.types.map((t) => (
                      <span key={t} className={`type-tag sp-type-pill type-${t.toLowerCase()}`}>
                        {t}
                      </span>
                    ))}
                    <span className={`sp-squad-pill ${isActiveInSquad ? 'in-squad' : ''}`}>
                      {isActiveInSquad ? 'In Party' : 'PC Box'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Config Selectors: Nature, Ability, & Held Item */}
              <div className="sp-config-strip">
                <div className="sp-config-field">
                  <label className="sp-field-label">Nature</label>
                  <select
                    value={activePkmn.nature}
                    onChange={(e) => handleFieldChange('nature', e.target.value)}
                    className="input-base"
                  >
                    {NATURES.map((n) => (
                      <option key={n.name} value={n.name}>
                        {n.name} {n.plus && n.minus ? `(+${STAT_SHORT[n.plus]}, -${STAT_SHORT[n.minus]})` : '(Neutral)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sp-config-field">
                  <label className="sp-field-label">Ability</label>
                  <select
                    value={activePkmn.ability}
                    onChange={(e) => handleFieldChange('ability', e.target.value)}
                    className="input-base"
                  >
                    {species.abilities.map((ab) => (
                      <option key={ab} value={ab}>
                        {ab}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sp-config-field">
                  <label className="sp-field-label">Held Item</label>
                  <ItemSelect
                    value={activePkmn.item}
                    onChange={(itemId) => handleFieldChange('item', itemId)}
                    takenItemMap={
                      isActiveInSquad
                        ? pokemonList
                            .filter((m) => activeTeamIds.includes(m.id) && m.id !== activePkmn.id)
                            .reduce((acc, teammate) => {
                              if (teammate.item && teammate.item !== 'none') {
                                const teammateSpec = POKEMON_ROSTER.find((s) => s.id === teammate.speciesId);
                                acc[teammate.item] = teammate.nickname || teammateSpec?.name || 'Teammate';
                              }
                              return acc;
                            }, {} as Record<string, string>)
                        : {}
                    }
                    enforceItemClause={isActiveInSquad}
                  />
                </div>
              </div>
            </motion.div>

            {/* Learnable Moves Customizer */}
            <motion.div variants={reducedMotion ? undefined : STAGE_ITEM} className="sp-panel">
              <div className="sp-section-head">
                <h3 className="sp-section-title">
                  <Sparkles size={16} /> Moveset ({species.learnset.length} Reg M-C Moves)
                </h3>
                <div className="sp-move-filter-wrap">
                  <Search size={13} className="sp-roster-search-icon" />
                  <input
                    type="text"
                    value={moveSearchQuery}
                    onChange={(e) => setMoveSearchQuery(e.target.value)}
                    placeholder="Filter moves or type..."
                    className="input-base sp-move-filter-input"
                  />
                </div>
              </div>
              <div className="sp-moves-grid">
                {[0, 1, 2, 3].map((mIdx) => {
                  const currentMoveId = activePkmn.moves[mIdx] || '';
                  const moveData = MOVES_DATABASE[currentMoveId];
                  const moveTypeColor = moveData ? TYPE_COLORS[moveData.type] || '#94a3b8' : '#64748b';
                  const q = moveSearchQuery.trim().toLowerCase();
                  const filteredLearnset = q
                    ? species.learnset.filter((mId) => {
                        if (mId === currentMoveId) return true;
                        const mObj = MOVES_DATABASE[mId];
                        return Boolean(
                          mObj &&
                            (mObj.name.toLowerCase().includes(q) ||
                              mObj.type.toLowerCase().includes(q) ||
                              mObj.category.toLowerCase().includes(q))
                        );
                      })
                    : species.learnset;
                  return (
                    <div
                      key={mIdx}
                      className="sp-move-slot-card"
                      style={{ ['--tc' as string]: moveTypeColor }}
                    >
                      <div className="sp-move-slot-top">
                        <button
                          type="button"
                          onClick={() => openMovePicker(mIdx)}
                          title={`Open visual move picker for Move Slot ${mIdx + 1}`}
                          className="sp-move-slot-label-btn"
                        >
                          <span>Slot {mIdx + 1}</span>
                          {moveData && (
                            <span className="sp-move-type-badge">{moveData.type}</span>
                          )}
                        </button>
                        <div className="sp-move-slot-right">
                          {moveData && (
                            <span className="sp-move-stats-meta">
                              {moveData.category === 'Physical' ? 'Phys' : moveData.category === 'Special' ? 'Spec' : 'Status'} · {moveData.power ? `${moveData.power} BP` : '—'} · {moveData.maxPp} PP
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openMovePicker(mIdx)}
                            className="sp-browse-btn"
                          >
                            <LayoutGrid size={11} /> Browse
                          </button>
                        </div>
                      </div>
                      <select
                        value={currentMoveId}
                        onChange={(e) => handleMoveChange(mIdx, e.target.value)}
                        className="input-base"
                      >
                        <option value="">-- Select Move --</option>
                        {filteredLearnset.map((mId) => {
                          const mObj = MOVES_DATABASE[mId];
                          const otherSlot = activePkmn.moves.findIndex((m, i) => m === mId && i !== mIdx);
                          const isOther = otherSlot !== -1;
                          const suffix = isOther ? ` [Slot ${otherSlot + 1}]` : '';
                          const catTag = mObj ? (mObj.category === 'Physical' ? 'Phys' : mObj.category === 'Special' ? 'Spec' : 'Stat') : '';
                          return (
                            <option key={mId} value={mId}>
                              {mObj ? `${mObj.name} — ${mObj.type} · ${catTag} · ${mObj.power ? mObj.power + ' BP' : 'Status'}${suffix}` : mId}
                            </option>
                          );
                        })}
                      </select>
                      {moveData && (
                        <p className="sp-move-desc">{moveData.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>

            {/* SP Stat Spread Customizer */}
            <motion.div variants={reducedMotion ? undefined : STAGE_ITEM} className="sp-panel">
              <div className="sp-section-head">
                <h3 className="sp-section-title">
                  <Dumbbell size={16} /> Stat Points (Lv. 50)
                </h3>
                <span className={`sp-budget-pill ${totalEvs > 66 ? 'over' : ''}`}>
                  SP Total: <AnimatedNumber value={totalEvs} /> / 66
                </span>
              </div>

              {/* 1-Click SP Presets */}
              <div className="sp-presets-row">
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 }, 'Jolly')}
                  className="sp-preset-btn"
                >
                  <Zap size={12} /> Phys Sweeper (32 Atk / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 }, 'Timid')}
                  className="sp-preset-btn"
                >
                  <Zap size={12} /> Spec Sweeper (32 SpA / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 }, 'Adamant')}
                  className="sp-preset-btn"
                >
                  Bulky Attacker (32 HP / 32 Atk)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 0, defense: 17, spAtk: 0, spDef: 17, speed: 0 }, 'Calm')}
                  className="sp-preset-btn"
                >
                  Support Tank (32 HP / 17 Def / 17 SpD)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 })}
                  className="sp-preset-btn reset"
                >
                  <RotateCcw size={12} /> Reset (0)
                </button>
              </div>

              <div className="sp-stats-table">
                <div className="sp-stats-head">
                  <span>Stat</span>
                  <span>Base</span>
                  <span>SP (0–32)</span>
                  <span className="sp-stats-head-right">Lv.50 Stat</span>
                </div>

                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatName[]).map(
                  (statKey) => {
                    const evVal = activePkmn.evs[statKey];
                    const finalVal = calculatedStats ? calculatedStats[statKey] : 0;
                    const baseVal = species.baseStats[statKey];
                    const currentNature = NATURES.find((n) => n.name === activePkmn.nature);
                    const isPlus = currentNature?.plus === statKey;
                    const isMinus = currentNature?.minus === statKey;
                    const maxRef = statKey === 'hp' ? 260 : 220;
                    const barRatio = Math.max(0.03, Math.min(1, finalVal / maxRef));
                    const barColor =
                      barRatio >= 0.75 ? '#34d399' : barRatio >= 0.5 ? '#38bdf8' : barRatio >= 0.35 ? '#f5b942' : '#fb5673';

                    return (
                      <div key={statKey} className="sp-stat-row">
                        <span className="sp-stat-name">
                          {STAT_LABELS[statKey]}
                          {isPlus && <span className="sp-nature-tag plus" title="Boosted by Nature">+10%</span>}
                          {isMinus && <span className="sp-nature-tag minus" title="Reduced by Nature">-10%</span>}
                        </span>
                        <span className="sp-stat-base">{baseVal}</span>
                        <div className="sp-slider-pair">
                          <input
                            type="range"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value))}
                            className="ev-range-slider"
                            style={{ ['--fill-pct' as string]: `${(evVal / 32) * 100}%` }}
                          />
                          <input
                            type="number"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value) || 0)}
                            className="input-base sp-num-input"
                          />
                        </div>
                        <div className="sp-bar-group">
                          <div className="sp-bar-track">
                            <motion.div
                              className="sp-bar-fill"
                              initial={false}
                              animate={{ scaleX: barRatio, backgroundColor: barColor }}
                              transition={reducedMotion ? INSTANT_TRANSITION : BROADCAST_SPRING}
                            />
                          </div>
                          <span className={`sp-final-val ${isPlus ? 'plus' : isMinus ? 'minus' : ''}`}>
                            <AnimatedNumber value={finalVal} />
                          </span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </motion.div>
          </div>
        ) : (
          <div className="sp-panel sp-empty-state">
            <p>Select a Pokémon from the left sidebar to edit SP spreads, movesets, and natures.</p>
          </div>
        )}
      </div>

      {/* Visual Move Picker Modal */}
      <AnimatePresence>
        {movePickerSlot !== null && activePkmn && species && (
          <motion.div
            key="training-move-picker-modal"
            className="modal-overlay"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            onClick={() => setMovePickerSlot(null)}
          >
            <motion.div
              className="modal-content sp-picker-shell"
              variants={reducedMotion ? undefined : MODAL_PANEL}
              initial={reducedMotion ? { opacity: 0 } : 'hidden'}
              animate={reducedMotion ? { opacity: 1 } : 'show'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={reducedMotion ? INSTANT_TRANSITION : undefined}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header modal-head-stack">
                <div className="modal-head-row">
                  <div className="sp-picker-title-group">
                    <img src={species.spriteUrl} alt={species.name} className="sp-picker-sprite" />
                    <div>
                      <h3 className="sp-picker-title">
                        Visual Move Picker — Slot {movePickerSlot + 1}
                      </h3>
                      <p className="sp-picker-sub">
                        {activePkmn.nickname || species.name} · {pickerLegalMoves.length} Regulation M-C Legal Moves
                      </p>
                    </div>
                  </div>
                  <div className="sp-picker-controls">
                    <div className="sp-roster-search-wrap">
                      <Search size={14} className="sp-roster-search-icon" />
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={(e) => setPickerSearch(e.target.value)}
                        placeholder="Search moves, type, effect..."
                        className="input-base sp-picker-search"
                        autoFocus
                      />
                    </div>
                    <button type="button" className="btn-ghost" onClick={() => setMovePickerSlot(null)} aria-label="Close move picker">
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* Category & Type Filter Pills */}
                <div className="sp-picker-filters">
                  <div className="sp-picker-filter-row">
                    <span className="sp-picker-filter-label">Category:</span>
                    {(['ALL', 'Physical', 'Special', 'Status'] as const).map((cat) => {
                      const active = pickerCategoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPickerCategoryFilter(cat)}
                          className={`sp-picker-pill ${active ? 'active' : ''}`}
                        >
                          {cat === 'ALL' ? 'All Categories' : cat === 'Physical' ? 'Phys' : cat === 'Special' ? 'Spec' : 'Status'}
                        </button>
                      );
                    })}
                  </div>

                  <div className="sp-picker-filter-row">
                    <span className="sp-picker-filter-label">Type:</span>
                    <button
                      type="button"
                      onClick={() => setPickerTypeFilter('ALL')}
                      className={`sp-picker-pill ${pickerTypeFilter === 'ALL' ? 'active' : ''}`}
                    >
                      All ({pickerLegalMoves.length})
                    </button>
                    {pickerAvailableTypes.map((typeName) => {
                      const active = pickerTypeFilter === typeName;
                      const typeHex = TYPE_COLORS[typeName] || '#94a3b8';
                      return (
                        <button
                          key={typeName}
                          type="button"
                          onClick={() => setPickerTypeFilter(typeName)}
                          className={`sp-picker-pill type-pill ${active ? 'active' : ''}`}
                          style={{ ['--tc' as string]: typeHex }}
                        >
                          {typeName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="modal-body sp-picker-body">
                {filteredPickerMoves.length > 0 ? (
                  <div className="sp-picker-grid">
                    {filteredPickerMoves.map((move) => {
                      const typeHex = TYPE_COLORS[move.type] || '#94a3b8';
                      const equippedSlot = activePkmn.moves.findIndex((m) => m === move.id);
                      const isCurrentSlot = equippedSlot === movePickerSlot;
                      const isOtherSlot = equippedSlot !== -1 && equippedSlot !== movePickerSlot;
                      const catLabel = move.category === 'Physical' ? 'Phys' : move.category === 'Special' ? 'Spec' : 'Status';
                      const catClass = move.category === 'Physical' ? 'phys' : move.category === 'Special' ? 'spec' : 'stat';

                      return (
                        <button
                          key={move.id}
                          type="button"
                          onClick={() => {
                            handleMoveChange(movePickerSlot, move.id);
                            setMovePickerSlot(null);
                          }}
                          className={`sp-picker-move-btn ${isCurrentSlot ? 'is-current' : ''}`}
                          style={{ ['--tc' as string]: typeHex }}
                        >
                          <div className="sp-picker-move-head">
                            <span className="sp-picker-move-name">{move.name}</span>
                            {isCurrentSlot && (
                              <span className="sp-picker-state-tag equipped">Equipped</span>
                            )}
                            {isOtherSlot && (
                              <span className="sp-picker-state-tag swap">
                                Slot {equippedSlot + 1} · Swap
                              </span>
                            )}
                          </div>

                          <div className="sp-picker-move-tags">
                            <span className="sp-move-type-badge">{move.type}</span>
                            <span className={`sp-cat-badge ${catClass}`}>{catLabel}</span>
                            <span className="sp-picker-move-bp">
                              {move.power ? `${move.power} BP` : '—'} · {move.maxPp} PP
                            </span>
                          </div>

                          <p className="sp-picker-move-desc">{move.description}</p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="sp-picker-empty">
                    <p>No learnable moves match your current filters.</p>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setPickerSearch('');
                        setPickerTypeFilter('ALL');
                        setPickerCategoryFilter('ALL');
                      }}
                    >
                      Clear Filters
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

