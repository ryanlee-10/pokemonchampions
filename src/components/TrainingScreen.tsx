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
import { Dumbbell, Check, Sparkles, Search, ArrowUp, ArrowDown, RotateCcw, Zap, LayoutGrid, X } from 'lucide-react';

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
    <div className="animate-in" style={{ padding: '0.25rem 0 1.5rem', height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 900, margin: 0, letterSpacing: '0.01em' }}>Stat Point (SP) & Moveset Lab</h2>
          <span style={{ fontSize: '0.75rem', color: 'var(--z-muted, #94a3b8)', fontWeight: 600 }}>1 SP = +1 Stat at Level 50 (Max 32 per stat · 66 Total)</span>
        </div>
        <AnimatePresence>
          {saveToast && (
            <motion.div
              key="training-save-toast"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.95 }}
              transition={reducedMotion ? { duration: 0.01 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', backgroundColor: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', padding: '0.35rem 0.85rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700 }}
            >
              <Check size={14} /> Saved!
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 3fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Left Column: Select Roster Member */}
        <div className="glass-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', position: 'sticky', top: 0 }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.75rem' }}>Select Pokémon</h3>
          <div style={{ position: 'relative', marginBottom: '1rem' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search roster..."
              value={rosterSearchQuery}
              onChange={e => setRosterSearchQuery(e.target.value)}
              className="input-base"
              style={{ paddingLeft: '1.75rem', fontSize: '0.75rem', width: '100%' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 'calc(100vh - 220px)', overflowY: 'auto', paddingRight: '0.5rem' }}>
            {pokemonList.filter(pkmn => {
              if (!rosterSearchQuery.trim()) return true;
              const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
              const q = rosterSearchQuery.toLowerCase();
              return (
                (pkmn.nickname && pkmn.nickname.toLowerCase().includes(q)) ||
                (spec && spec.name.toLowerCase().includes(q)) ||
                (spec && spec.types.some(t => t.toLowerCase().includes(q)))
              );
            }).map((pkmn) => {
              // We need the original index in pokemonList for setSelectedIndex
              const originalIdx = pokemonList.findIndex(p => p.id === pkmn.id);
              const spec = POKEMON_ROSTER.find((s) => s.id === pkmn.speciesId);
              const isActive = originalIdx === selectedIndex;
              const inSquad = activeTeamIds.includes(pkmn.id);
              return (
                <div
                  key={pkmn.id}
                  onClick={() => setSelectedIndex(originalIdx)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem',
                    backgroundColor: isActive ? 'rgba(99, 102, 241, 0.2)' : 'rgba(0, 0, 0, 0.4)',
                    border: `1px solid ${isActive ? 'var(--primary)' : 'var(--border-glass)'}`,
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    transition: 'var(--transition)'
                  }}
                >
                  <img src={spec?.spriteUrl} alt={spec?.name} style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 700, color: isActive ? 'var(--text-bright)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pkmn.nickname || spec?.name}
                      </span>
                      <span style={{ fontSize: '9px', fontWeight: 800, padding: '1px 6px', borderRadius: '999px', background: inSquad ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.12)', color: inSquad ? '#38bdf8' : '#94a3b8', flexShrink: 0 }}>
                        {inSquad ? 'SQUAD' : 'BOX'}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{pkmn.ability} · {pkmn.nature}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Training Customizer */}
        {activePkmn && species ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="glass-panel" style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', padding: '1.5rem' }}>
              <img src={species.spriteUrl} alt={species.name} style={{ width: '80px', height: '80px', objectFit: 'contain', filter: 'drop-shadow(0 0 10px rgba(99, 102, 241, 0.3))' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <input
                  type="text"
                  value={activePkmn.nickname || ''}
                  onChange={(e) => handleFieldChange('nickname', e.target.value)}
                  className="input-base"
                  style={{ fontSize: '1.2rem', fontWeight: 800, padding: '0.5rem 1rem', width: '250px' }}
                  placeholder="Nickname"
                />
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {species.types.map((t) => (
                    <span key={t} className={`type-tag type-${t.toLowerCase()}`} style={{ fontSize: '0.65rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: '1rem', textTransform: 'uppercase', letterSpacing: '1px' }}>
                      {t}
                    </span>
                  ))}
                  <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '1rem', background: isActiveInSquad ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.15)', color: isActiveInSquad ? '#38bdf8' : '#cbd5e1' }}>
                    {isActiveInSquad ? 'ACTIVE SQUAD' : 'PC BOX'}
                  </span>
                </div>
              </div>
            </div>

            {/* Config Selectors: Nature, Ability, & Held Item */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Nature</label>
                <select
                  value={activePkmn.nature}
                  onChange={(e) => handleFieldChange('nature', e.target.value)}
                  className="input-base"
                  style={{ width: '100%' }}
                >
                  {NATURES.map((n) => (
                    <option key={n.name} value={n.name}>
                      {n.name} {n.plus && n.minus ? `(+${STAT_SHORT[n.plus]}, -${STAT_SHORT[n.minus]})` : '(Neutral)'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Ability</label>
                <select
                  value={activePkmn.ability}
                  onChange={(e) => handleFieldChange('ability', e.target.value)}
                  className="input-base"
                  style={{ width: '100%' }}
                >
                  {species.abilities.map((ab) => (
                    <option key={ab} value={ab}>
                      {ab}
                    </option>
                  ))}
                </select>
              </div>

              <div className="glass-panel" style={{ padding: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '1px' }}>Held Item</label>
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

            {/* Learnable Moves Customizer */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={18} color="var(--accent-amber)" /> Learnable Moveset ({species.learnset.length} Reg M-C Moves)
                </h3>
                <div style={{ position: 'relative', minWidth: '190px' }}>
                  <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={moveSearchQuery}
                    onChange={(e) => setMoveSearchQuery(e.target.value)}
                    placeholder="Filter moves or type..."
                    className="input-base"
                    style={{ width: '100%', padding: '5px 10px 5px 28px', fontSize: '0.78rem' }}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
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
                      style={{
                        backgroundColor: 'rgba(0,0,0,0.4)',
                        padding: '1rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-glass)',
                        borderLeft: `3px solid ${moveTypeColor}`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.5rem',
                          marginBottom: '0.55rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => openMovePicker(mIdx)}
                          title={`Open visual move picker for Move Slot ${mIdx + 1}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                            Move Slot {mIdx + 1}
                          </span>
                          {moveData && (
                            <span
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 800,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                background: `${moveTypeColor}26`,
                                border: `1px solid ${moveTypeColor}80`,
                                color: '#f8fafc',
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                              }}
                            >
                              {moveData.type}
                            </span>
                          )}
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          {moveData && (
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                              {moveData.category === 'Physical' ? 'Phys' : moveData.category === 'Special' ? 'Spec' : 'Status'} · {moveData.power ? `${moveData.power} BP` : '—'} · {moveData.maxPp} PP
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openMovePicker(mIdx)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '7px',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              background: 'rgba(56, 189, 248, 0.14)',
                              border: '1px solid rgba(56, 189, 248, 0.36)',
                              color: '#38bdf8',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <LayoutGrid size={11} /> Browse
                          </button>
                        </div>
                      </div>
                      <select
                        value={currentMoveId}
                        onChange={(e) => handleMoveChange(mIdx, e.target.value)}
                        className="input-base"
                        style={{ width: '100%', marginBottom: '0.5rem' }}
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
                        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.4 }}>{moveData.description}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* EV Stat Spread Customizer */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                  <Dumbbell size={18} color="var(--primary)" /> Stat Points (SP) Spread (Lv. 50)
                </h3>
                <span style={{ 
                  padding: '0.3rem 0.85rem', 
                  borderRadius: '999px', 
                  fontSize: '0.75rem', 
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  backgroundColor: totalEvs > 66 ? 'rgba(244, 63, 94, 0.2)' : 'rgba(56, 189, 248, 0.15)',
                  color: totalEvs > 66 ? '#fb7185' : '#38bdf8',
                  border: `1px solid ${totalEvs > 66 ? 'rgba(244, 63, 94, 0.45)' : 'rgba(56, 189, 248, 0.4)'}`
                }}>
                  SP Total: {totalEvs} / 66
                </span>
              </div>

              {/* 1-Click SP Presets */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.1rem' }}>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 32, defense: 0, spAtk: 0, spDef: 0, speed: 32 }, 'Jolly')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  <Zap size={12} color="#38bdf8" /> Phys Sweeper (32 Atk / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 2, attack: 0, defense: 0, spAtk: 32, spDef: 0, speed: 32 }, 'Timid')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  <Zap size={12} color="#a855f7" /> Spec Sweeper (32 SpA / 32 Spe)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 32, defense: 2, spAtk: 0, spDef: 0, speed: 0 }, 'Adamant')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  Bulky Attacker (32 HP / 32 Atk)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 32, attack: 0, defense: 17, spAtk: 0, spDef: 17, speed: 0 }, 'Calm')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: '#e2e8f0', cursor: 'pointer' }}
                >
                  Support Tank (32 HP / 17 Def / 17 SpD)
                </button>
                <button
                  type="button"
                  onClick={() => applyEvPreset({ hp: 0, attack: 0, defense: 0, spAtk: 0, spDef: 0, speed: 0 })}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 11px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, background: 'rgba(244, 63, 94, 0.12)', border: '1px solid rgba(244, 63, 94, 0.35)', color: '#fda4af', cursor: 'pointer' }}
                >
                  <RotateCcw size={12} /> Reset (0)
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.45fr 1.8fr 1.25fr', gap: '1rem', padding: '0 0.5rem 0.5rem', borderBottom: '1px solid var(--border-glass)', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                  <span>Stat</span>
                  <span>Base</span>
                  <span>SP (0–32)</span>
                  <span style={{ textAlign: 'right' }}>Lv.50 Stat</span>
                </div>

                {(['hp', 'attack', 'defense', 'spAtk', 'spDef', 'speed'] as StatName[]).map(
                  (statKey) => {
                    const evVal = activePkmn.evs[statKey];
                    const finalVal = calculatedStats ? calculatedStats[statKey] : 0;
                    const baseVal = species.baseStats[statKey];
                    const currentNature = NATURES.find(n => n.name === activePkmn.nature);
                    const isPlus = currentNature?.plus === statKey;
                    const isMinus = currentNature?.minus === statKey;
                    const maxRef = statKey === 'hp' ? 260 : 220;
                    const barPct = Math.min(100, Math.round((finalVal / maxRef) * 100));
                    const barColor =
                      barPct >= 75 ? '#34d399' : barPct >= 50 ? '#38bdf8' : barPct >= 35 ? '#fbbf24' : '#f43f5e';

                    return (
                      <div key={statKey} style={{ display: 'grid', gridTemplateColumns: '1fr 0.45fr 1.8fr 1.25fr', gap: '1rem', alignItems: 'center', padding: '0.5rem', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 'var(--radius-md)' }}>
                        <span style={{ fontSize: '0.85rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {STAT_LABELS[statKey]}
                          {isPlus && <span title="Boosted by Nature"><ArrowUp size={14} color="#f43f5e" /></span>}
                          {isMinus && <span title="Reduced by Nature"><ArrowDown size={14} color="#3b82f6" /></span>}
                        </span>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{baseVal}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <input
                            type="range"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value))}
                            className="ev-range-slider"
                            style={{ flex: 1, ['--fill-pct' as string]: `${(evVal / 32) * 100}%` }}
                          />
                          <input
                            type="number"
                            min="0"
                            max="32"
                            step="1"
                            value={evVal}
                            onChange={(e) => handleEvChange(statKey, parseInt(e.target.value) || 0)}
                            className="input-base"
                            style={{ width: '60px', textAlign: 'center', padding: '0.25rem', fontVariantNumeric: 'tabular-nums' }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.6rem' }}>
                          <div style={{ flex: 1, height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                            <motion.div
                              initial={false}
                              animate={{ width: `${barPct}%`, backgroundColor: barColor }}
                              transition={
                                reducedMotion
                                  ? { duration: 0.01 }
                                  : { type: 'spring', stiffness: 320, damping: 28, mass: 0.7 }
                              }
                              style={{ height: '100%', borderRadius: '999px' }}
                            />
                          </div>
                          <span style={{ minWidth: '36px', textAlign: 'right', fontSize: '1.05rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: isPlus ? '#fda4af' : isMinus ? '#93c5fd' : 'var(--primary)' }}>
                            {finalVal}
                          </span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-panel" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
            <p style={{ color: 'var(--text-muted)' }}>Select a Pokémon from the left sidebar to edit EVs, movesets, and natures.</p>
          </div>
        )}
      </div>

      {/* Visual Move Picker Modal */}
      <AnimatePresence>
        {movePickerSlot !== null && activePkmn && species && (
          <motion.div
            key="training-move-picker-modal"
            className="modal-overlay"
            style={{ animation: 'none' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.18 }}
            onClick={() => setMovePickerSlot(null)}
          >
            <motion.div
              className="modal-content"
              style={{ animation: 'none', width: 'min(100%, 920px)' }}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }}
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img src={species.spriteUrl} alt={species.name} style={{ width: '44px', height: '44px', objectFit: 'contain' }} />
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#f8fafc' }}>
                        Visual Move Picker — Slot {movePickerSlot + 1}
                      </h3>
                      <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#94a3b8' }}>
                        {activePkmn.nickname || species.name} · {pickerLegalMoves.length} Regulation M-C Legal Moves (click any move to equip)
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ position: 'relative' }}>
                      <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={(e) => setPickerSearch(e.target.value)}
                        placeholder="Search moves, type, effect..."
                        className="input-base"
                        style={{ paddingLeft: '30px', fontSize: '0.8rem', width: '230px' }}
                        autoFocus
                      />
                    </div>
                    <button type="button" className="btn-ghost" onClick={() => setMovePickerSlot(null)} aria-label="Close move picker">
                      <X size={20} />
                    </button>
                  </div>
                </div>

                {/* Category & Type Filter Pills */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: '4px' }}>
                      Category:
                    </span>
                    {(['ALL', 'Physical', 'Special', 'Status'] as const).map((cat) => {
                      const active = pickerCategoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPickerCategoryFilter(cat)}
                          style={{
                            padding: '3px 10px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            background: active ? 'rgba(99, 102, 241, 0.25)' : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${active ? '#818cf8' : 'rgba(255,255,255,0.12)'}`,
                            color: active ? '#e0e7ff' : '#94a3b8',
                          }}
                        >
                          {cat === 'ALL' ? 'All Categories' : cat === 'Physical' ? 'Phys' : cat === 'Special' ? 'Spec' : 'Status'}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' }}>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: '4px' }}>
                      Type:
                    </span>
                    <button
                      type="button"
                      onClick={() => setPickerTypeFilter('ALL')}
                      style={{
                        padding: '3px 9px',
                        borderRadius: '999px',
                        fontSize: '10.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        background: pickerTypeFilter === 'ALL' ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255,255,255,0.05)',
                        border: `1px solid ${pickerTypeFilter === 'ALL' ? '#38bdf8' : 'rgba(255,255,255,0.12)'}`,
                        color: pickerTypeFilter === 'ALL' ? '#e0f2fe' : '#94a3b8',
                      }}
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
                          style={{
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '10.5px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            background: active ? `${typeHex}3b` : 'rgba(255,255,255,0.04)',
                            border: `1px solid ${active ? typeHex : `${typeHex}55`}`,
                            color: active ? '#ffffff' : '#cbd5e1',
                          }}
                        >
                          {typeName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="modal-body" style={{ padding: '16px 22px' }}>
                {filteredPickerMoves.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '10px' }}>
                    {filteredPickerMoves.map((move) => {
                      const typeHex = TYPE_COLORS[move.type] || '#94a3b8';
                      const equippedSlot = activePkmn.moves.findIndex((m) => m === move.id);
                      const isCurrentSlot = equippedSlot === movePickerSlot;
                      const isOtherSlot = equippedSlot !== -1 && equippedSlot !== movePickerSlot;
                      const catLabel = move.category === 'Physical' ? 'Phys' : move.category === 'Special' ? 'Spec' : 'Status';
                      const catStyle =
                        move.category === 'Physical'
                          ? { bg: 'rgba(249, 115, 22, 0.16)', border: 'rgba(249, 115, 22, 0.4)', color: '#fdba74' }
                          : move.category === 'Special'
                            ? { bg: 'rgba(56, 189, 248, 0.16)', border: 'rgba(56, 189, 248, 0.4)', color: '#7dd3fc' }
                            : { bg: 'rgba(148, 163, 184, 0.16)', border: 'rgba(148, 163, 184, 0.35)', color: '#cbd5e1' };

                      return (
                        <button
                          key={move.id}
                          type="button"
                          onClick={() => {
                            handleMoveChange(movePickerSlot, move.id);
                            setMovePickerSlot(null);
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'stretch',
                            gap: '7px',
                            padding: '11px 12px',
                            borderRadius: '12px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            background: isCurrentSlot
                              ? 'rgba(16, 185, 129, 0.12)'
                              : 'rgba(15, 23, 42, 0.72)',
                            border: `1px solid ${isCurrentSlot ? 'rgba(16, 185, 129, 0.55)' : 'rgba(255,255,255,0.1)'}`,
                            borderLeft: `3.5px solid ${typeHex}`,
                            transition: 'background-color 0.15s ease, border-color 0.15s ease',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#f8fafc' }}>{move.name}</span>
                            {isCurrentSlot && (
                              <span style={{ fontSize: '9.5px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.2)', border: '1px solid rgba(16, 185, 129, 0.45)', color: '#34d399', flexShrink: 0 }}>
                                Equipped
                              </span>
                            )}
                            {isOtherSlot && (
                              <span style={{ fontSize: '9.5px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.16)', border: '1px solid rgba(245, 158, 11, 0.4)', color: '#fcd34d', flexShrink: 0 }}>
                                Slot {equippedSlot + 1} · Swap
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: `${typeHex}2e`,
                                border: `1px solid ${typeHex}88`,
                                color: '#f8fafc',
                                textTransform: 'uppercase',
                                letterSpacing: '0.03em',
                              }}
                            >
                              {move.type}
                            </span>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: catStyle.bg,
                                border: `1px solid ${catStyle.border}`,
                                color: catStyle.color,
                              }}
                            >
                              {catLabel}
                            </span>
                            <span style={{ marginLeft: 'auto', fontSize: '10.5px', fontWeight: 800, color: '#e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
                              {move.power ? `${move.power} BP` : '—'} · {move.maxPp} PP
                            </span>
                          </div>

                          <p style={{ margin: 0, fontSize: '11px', color: '#94a3b8', lineHeight: 1.4 }}>
                            {move.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '36px 16px', color: '#94a3b8' }}>
                    <p style={{ margin: '0 0 12px', fontSize: '0.9rem' }}>No learnable moves match your current filters.</p>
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
    </div>
  );
};
